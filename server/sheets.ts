import { headerFor, type Backend } from './repo';
import { SCHEMA, type Cell, type Tab } from './types';

export type Request = (options: { url: string; method?: 'GET' | 'POST' | 'PUT'; data?: unknown }) => Promise<{ data: any }>;

export class SheetsBackend implements Backend {
  private ready: Promise<void> | null = null;
  private base: string;

  constructor(spreadsheetId: string, private request: Request) {
    this.base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  }

  /** Creates missing tabs and headers. Other tabs in the spreadsheet are never touched. */
  private ensure(): Promise<void> {
    this.ready ??= this.setup().catch((error) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private async setup() {
    const { data } = await this.request({ url: `${this.base}?fields=sheets.properties.title` });
    const existing = new Set<string>((data.sheets ?? []).map((s: any) => s.properties.title));
    const tabs = Object.keys(SCHEMA) as Tab[];
    const missing = tabs.filter((t) => !existing.has(t));
    if (missing.length) {
      await this.request({
        url: `${this.base}:batchUpdate`,
        method: 'POST',
        data: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
      });
    }
    // One request for all headers keeps a cold start well within the Sheets quota.
    const ranges = tabs.map((tab) => `ranges=${tab}!1:1`).join('&');
    const headers = await this.request({ url: `${this.base}/values:batchGet?${ranges}` });
    for (const [i, tab] of tabs.entries()) {
      const current: string[] = headers.data.valueRanges?.[i]?.values?.[0] ?? [];
      const missing = headerFor(tab).filter((column) => !current.includes(column));
      // Columns added by a newer version go at the end, so existing data does not move.
      if (missing.length) await this.put(tab, 1, [...current, ...missing]);
    }
  }

  private async put(tab: Tab, rowNumber: number, cells: Cell[]) {
    // RAW: user input is stored as text and can never run as a formula.
    await this.request({
      url: `${this.base}/values/${tab}!A${rowNumber}?valueInputOption=RAW`,
      method: 'PUT',
      data: { values: [cells] },
    });
  }

  async read(tab: Tab) {
    await this.ensure();
    const { data } = await this.request({ url: `${this.base}/values/${tab}?valueRenderOption=UNFORMATTED_VALUE` });
    return (data.values ?? []) as string[][];
  }

  async append(tab: Tab, rows: Cell[][]) {
    await this.ensure();
    await this.request({
      url: `${this.base}/values/${tab}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      method: 'POST',
      data: { values: rows },
    });
  }

  async write(tab: Tab, rowNumber: number, cells: Cell[]) {
    await this.ensure();
    await this.put(tab, rowNumber, cells);
  }
}
