import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Campus } from '../api';
import { useApp } from '../context';

export default function Dashboard() {
  const { t } = useTranslation();
  const { me } = useApp();
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ campuses: Campus[] }>('campuses')
      .then((r) => setCampuses(r.campuses))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <section>
      <h1>{t('dashboard.welcome', { name: me!.name })}</h1>
      <h2>{t('dashboard.yourAccess')}</h2>
      {me!.isAdmin && <p>{t('dashboard.admin')}</p>}
      {error && <p className="error" role="alert">{t(`errors.${error}`)}</p>}
      <div className="cards">
        {campuses.map((c) => (
          <div key={c.id} className="card" style={{ borderTopColor: c.color }}>
            <strong>{c.name}</strong>
            <div className="muted">{c.shortName} · {c.currency}</div>
            <div>{[...new Set(me!.roles.filter((r) => r.campusId === c.id).map((r) => t(`roles.${r.role}`)))].join(', ')}</div>
          </div>
        ))}
      </div>
      <p className="muted">{t('dashboard.coming')}</p>
    </section>
  );
}
