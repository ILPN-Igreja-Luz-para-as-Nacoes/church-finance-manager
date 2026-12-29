import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api, type Me } from '../api';
import { useApp } from '../context';

declare global {
  interface Window {
    google?: any;
  }
}

function loadGoogle(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject();
    };
    document.head.appendChild(script);
  });
}

export default function Home() {
  const { t, i18n } = useTranslation();
  const { config, me, setMe } = useApp();
  const navigate = useNavigate();
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (me || !config?.googleClientId) return;
    let active = true;
    loadGoogle()
      .then(() => {
        if (!active || !button.current) return;
        window.google.accounts.id.initialize({
          client_id: config.googleClientId,
          callback: async ({ credential }: { credential: string }) => {
            try {
              setError('');
              const { user } = await api<{ user: Me }>('auth/google', 'POST', { credential });
              setMe(user);
              navigate('/dashboard');
            } catch (e) {
              setError((e as Error).message);
            }
          },
        });
        button.current.replaceChildren();
        window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', locale: i18n.language });
      })
      .catch(() => active && setError('google_failed'));
    return () => {
      active = false;
    };
  }, [config, me, i18n.language, navigate, setMe]);

  const features = t('home.features', { returnObjects: true }) as string[];

  return (
    <section className="hero">
      <h1>{t('appName')}</h1>
      <p className="lead">{t('home.tagline')}</p>
      <ul>
        {features.map((f) => <li key={f}>{f}</li>)}
      </ul>
      <p>{t('home.about')}</p>
      {me ? (
        <p><Link to="/dashboard">{t('nav.dashboard')} →</Link></p>
      ) : (
        <>
          <h2>{t('home.signIn')}</h2>
          <div ref={button} />
          {config && !config.googleClientId && <p className="error">{t('errors.not_configured')}</p>}
          {error && <p className="error" role="alert">{t(`errors.${error}`)}</p>}
          <p className="muted">{t('home.dataUse')} <Link to="/privacy">{t('footer.privacy')}</Link></p>
        </>
      )}
    </section>
  );
}
