import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

export default function Drawer({ open, onClose, title, icon, children }) {
  const panel = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink-950/60 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-[560px] flex-col border-l border-ink-600 bg-ink-850 shadow-2xl outline-none animate-slide-in"
      >
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-700 px-4">
          {icon ? <Icon name={icon} size={16} className="text-accent" /> : null}
          <h2 className="text-[14px] font-semibold text-fg-100">{title}</h2>
          <button type="button" onClick={onClose} className="btn-ghost ml-auto" aria-label="Close panel">
            <Icon name="close" size={15} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
