import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Rate } from '../api';
import { ErrorText, FormActions, MonthInput, RowActions } from '../components';
import { monthLabel, today } from '../format';
import { deleteItem, list, saveItem, useData } from '../hooks';

const blank = (): Rate => ({ id: '', version: '0', month: today().slice(0, 7), fromCurrency: 'CAD', toCurrency: 'BRL', rate: '' });

export default function Rates() {
  const { t, i18n } = useTranslation();
  const { data, error, busy, run } = useData(() => list<Rate>('exchange-rates'));
  const [form, setForm] = useState(blank);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(() => saveItem('exchange-rates', form))) setForm({ ...blank(), fromCurrency: form.fromCurrency, toCurrency: form.toCurrency });
  }

  const code = (key: 'fromCurrency' | 'toCurrency', label: string) => (
    <label>
      {label}
      <input required minLength={3} maxLength={3} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value.toUpperCase() })} />
    </label>
  );

  return (
    <section>
      <h1>{t('rates.title')}</h1>
      <p className="muted">{t('rates.hint')}</p>
      <ErrorText code={error} />
      <form onSubmit={save} className="panel">
        <MonthInput label={t('common.month')} value={form.month} onChange={(v) => setForm({ ...form, month: v })} />
        {code('fromCurrency', t('rates.from'))}
        {code('toCurrency', t('rates.to'))}
        <label>
          {t('rates.rate')}
          <input type="number" inputMode="decimal" min="0.000001" step="0.000001" required value={form.rate}
            onChange={(e) => setForm({ ...form, rate: e.target.value })} />
        </label>
        <FormActions editing={!!form.id} busy={busy} onCancel={() => setForm(blank())} />
      </form>
      {!data && !error && <p>{t('loading')}</p>}
      {data?.length === 0 && <p className="muted">{t('common.empty')}</p>}
      <ul className="list">
        {data && [...data].sort((a, b) => b.month.localeCompare(a.month)).map((r) => (
          <li key={r.id}>
            <span className="grow">{monthLabel(r.month, i18n.language)} · 1 {r.fromCurrency} = <strong>{r.rate} {r.toCurrency}</strong></span>
            <RowActions name={`${r.fromCurrency} → ${r.toCurrency} ${r.month}`} busy={busy} onEdit={() => setForm(r)}
              onDelete={() => run(() => deleteItem('exchange-rates', r))} />
          </li>
        ))}
      </ul>
    </section>
  );
}
