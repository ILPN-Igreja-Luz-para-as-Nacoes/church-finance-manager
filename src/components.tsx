import { useTranslation } from 'react-i18next';
import { money, monthNames } from './format';

export function ErrorText({ code }: { code: string }) {
  const { t } = useTranslation();
  return code ? <p className="error" role="alert">{t(`errors.${code}`)}</p> : null;
}

export function ProposalTotals({ income, expense, currency }: { income: number; expense: number; currency: string }) {
  const { t, i18n } = useTranslation();
  const balance = (Math.round(income * 100) - Math.round(expense * 100)) / 100;
  const format = (value: number) => money(value, currency, i18n.language);
  return (
    <p className="total">
      {t('reports.income')}: <strong>{format(income)}</strong> · {t('reports.expense')}: <strong className="bad">{format(expense)}</strong> ·{' '}
      {t('proposals.balance')}: <strong className={balance < 0 ? 'bad' : undefined}>{format(balance)}</strong>
    </p>
  );
}

export function Select(props: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (value: string) => void;
  empty?: string;
  required?: boolean;
  disabled?: boolean;
  /** Keeps the given order (months, years, periods) instead of sorting by name. */
  ordered?: boolean;
}) {
  const { i18n } = useTranslation();
  const options = props.ordered
    ? props.options
    : [...props.options].sort((a, b) => a.name.localeCompare(b.name, i18n.language, { numeric: true }));
  return (
    <label>
      {props.label}
      <select required={props.required} disabled={props.disabled} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.empty !== undefined && <option value="">{props.empty}</option>}
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

export function FormActions({ editing, busy, onCancel }: { editing: boolean; busy: boolean; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="actions">
      <button disabled={busy}>{t(editing ? 'actions.save' : 'actions.add')}</button>
      {editing && <button type="button" className="link" onClick={onCancel}>{t('actions.cancel')}</button>}
    </div>
  );
}

export function RowActions({ name, busy, onEdit, onDelete }: { name: string; busy: boolean; onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <button className="link" onClick={() => { onEdit(); window.scrollTo(0, 0); }}>{t('actions.edit')}</button>
      <button className="link danger" disabled={busy} onClick={() => window.confirm(t('actions.confirmDelete', { name })) && onDelete()}>
        {t('actions.delete')}
      </button>
    </>
  );
}

/** Month and year as two fields: the native month picker is missing in some browsers. */
export function MonthInput({ label, value, onChange, optional }: { label: string; value: string; onChange: (value: string) => void; optional?: boolean }) {
  const { i18n, t } = useTranslation();
  const [year, month] = value ? value.split('-') : ['', ''];
  return (
    <label>
      {label}
      <span className="month">
        <select aria-label={`${label}: ${t('common.month')}`} required={!optional} value={month} onChange={(e) => onChange(e.target.value ? `${year || new Date().getFullYear()}-${e.target.value}` : '')}>
          <option value="">—</option>
          {monthNames(i18n.language, 'long').map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>
          ))}
        </select>
        <input aria-label={`${label}: ${t('common.year')}`} type="number" min="2000" max="2099" required={!!month} disabled={!month}
          value={year} onChange={(e) => onChange(`${e.target.value}-${month}`)} />
      </span>
    </label>
  );
}
