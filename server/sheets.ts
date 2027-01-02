import { APPEND_ONLY, headerFor, type Backend } from './repo';
import { SCHEMA, type Cell, type Tab } from './types';

export type Request = (options: { url: string; method?: 'GET' | 'POST' | 'PUT'; data?: unknown }) => Promise<{ data: any }>;

/** Waits between attempts when Google answers "too many requests". Kept short: functions time out. */
const RETRY_MS = [1000, 2000, 4000];

const statusOf = (error: any): number | undefined => error?.response?.status ?? error?.status;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SheetsBackend implements Backend {
  private ready: Promise<void> | null = null;
  private base: string;

  private request: Request;

  constructor(spreadsheetId: string, send: Request, wait = sleep) {
    // A 429 means Google did nothing, so sending the same request again is safe, writes included.
    this.request = async (options) => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await send(options);
        } catch (error) {
          if (statusOf(error) !== 429 || attempt >= RETRY_MS.length) throw error;
          await wait(RETRY_MS[attempt] + Math.random() * 250);
        }
      }
    };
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

  private async batch() {
    const tabs = Object.keys(SCHEMA) as Tab[];
    const ranges = tabs.map((tab) => `ranges=${APPEND_ONLY.has(tab) ? `${tab}!1:1` : tab}`).join('&');
    const { data } = await this.request({ url: `${this.base}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE` });
    return Object.fromEntries(tabs.map((tab, i) => [tab, (data.valueRanges?.[i]?.values ?? []) as string[][]])) as Record<Tab, string[][]>;
  }

  /** A spreadsheet that is already set up costs a single request, even on a cold start. */
  async readAll() {
    if (!this.ready) {
      try {
        const grids = await this.batch();
        const complete = (Object.keys(SCHEMA) as Tab[]).every((tab) => headerFor(tab).every((c) => grids[tab][0]?.includes(c)));
        if (complete) {
          this.ready = Promise.resolve();
          return grids;
        }
      } catch (error) {
        // 400 means that a tab does not exist yet.
        if (statusOf(error) !== 400) throw error;
      }
    }
    await this.ensure();
    return this.batch();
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
