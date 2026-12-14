import React from 'react';
import { Flag } from './Flag';
import { languages, setLanguage, t, useLanguage } from './i18n';

export function LanguageSwitch() {
  const current = useLanguage();
  return (
    <div className="segmented language-switch" role="group" aria-label={t('Язык интерфейса')}>
      {languages.map((item) => (
        <button type="button" key={item.id} lang={item.id} aria-label={item.name} title={item.name}
          aria-pressed={current === item.id} onClick={() => setLanguage(item.id)}><Flag language={item.id} /><span>{item.short}</span></button>
      ))}
    </div>
  );
}
