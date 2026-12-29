import { useTranslation } from 'react-i18next';
import { useApp } from '../context';

export default function Legal({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t } = useTranslation();
  const { config } = useApp();
  const org = config?.orgName || t('appName');
  const sections = t(`legal.${kind}.sections`, { returnObjects: true, org }) as [string, string][];

  return (
    <article>
      <h1>{t(`legal.${kind}.title`)}</h1>
      <p className="muted">{t('legal.updated')}</p>
      {sections.map(([title, body]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{body}</p>
        </section>
      ))}
      <h2>{t('legal.contact')}</h2>
      <p>
        {org}
        {config?.contactEmail && <> · <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></>}
      </p>
    </article>
  );
}
