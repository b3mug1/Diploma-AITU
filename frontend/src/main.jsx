import React from 'react';
import { createRoot } from 'react-dom/client';
import { AdminDashboard } from './dashboards/AdminDashboard';
import { AuthGate } from './auth/AuthGate';
import { StudentDashboard } from './dashboards/StudentDashboard';
import { TechnicianDashboard } from './dashboards/TechnicianDashboard';
import { Splash } from './ui/Splash';
import { NotFound } from './ui/NotFound';
import { isKnownPath, usePathname } from './routing';
import './ui/theme';
import './styles/styles.css';
import { t, useLanguage } from './i18n/i18n';

function App({ user, onLogout, loggingOut }) {
  const props = { user, onLogout, loggingOut };
  if (user.role === 'admin') return <AdminDashboard {...props} />;
  if (user.role === 'student') return <StudentDashboard {...props} />;
  if (user.role === 'technician') return <TechnicianDashboard {...props} />;
  return <main className="login-page"><section className="modal"><h1>{t('Нет доступного интерфейса')}</h1><p>{t('Для этой роли пока не настроена рабочая панель.')}</p><button onClick={onLogout}>{t('Выйти')}</button></section></main>;
}

function Root() {
  useLanguage();
  const pathname = usePathname();
  // An address no role has a page for: answer 404 without asking to sign in.
  if (!isKnownPath(pathname)) return <NotFound standalone />;
  return <><Splash /><AuthGate>{(auth) => <App {...auth} />}</AuthGate></>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><Root /></React.StrictMode>);
