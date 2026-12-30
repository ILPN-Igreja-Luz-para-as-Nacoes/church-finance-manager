import { useCallback, useEffect, useState } from 'react';
import { api, type Campus, type Item } from './api';
import { useApp } from './context';

/** Loads several lists at once and reloads them after each change. */
export function useData<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The loader is stable for the life of a page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => setData(await loader()), []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError('');
      try {
        await action();
        await load();
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  return { data, error, busy, run };
}

export const list = <T>(path: string) => api<{ items: T[] }>(path).then((r) => r.items);
export const campusList = () => api<{ campuses: Campus[] }>('campuses').then((r) => r.campuses);

export function saveItem<F extends Item>(path: string, form: F) {
  return form.id
    ? api(`${path}/${form.id}`, 'PUT', { ...form, version: Number(form.version) })
    : api(path, 'POST', form);
}

export const deleteItem = (path: string, item: Item) => api(`${path}/${item.id}?version=${item.version}`, 'DELETE');

export function usePermissions() {
  const me = useApp().me!;
  const canWrite = (campusId: string) => me.isAdmin || me.roles.some((r) => r.campusId === campusId && r.role === 'editor');
  return { canWrite, editsAnything: me.isAdmin || me.roles.some((r) => r.role === 'editor') };
}
