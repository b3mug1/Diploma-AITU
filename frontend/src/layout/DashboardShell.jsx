import React, { useEffect, useState } from 'react';
import { unreadNotificationCount } from '../api/api';
import { ChangePasswordDialog } from '../auth/ChangePasswordDialog';
import { NotificationsPanel } from '../insights/NotificationsPanel';
import { insightNavigation } from '../insights/insightNavigation';
import { AuditPanel } from '../insights/AuditPanel';
import { ReportsPanel } from '../insights/ReportsPanel';

const roleNames = {
  admin: 'Администратор',
  student: 'Студент',
  technician: 'Техник',
};

export function DashboardShell({
  user,
  onLogout,
  loggingOut,
  title,
  subtitle,
  navigation = [],
  activeTab,
  onTabChange,
  children,
}) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [insightTab, setInsightTab] = useState(null);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      Promise.resolve(unreadNotificationCount())
        .then((count) => { if (active) setUnread(Number(count) || 0); })
        .catch(() => {});
    };
    refresh();
    window.addEventListener('notifications-changed', refresh);
    return () => { active = false; window.removeEventListener('notifications-changed', refresh); };
  }, [user.id]);
  const extraNavigation = insightNavigation(user.role);
  const allowedInsightTab = extraNavigation.some(item => item.id === insightTab) ? insightTab : null;
  const visibleTitle = extraNavigation.find(item => item.id === insightTab)?.label || title;
  return (
    <div className="app">
      <aside>
        <a className="brand" href="/" aria-label="AITU Locker Management System">aitu<span className="brand-dot">®</span></a>
        <div className="workspace">LOCKER MANAGEMENT</div>
        <nav aria-label="Разделы">
          {[...navigation, ...extraNavigation].map((item) => (
            <button
              key={item.id}
              className={(insightTab || activeTab) === item.id ? 'selected' : ''}
              onClick={() => {
                if (extraNavigation.some(extra => extra.id === item.id)) setInsightTab(item.id);
                else { setInsightTab(null); onTabChange?.(item.id); }
              }}
              aria-current={(insightTab || activeTab) === item.id ? 'page' : undefined}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.id === 'notifications' && unread > 0 && <span className="nav-badge" aria-label={`${unread} непрочитанных уведомлений`}>{unread}</span>}
              <span className="nav-arrow" aria-hidden="true">↗</span>
            </button>
          ))}
        </nav>
        <div className="aside-bottom account-panel">
          <span className="small-label">ASTANA IT UNIVERSITY</span>
          <div className="account-avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</div>
          <div className="account-name">{user.username}<small>{roleNames[user.role] || user.role}</small></div>
          <button className="logout-button" onClick={onLogout} disabled={loggingOut}>
            {loggingOut ? 'Выходим…' : 'Выйти из аккаунта'}
          </button>
        </div>
      </aside>
      <main>
        <header>
          <span>Управление кампусом <span className="slash">/</span> {visibleTitle}</span>
          <div className="header-tools"><span className="version">LMS / 01</span><button className="secondary account-password-button" onClick={() => setPasswordOpen(true)}>Сменить пароль</button><button className="header-logout" onClick={onLogout} disabled={loggingOut}>{loggingOut ? '…' : 'Выйти'}</button></div>
        </header>
        <section className="heading">
          <div>
            <div className="eyebrow">LOCKER MANAGEMENT SYSTEM</div>
            <h1>{visibleTitle}<span>.</span></h1>
            <p>{insightTab ? 'События и обновления университетского пространства.' : subtitle}</p>
          </div>
        </section>
        {allowedInsightTab === 'notifications' ? <NotificationsPanel key={user.id} />
          : allowedInsightTab === 'audit' && user.role === 'admin' ? <AuditPanel />
            : allowedInsightTab === 'reports' && user.role === 'admin' ? <ReportsPanel /> : children}
        <div className="page-note"><span>AITU · Campus locker management</span><span>ASTANA · KAZAKHSTAN</span></div>
      </main>
      {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}

export function Feedback({ error, notice }) {
  return <>
    {error && <div className="alert" role="alert">{error}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}
  </>;
}

const statusNames = {
  available: 'Свободен',
  occupied: 'Занят',
  maintenance: 'На ремонте',
  out_of_service: 'Недоступен',
  open: 'Новая',
  assigned: 'Назначена',
  in_progress: 'В работе',
  resolved: 'Решена',
  cancelled: 'Отменена',
};

export function StatusBadge({ status }) {
  return <span className={`badge status-${status}`}>{statusNames[status] || status}</span>;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
}

export function EmptyState({ title, detail }) {
  return <div className="empty"><span aria-hidden="true">▦</span><h3>{title}</h3><p>{detail}</p></div>;
}
