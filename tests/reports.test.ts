import { describe, expect, it } from 'vitest';
import type { ReportData } from '../src/api';
import { categoryTree, period, prepare, rateFor, status, variances, yearOutlook, type Entry } from '../src/reports';

const entry = (type: Entry['type'], category: string, month: string, cents: number, kind: Entry['kind'] = 'expense'): Entry => ({
  kind, type, month, cents, category, categoryId: category, campusId: 'c', eventId: '', person: '',
});

describe('periods', () => {
  it('follows the agreed quick filters', () => {
    expect(period('currentYear', '2026-12')).toEqual(['2026-01', '2026-12']);
    expect(period('previousQuarter', '2027-02')).toEqual(['2026-10', '2026-12']);
    expect(period('currentQuarter', '2027-05')).toEqual(['2027-04', '2027-05']);
    expect(period('last6', '2027-02')).toEqual(['2026-08', '2027-01']);
    expect(period('previousMonth', '2027-01')).toEqual(['2026-12', '2026-12']);
  });
});

describe('currencies', () => {
  const rates = [{ id: '1', version: '1', month: '2026-01', fromCurrency: 'CAD', toCurrency: 'BRL', rate: '4' }];
  const data = {
    campuses: [{ id: 'm', currency: 'CAD' }, { id: 's', currency: 'BRL' }],
    incomeCategories: [{ id: 'i', name: 'Gifts' }], expenseCategories: [], rates,
    incomeRecords: [
      { campusId: 'm', categoryId: 'i', eventId: '', date: '2026-03-02', amount: '10' },
      { campusId: 's', categoryId: 'i', eventId: '', date: '2025-12-02', amount: '10' },
    ],
    expenseRecords: [], incomeForecasts: [], expenseForecasts: [],
  } as unknown as ReportData;

  it('uses the latest earlier rate, inverted when needed', () => {
    expect(rateFor(rates, 'CAD', 'BRL', '2026-05')).toBe(4);
    expect(rateFor(rates, 'BRL', 'CAD', '2026-01')).toBe(0.25);
    expect(rateFor(rates, 'CAD', 'BRL', '2025-12')).toBeUndefined();
  });

  it('keeps currencies apart unless converting, and reports missing rates', () => {
    const separate = prepare(data, { campusId: '', currency: 'CAD', convert: false });
    expect(separate.entries.map((e) => e.cents)).toEqual([1000]);
    const converted = prepare(data, { campusId: '', currency: 'BRL', convert: true });
    expect(converted.entries.map((e) => e.cents)).toEqual([4000, 1000]);
    expect(prepare(data, { campusId: '', currency: 'CAD', convert: true }).missing).toEqual(['BRL → CAD 2025-12']);
  });
});

describe('variances', () => {
  it('classifies projections', () => {
    expect(status({ forecast: 0, actual: 5 }, 0.1)).toBe('unexpected');
    expect(status({ forecast: 5, actual: 0 }, 0.1)).toBe('missed');
    expect(status({ forecast: 100, actual: 111 }, 0.1)).toBe('tooLow');
    expect(status({ forecast: 100, actual: 89 }, 0.1)).toBe('tooHigh');
    expect(status({ forecast: 100, actual: 110 }, 0.1)).toBe('onTrack');
  });

  it('judges children with a forecast parent', () => {
    const rows = variances([entry('forecast', 'Youth', '2027-01', 100), entry('actual', 'Youth > Food', '2027-01', 100)], 0.1);
    expect(rows).toMatchObject([{ category: 'Youth', status: 'onTrack' }]);
    const [alone] = variances([entry('actual', 'Youth > Food', '2027-01', 100)], 0.1);
    expect(alone).toMatchObject({ category: 'Youth > Food', status: 'unexpected' });
  });

  it('rolls children into parents', () => {
    const [youth] = categoryTree([entry('actual', 'Youth', '2027-01', 1), entry('actual', 'Youth > Food', '2027-01', 2)], 'expense');
    expect(youth).toMatchObject({ actual: 3, children: [{ name: 'Food', actual: 2 }] });
  });

  it('projects the year from complete months plus remaining forecasts', () => {
    const entries = [
      entry('actual', 'A', '2027-01', 50), entry('actual', 'A', '2027-03', 7),
      entry('forecast', 'A', '2027-01', 100), entry('forecast', 'A', '2027-03', 100),
    ];
    // In March: January happened, March is not complete so its forecast still counts.
    expect(yearOutlook(entries, '2027', '2027-03')).toMatchObject({ annual: 200, spent: 57, projectedExpense: 150 });
  });
});
