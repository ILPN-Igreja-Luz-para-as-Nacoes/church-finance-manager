import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Category } from '../api';
import { ErrorText, FormActions, RowActions } from '../components';
import { deleteItem, list, saveItem, useData } from '../hooks';

const blank: Category = { id: '', version: '0', name: '' };

function CategoryList({ path, title }: { path: string; title: string }) {
  const { t } = useTranslation();
  const { data, error, busy, run } = useData(() => list<Category>(path));
  const [form, setForm] = useState(blank);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(() => saveItem(path, form))) setForm(blank);
  }

  return (
    <div>
      <h2>{title}</h2>
      <ErrorText code={error} />
      <form onSubmit={save} className="panel">
        <label>
          {t('common.name')}
          <input required maxLength={103} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <FormActions editing={!!form.id} busy={busy} onCancel={() => setForm(blank)} />
      </form>
      {!data && !error && <p>{t('loading')}</p>}
      {data?.length === 0 && <p className="muted">{t('common.empty')}</p>}
      <ul className="list">
        {data && [...data].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
          <li key={c.id}>
            <span className="grow">{c.name}</span>
            <RowActions name={c.name} busy={busy} onEdit={() => setForm(c)} onDelete={() => run(() => deleteItem(path, c))} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Categories() {
  const { t } = useTranslation();
  return (
    <section>
      <h1>{t('categories.title')}</h1>
      <p className="muted">{t('categories.hint')}</p>
      <div className="columns">
        <CategoryList path="income-categories" title={t('categories.income')} />
        <CategoryList path="expense-categories" title={t('categories.expense')} />
      </div>
    </section>
  );
}
