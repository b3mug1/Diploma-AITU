import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { Flag } from './Flag';
import { languages, setLanguage, t, useLanguage } from './i18n';

/** Shows the current language; the others open on click. */
export function LanguageSwitch() {
  const language = useLanguage();
  const current = languages.find((item) => item.id === language);
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = (event) => { if (event.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  function choose(id) {
    setLanguage(id);
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <div className="language-switch" ref={root}>
      <button type="button" className="language-toggle" ref={toggle} aria-expanded={open}
        aria-label={`${t('Язык интерфейса')}: ${current.name}`} onClick={() => setOpen((value) => !value)}>
        <Flag language={current.id} /><span>{current.short}</span><Icon name="chevron" size={15} />
      </button>
      {open && <div className="language-menu">
        {languages.map((item) => (
          <button type="button" key={item.id} lang={item.id} aria-current={item.id === current.id || undefined} onClick={() => choose(item.id)}>
            <Flag language={item.id} /><span>{item.name}</span>{item.id === current.id && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>}
    </div>
  );
}
