import { useTranslation } from 'react-i18next';

export function ErrorText({ code }: { code: string }) {
  const { t } = useTranslation();
  return code ? <p className="error" role="alert">{t(`errors.${code}`)}</p> : null;
}

export function Select(props: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (value: string) => void;
  empty?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <label>
      {props.label}
      <select required={props.required} disabled={props.disabled} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.empty !== undefined && <option value="">{props.empty}</option>}
        {props.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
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
