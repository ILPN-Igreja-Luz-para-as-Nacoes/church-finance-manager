import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router';
import { api, type Config, type Me } from './api';
import { AppContext, canManageUsers, seesAudit, seesProposals, useApp } from './context';
import { LANGUAGES } from './i18n';
import Campuses from './pages/Campuses';
import Categories from './pages/Categories';
import Challenges from './pages/Challenges';
import Proposals from './pages/Proposals';
import ProposalView from './pages/ProposalView';
import Events from './pages/Events';
import Forecasts from './pages/Forecasts';
import Preview from './pages/Preview';
import Rates from './pages/Rates';
import Reports from './pages/Reports';
import Ministries from './pages/Ministries';
import Records from './pages/Records';
import Changelog from './pages/Changelog';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import Legal from './pages/Legal';
import Users from './pages/Users';

function Header() {
  const { t, i18n } = useTranslation();
  const { me, setMe } = useApp();
  const navigate = useNavigate();

  async function signOut() {
    await api('auth/logout', 'POST', {}).catch(() => {});
    setMe(null);
    navigate('/');
  }

  return (
    <header>
      <Link to="/" className="brand">{t('appName')}</Link>
      <nav>
        {me && <NavLink to="/dashboard">{t('nav.dashboard')}</NavLink>}
        {me && <NavLink to="/income">{t('nav.income')}</NavLink>}
        {me && <NavLink to="/expenses">{t('nav.expenses')}</NavLink>}
        {me && <NavLink to="/events">{t('nav.events')}</NavLink>}
        {me && <NavLink to="/forecasts">{t('nav.forecasts')}</NavLink>}
        {me && <NavLink to="/reports">{t('nav.reports')}</NavLink>}
        {me && seesProposals(me) && <NavLink to="/proposals">{t('nav.proposals')}</NavLink>}
        {me && seesAudit(me) && <NavLink to="/budget-preview">{t('nav.preview')}</NavLink>}
        {me && seesAudit(me) && <NavLink to="/challenges">{t('nav.challenges')}</NavLink>}
        {me && canManageUsers(me) && <NavLink to="/ministries">{t('nav.ministries')}</NavLink>}
        {me && canManageUsers(me) && <NavLink to="/categories">{t('nav.categories')}</NavLink>}
        {me && canManageUsers(me) && <NavLink to="/rates">{t('nav.rates')}</NavLink>}
        {me?.isAdmin && <NavLink to="/campuses">{t('nav.campuses')}</NavLink>}
        {me && canManageUsers(me) && <NavLink to="/users">{t('nav.users')}</NavLink>}
      </nav>
      <select aria-label={t('language')} value={i18n.language} onChange={(e) => i18n.changeLanguage(e.target.value)}>
        {LANGUAGES.map(([code, label]) => (
          <option key={code} value={code}>{label}</option>
        ))}
      </select>
      {me && <button className="link" onClick={signOut}>{t('nav.signOut')}</button>}
    </header>
  );
}

function Private({ allow = () => true, children }: { allow?: (me: Me) => boolean; children: ReactNode }) {
  const { me } = useApp();
  if (!me) return <Navigate to="/" replace />;
  return allow(me) ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<Config | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<Config>('config').then(setConfig).catch(() => {});
    api<{ user: Me }>('me')
      .then((r) => setMe(r.user))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppContext.Provider value={{ config, me, setMe }}>
      <Header />
      <main>
        <Routes>
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/changelog" element={<Changelog />} />
          <Route path="/" element={<Home />} />
          {loading ? (
            <Route path="*" element={<p>{t('loading')}</p>} />
          ) : (
            <>
              <Route path="/dashboard" element={<Private><Dashboard /></Private>} />
              <Route path="/campuses" element={<Private allow={(u) => u.isAdmin}><Campuses /></Private>} />
              <Route path="/income" element={<Private><Records key="income" kind="income" /></Private>} />
              <Route path="/expenses" element={<Private><Records key="expense" kind="expense" /></Private>} />
              <Route path="/events" element={<Private><Events /></Private>} />
              <Route path="/forecasts" element={<Private><Forecasts /></Private>} />
              <Route path="/reports" element={<Private><Reports /></Private>} />
              <Route path="/proposals" element={<Private allow={seesProposals}><Proposals /></Private>} />
              <Route path="/proposals/:id" element={<Private allow={seesProposals}><ProposalView /></Private>} />
              <Route path="/budget-preview" element={<Private allow={seesAudit}><Preview /></Private>} />
              <Route path="/challenges" element={<Private allow={seesAudit}><Challenges /></Private>} />
              <Route path="/rates" element={<Private allow={canManageUsers}><Rates /></Private>} />
              <Route path="/ministries" element={<Private allow={canManageUsers}><Ministries /></Private>} />
              <Route path="/categories" element={<Private allow={canManageUsers}><Categories /></Private>} />
              <Route path="/users" element={<Private allow={canManageUsers}><Users /></Private>} />
              <Route path="*" element={<p>{t('notFound')}</p>} />
            </>
          )}
        </Routes>
      </main>
      <footer>
        <Link to="/privacy">{t('footer.privacy')}</Link>
        <Link to="/terms">{t('footer.terms')}</Link>
        <Link to="/changelog">{t('footer.version')} {__APP_VERSION__} · {t('footer.changelog')}</Link>
        {config && config.environment !== 'Production' && <span className="env">{config.environment}</span>}
      </footer>
    </AppContext.Provider>
  );
}
