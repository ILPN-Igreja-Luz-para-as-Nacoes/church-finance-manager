import { describe, expect, it } from 'vitest';
import { Repo } from '../server/repo';
import { SheetsBackend, type Request } from '../server/sheets';

/** A tiny stand-in for the Google Sheets values API. */
function fakeSheets() {
  const tabs: Record<string, string[][]> = { Sheet1: [['keep me']] };
  const writes: string[] = [];
  const request: Request = async ({ url, method = 'GET', data }) => {
    const path = decodeURIComponent(url.split('/spreadsheets/sheet')[1]);
    if (path.startsWith('?fields')) return { data: { sheets: Object.keys(tabs).map((title) => ({ properties: { title } })) } };
    if (path === ':batchUpdate') {
      for (const r of (data as any).requests) tabs[r.addSheet.properties.title] = [];
      return { data: {} };
    }
    if (path.startsWith('/values:batchGet')) {
      const ranges = [...path.matchAll(/ranges=(\w+)(!1:1)?/g)];
      if (ranges.some((m) => !tabs[m[1]])) throw Object.assign(new Error('bad range'), { response: { status: 400 } });
      return { data: { valueRanges: ranges.map((m) => ({ values: (m[2] ? tabs[m[1]].slice(0, 1) : tabs[m[1]]).map((r) => [...r]) })) } };
    }
    const [, range, query = ''] = path.match(/^\/values\/([^?]+)\??(.*)$/)!;
    const [tab, cell] = range.split('!');
    if (method === 'GET') return { data: { values: cell === '1:1' ? tabs[tab].slice(0, 1) : tabs[tab] } };
    writes.push(query);
    const rows = (data as any).values;
    const [row] = rows;
    if (range.endsWith(':append')) tabs[tab].push(...rows);
    else tabs[tab][Number(cell.slice(1)) - 1] = row;
    return { data: {} };
  };
  return { tabs, writes, request };
}

describe('Sheets storage', () => {
  it('creates tabs, stores raw values and leaves other tabs alone', async () => {
    const sheet = fakeSheets();
    const repo = new Repo(new SheetsBackend('sheet', sheet.request));
    const row = await repo.insert('Campuses', { shortName: '=1+1', name: 'A', color: '#000000', currency: 'BRL' }, 'u1');
    await repo.update('Campuses', row.id, { name: 'B' }, 1, 'u1');
    expect((await repo.list('Campuses'))[0]).toMatchObject({ shortName: '=1+1', name: 'B', version: '2' });
    await repo.remove('Campuses', row.id, 2, 'u1');
    expect(await repo.list('Campuses')).toEqual([]);
    expect(sheet.tabs.Sheet1).toEqual([['keep me']]);
    expect(sheet.writes.every((q) => q.includes('valueInputOption=RAW'))).toBe(true);
  });
});

describe('Sheets quota', () => {
  it('reads all tabs with one request, even on a cold start', async () => {
    const sheet = fakeSheets();
    await new Repo(new SheetsBackend('sheet', sheet.request)).list('Users');
    let reads = 0;
    const counted: Request = (options) => {
      if ((options.method ?? 'GET') === 'GET') reads++;
      return sheet.request(options);
    };
    const repo = new Repo(new SheetsBackend('sheet', counted));
    await Promise.all([repo.list('Users'), repo.list('Events'), repo.list('Campuses')]);
    await repo.list('Proposals');
    expect(reads).toBe(1);
  });

  it('waits and tries again when Google is busy, then gives up', async () => {
    const sheet = fakeSheets();
    const waits: number[] = [];
    let failures = 2;
    const busy: Request = async (options) => {
      if (failures-- > 0) throw Object.assign(new Error('busy'), { response: { status: 429 } });
      return sheet.request(options);
    };
    const wait = async (ms: number) => void waits.push(ms);
    expect(await new Repo(new SheetsBackend('sheet', busy, wait)).list('Users')).toEqual([]);
    expect(waits).toHaveLength(2);

    failures = 99;
    await expect(new Repo(new SheetsBackend('sheet', busy, wait)).list('Users')).rejects.toThrow('busy');
    expect(waits).toHaveLength(5);
  });
});

describe('upgrades', () => {
  it('adds new columns at the end without moving data', async () => {
    const sheet = fakeSheets();
    const old = ['id', 'campusId', 'ministryId', 'name', 'startDate', 'endDate', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version', 'deletedAt'];
    sheet.tabs.Events = [old, ['e1', 'c', '', 'Camp', '2026-07-01', '2026-07-02', 'x', 'u', 'x', 'u', '1', '']];
    const repo = new Repo(new SheetsBackend('sheet', sheet.request));
    expect((await repo.list('Events'))[0]).toMatchObject({ name: 'Camp', version: '1', proposalId: '' });
    expect(sheet.tabs.Events[0]).toEqual([...old, 'proposalId']);
  });
});
