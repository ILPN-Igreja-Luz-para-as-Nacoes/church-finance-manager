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
      const names = [...path.matchAll(/ranges=(\w+)!1:1/g)].map((m) => m[1]);
      return { data: { valueRanges: names.map((n) => ({ values: tabs[n].slice(0, 1) })) } };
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
