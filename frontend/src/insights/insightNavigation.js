export function insightNavigation(role) {
  const items = [{ id: 'notifications', label: 'Уведомления', icon: 'notifications' }];
  if (role === 'admin') items.push(
    { id: 'audit', label: 'История действий', icon: 'audit' },
    { id: 'reports', label: 'Отчёты', icon: 'reports' },
  );
  return items;
}
