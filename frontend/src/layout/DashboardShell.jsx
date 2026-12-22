import React, { useEffect, useRef, useState } from 'react';
import { unreadNotificationCount } from '../api/api';
import { ChangePasswordDialog } from '../auth/ChangePasswordDialog';
import { NotificationsPanel } from '../insights/NotificationsPanel';
import { NotificationsPreview } from '../insights/NotificationsPreview';
import { insightNavigation } from '../insights/insightNavigation';
import { AuditPanel } from '../insights/AuditPanel';
import { ReportsPanel } from '../insights/ReportsPanel';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { useReveal } from '../ui/motion';
import { useTableLabels } from '../ui/tableLabels';
import { dateText, dayText, serverText, statusName, t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NotFound } from '../ui/NotFound';
import { isStickerPath, navigate, pathSection, usePathname } from '../routing';
import { ScanDialog } from '../ui/ScanDialog';
import { parseLockerCode } from '../ui/qr';

// Phones show this many sections in the bottom bar; the rest open with «Ещё».
const PRIMARY_SECTIONS = 4;

const COLLAPSED_KEY = 'sidebar-collapsed';

// Storage can be blocked by the browser; the menu then simply starts expanded.
function readCollapsed() {
  try { return localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
}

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
  greeting = false,
  navigation = [],
  activeTab,
  onTabChange,
  onScanCode,
  scanReady = true,
  children,
}) {
  const [scanOpen, setScanOpen] = useState(false);
  // A sticker opens /l/<number>: remember the number until the page has its data.
  const [linkedCode, setLinkedCode] = useState(() => {
    const match = window.location.pathname.match(/^\/l\/([^/]+)\/?$/);
    try { return match ? parseLockerCode(decodeURIComponent(match[1])) : null; } catch { return null; }
  });
  useEffect(() => {
    if (!linkedCode || !scanReady || !onScanCode) return;
    window.history.replaceState(null, '', '/');
    setLinkedCode(null);
    onScanCode(linkedCode);
  }, [linkedCode, scanReady, onScanCode]);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bell = useRef(null);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const menu = useRef(null);
  const bar = useRef(null);
  useEffect(() => {
    if (!menuOpen && !moreOpen && !bellOpen) return undefined;
    const dismiss = (event) => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'keydown' || !menu.current?.contains(event.target)) setMenuOpen(false);
      if (event.type === 'keydown' || !bar.current?.contains(event.target)) setMoreOpen(false);
      if (event.type === 'keydown' || !bell.current?.contains(event.target)) setBellOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', dismiss); };
  }, [menuOpen, moreOpen, bellOpen]);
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
  const sections = [...navigation, ...extraNavigation];
  const section = pathSection(usePathname());
  // A section of another role, or a nested path, has no page here.
  const notFound = section !== '' && !isStickerPath() && !sections.some(item => item.id === section);
  const insightTab = extraNavigation.some(item => item.id === section) ? section : null;
  const allowedInsightTab = insightTab;
  const visibleTitle = notFound ? t('Страница не найдена') : t(extraNavigation.find(item => item.id === insightTab)?.label) || title;
  const content = useReveal(notFound ? 'not-found' : insightTab || activeTab);
  const app = useTableLabels();
  const current = notFound ? null : insightTab || activeTab;
  const hasMore = sections.length > PRIMARY_SECTIONS;
  const hiddenIsCurrent = hasMore && sections.findIndex(item => item.id === current) >= PRIMARY_SECTIONS;
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0'); } catch { /* the choice lasts until reload */ }
  }
  function open(id) {
    setMoreOpen(false);
    setBellOpen(false);
    if (extraNavigation.some(extra => extra.id === id)) navigate(`/${id}`);
    else if (onTabChange) onTabChange(id);
    else navigate(`/${id}`);
  }
  return (
    <div className={`app ${collapsed ? 'is-collapsed' : ''}`} ref={app}>
      <aside className="sidebar" ref={bar}>
        <a className="brand" href="/" aria-label="Qulyp">
          <Logo className="brand-mark" size={40} solid />
          <span>Qulyp<small>{t(roleNames[user.role] || user.role)}</small></span>
        </a>
        <nav aria-label={t('Разделы')} className={moreOpen ? 'is-open' : ''}>
          {sections.slice(0, hasMore ? PRIMARY_SECTIONS : undefined).map((item) => (
            <button
              key={item.id}
              className={current === item.id ? 'selected' : undefined}
              onClick={() => open(item.id)}
              title={collapsed ? t(item.label) : undefined}
              aria-current={current === item.id ? 'page' : undefined}
            >
              <span className="nav-icon"><Icon name={item.icon} size={20} /></span>
              <span className="nav-label">{t(item.label)}</span>
              {item.id === 'notifications' && unread > 0 && <span className="nav-badge" aria-label={t('{n} непрочитанных уведомлений', { n: unread })}>{unread}</span>}
            </button>
          ))}
          {hasMore && <div className="nav-sheet">
            {sections.slice(PRIMARY_SECTIONS).map((item) => (
              <button
                key={item.id}
                className={current === item.id ? 'selected' : undefined}
                onClick={() => open(item.id)}
                title={collapsed ? t(item.label) : undefined}
                aria-current={current === item.id ? 'page' : undefined}
              >
                <span className="nav-icon"><Icon name={item.icon} size={20} /></span>
                <span className="nav-label">{t(item.label)}</span>
                {item.id === 'notifications' && unread > 0 && <span className="nav-badge" aria-label={t('{n} непрочитанных уведомлений', { n: unread })}>{unread}</span>}
              </button>
            ))}
          </div>}
          {hasMore && <button type="button" className={`nav-more ${hiddenIsCurrent ? 'selected' : ''}`} aria-expanded={moreOpen} onClick={() => setMoreOpen(value => !value)}>
            <span className="nav-icon"><Icon name={moreOpen ? 'close' : 'more'} size={20} /></span><span className="nav-label">{t('Ещё')}</span>
          </button>}
        </nav>
        <button type="button" className="sidebar-toggle" aria-expanded={!collapsed} onClick={toggleCollapsed}
          aria-label={collapsed ? t('Развернуть меню') : t('Свернуть меню')} title={collapsed ? t('Развернуть меню') : undefined}>
          <span className="nav-icon"><Icon name="panel" size={20} /></span><span className="nav-label">{t('Свернуть')}</span>
        </button>
      </aside>
      <main>
        <header className="workspace-header">
          <div className="topbar">
            <div className="account" ref={menu}>
              <button type="button" className="avatar" aria-label={t('Меню аккаунта')} aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>{user.username.slice(0, 1).toUpperCase()}</button>
              {menuOpen && <div className="account-menu">
                <p><b>{user.username}</b><small>{t(roleNames[user.role] || user.role)}</small></p>
                <ThemeToggle className="menu-item menu-theme" withLabel />
                <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); setPasswordOpen(true); }}><Icon name="key" />{t('Сменить пароль')}</button>
                <button type="button" className="menu-item danger-text" onClick={onLogout} disabled={loggingOut}><Icon name="logout" />{loggingOut ? t('Выходим…') : t('Выйти из аккаунта')}</button>
              </div>}
            </div>
            <span className="topbar-title" aria-hidden="true">Qulyp</span>
            <LanguageSwitch />
            <ThemeToggle className="round-button topbar-theme" />
            {onScanCode && <button type="button" className="round-button topbar-scan" aria-label={t('Сканировать QR-код')} title={t('Сканировать QR-код')} onClick={() => setScanOpen(true)}><Icon name="scan" size={20} /></button>}
            <div className="bell" ref={bell}>
              <button type="button" className="round-button" aria-expanded={bellOpen} aria-label={t('Открыть уведомления, непрочитанных: {n}', { n: unread })} onClick={() => setBellOpen(value => !value)}>
                <Icon name="notifications" size={20} />{unread > 0 && <i className="dot" />}
              </button>
              {bellOpen && <NotificationsPreview onShowAll={() => open('notifications')} />}
            </div>
          </div>
          <div className="heading">
            <h1>{greeting && !insightTab && !notFound ? <>{t('Привет, {name}', { name: user.username })} <span className="wave" aria-hidden="true">👋</span></> : visibleTitle}</h1>
            <p>{notFound ? '' : insightTab ? t('События и обновления по шкафчикам.') : subtitle}</p>
          </div>
        </header>
        <div ref={content} className="content" key={notFound ? 'not-found' : insightTab || 'main'}>
        {notFound ? <NotFound />
          : allowedInsightTab === 'notifications' ? <NotificationsPanel key={user.id} />
          : allowedInsightTab === 'audit' && user.role === 'admin' ? <AuditPanel />
            : allowedInsightTab === 'reports' && user.role === 'admin' ? <ReportsPanel /> : children}
        </div>
      </main>
      {scanOpen && <ScanDialog onClose={() => setScanOpen(false)} onCode={(code) => { setScanOpen(false); onScanCode(code); }} />}
      {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}

export function Feedback({ error, notice }) {
  return <>
    {error && <div className="alert" role="alert">{serverText(error)}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}
  </>;
}

export function StatusBadge({ status }) {
  return <span className={`badge status-${status}`}>{statusName(status)}</span>;
}

/** A due date from the API ("2027-06-30"), shown without a time. */
export function formatDay(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : dayText(date);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateText(date);
}

export function EmptyState({ title, detail }) {
  return <div className="empty"><span><Icon name="lockers" size={34} /></span><h3>{title}</h3><p>{detail}</p></div>;
}
