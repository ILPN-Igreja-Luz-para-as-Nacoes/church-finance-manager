import { randomUUID } from 'node:crypto';
import { ApiError, META, NUMERIC, SCHEMA, type Cell, type Row, type Tab } from './types';

/** Raw access to a tab: a grid of strings whose first line is the header. */
export interface Backend {
  read(tab: Tab): Promise<string[][]>;
  append(tab: Tab, cells: Cell[]): Promise<void>;
  /** rowNumber is 1-based, as in the spreadsheet (the header is row 1). */
  write(tab: Tab, rowNumber: number, cells: Cell[]): Promise<void>;
}

export const headerFor = (tab: Tab): string[] => ['id', ...SCHEMA[tab], ...META.slice(1)];

export class MemoryBackend implements Backend {
  private tabs = new Map<Tab, string[][]>();
  private grid(tab: Tab): string[][] {
    let grid = this.tabs.get(tab);
    if (!grid) {
      grid = [headerFor(tab)];
      this.tabs.set(tab, grid);
    }
    return grid;
  }
  async read(tab: Tab) {
    return this.grid(tab).map((r) => [...r]);
  }
  async append(tab: Tab, cells: Cell[]) {
    this.grid(tab).push(cells.map(String));
  }
  async write(tab: Tab, rowNumber: number, cells: Cell[]) {
    this.grid(tab)[rowNumber - 1] = cells.map(String);
  }
}

const toCells = (header: string[], row: Row): Cell[] =>
  header.map((c) => (NUMERIC.has(c) && row[c] ? Number(row[c]) : (row[c] ?? '')));

interface Stored {
  row: Row;
  rowNumber: number;
  header: string[];
}

export class Repo {
  private cache = new Map<Tab, { at: number; data: Stored[]; header: string[] }>();

  constructor(private backend: Backend, private ttlMs = 15_000) {}

  /** Forces the next reads to come from the sheet. Used before any change. */
  invalidate() {
    this.cache.clear();
  }

  private async load(tab: Tab, fresh = false) {
    const hit = this.cache.get(tab);
    if (!fresh && hit && Date.now() - hit.at < this.ttlMs) return hit;
    const grid = await this.backend.read(tab);
    // Columns are matched by header name, so reordering them in the sheet is harmless.
    const header = grid[0]?.length ? grid[0].map(String) : headerFor(tab);
    const missing = headerFor(tab).filter((c) => !header.includes(c));
    if (missing.length) throw new ApiError(500, 'sheet_schema');
    const data: Stored[] = [];
    for (let i = 1; i < grid.length; i++) {
      const row: Row = {};
      header.forEach((column, c) => (row[column] = String(grid[i][c] ?? '')));
      if (row.id) data.push({ row, rowNumber: i + 1, header });
    }
    const entry = { at: Date.now(), data, header };
    this.cache.set(tab, entry);
    return entry;
  }

  async list(tab: Tab): Promise<Row[]> {
    const { data } = await this.load(tab);
    return data.filter((s) => !s.row.deletedAt).map((s) => ({ ...s.row }));
  }

  async insert(tab: Tab, values: Row, actorId: string): Promise<Row> {
    const { header } = await this.load(tab);
    const now = new Date().toISOString();
    const id = values.id || randomUUID();
    const row: Row = {
      ...values,
      id,
      createdAt: now,
      createdBy: actorId,
      updatedAt: now,
      updatedBy: actorId,
      version: '1',
      deletedAt: '',
    };
    await this.backend.append(tab, toCells(header, row));
    this.cache.delete(tab);
    return row;
  }

  /** Optimistic concurrency: rejects when the row changed since the caller read it. */
  async update(tab: Tab, id: string, patch: Row, version: number | null, actorId: string): Promise<Row> {
    const { data } = await this.load(tab, true);
    const stored = data.find((s) => s.row.id === id && !s.row.deletedAt);
    if (!stored) throw new ApiError(404, 'not_found');
    if (version !== null && Number(stored.row.version) !== version) throw new ApiError(409, 'conflict');
    const row: Row = {
      ...stored.row,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
      updatedBy: actorId,
      version: String(Number(stored.row.version) + 1),
    };
    await this.backend.write(tab, stored.rowNumber, toCells(stored.header, row));
    this.cache.delete(tab);
    return row;
  }

  async remove(tab: Tab, id: string, version: number | null, actorId: string) {
    return this.update(tab, id, { deletedAt: new Date().toISOString() }, version, actorId);
  }
}
