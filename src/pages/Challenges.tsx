import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Campus, type Challenge } from '../api';
import { ErrorText } from '../components';
import { day, money } from '../format';
import { campusList, list, useData } from '../hooks';

function Thread({ challenge, campus, busy, run }: { challenge: Challenge; campus?: Campus; busy: boolean; run: (a: () => Promise<unknown>) => Promise<boolean> }) {
  const { t, i18n } = useTranslation();
  const [message, setMessage] = useState('');

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (await run(() => api(`challenges/${challenge.id}/messages`, 'POST', { message }))) setMessage('');
  }

  const e = challenge.expense;
  return (
    <div className="panel">
      <p>
        <span className={`status ${challenge.status}`}>{t(`challenges.status.${challenge.status}`)}</span>{' '}
        <strong>{e ? e.category : t('challenges.removed')}</strong>
        {e && campus && ` · ${day(e.date, i18n.language)} · ${campus.shortName} · ${money(Number(e.finalAmount), campus.currency, i18n.language)}`}
      </p>
      {challenge.messages.map((m) => (
        <p key={m.id} className="message">
          <strong>{m.authorName}</strong> <span className="muted">{new Date(m.createdAt).toLocaleString(i18n.language)}</span><br />
          {m.message}
        </p>
      ))}
      {challenge.canReply && (
        <form onSubmit={reply}>
          <label>{t('challenges.reply')}<textarea required maxLength={1000} rows={2} value={message} onChange={(ev) => setMessage(ev.target.value)} /></label>
          <div className="actions">
            <button disabled={busy}>{t('challenges.send')}</button>
            {challenge.canClose && (
              <button type="button" className="link" disabled={busy} onClick={() => run(() => api(`challenges/${challenge.id}/close`, 'POST', {}))}>
                {t('challenges.close')}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

export default function Challenges() {
  const { t } = useTranslation();
  const { data, error, busy, run } = useData(async () => {
    const [campuses, challenges] = await Promise.all([campusList(), list<Challenge>('challenges')]);
    return { campuses, challenges };
  });
  const order = { open: 0, answered: 1, closed: 2 };

  return (
    <section>
      <h1>{t('challenges.title')}</h1>
      <p className="muted">{t('challenges.hint')}</p>
      <ErrorText code={error} />
      {!data && !error && <p>{t('loading')}</p>}
      {data?.challenges.length === 0 && <p className="muted">{t('common.empty')}</p>}
      {data && [...data.challenges].sort((a, b) => order[a.status] - order[b.status]).map((c) => (
        <Thread key={c.id} challenge={c} campus={data.campuses.find((x) => x.id === c.campusId)} busy={busy} run={run} />
      ))}
    </section>
  );
}
