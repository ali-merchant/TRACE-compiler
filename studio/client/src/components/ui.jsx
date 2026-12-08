import Icon from './Icon.jsx';

export function Spinner({ size = 14, className = '' }) {
  return <Icon name="loader" size={size} className={`animate-spin ${className}`} strokeWidth={2.2} />;
}

const PHASE_STYLES = {
  lexical: 'border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-300',
  syntax: 'border-orange-400/30 bg-orange-400/10 text-orange-300',
  semantic: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  runtime: 'border-red-400/30 bg-red-400/10 text-red-300',
};

export function PhaseBadge({ phase }) {
  return <span className={`chip ${PHASE_STYLES[phase] || 'border-ink-500 text-fg-300'}`}>{phase}</span>;
}

export function StatusIcon({ status, size = 14 }) {
  if (status === 'pass') return <Icon name="check" size={size} strokeWidth={2.4} className="text-ok" />;
  if (status === 'fail') return <Icon name="x" size={size} strokeWidth={2.4} className="text-bad" />;
  if (status === 'running') return <Spinner size={size} className="text-accent" />;
  return <Icon name="minus" size={size} strokeWidth={2.2} className="text-fg-500" />;
}

export function EmptyState({ icon = 'info', title, children, tone = 'muted' }) {
  const toneCls = tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-fg-500';
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 px-6 py-10 text-center animate-fade-in">
      <div className={`grid h-10 w-10 place-items-center rounded-xl border border-ink-600 bg-ink-800 ${toneCls}`}>
        <Icon name={icon} size={18} />
      </div>
      <div className="text-sm font-medium text-fg-200">{title}</div>
      {children ? <div className="max-w-md text-[13px] leading-relaxed text-fg-400">{children}</div> : null}
    </div>
  );
}

export function SkeletonLines({ rows = 10 }) {
  return (
    <div className="space-y-2.5 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-3 rounded bg-ink-700/70 animate-pulse-soft"
          style={{ width: `${40 + ((i * 37) % 55)}%`, animationDelay: `${i * 60}ms` }}
        />
      ))}
    </div>
  );
}

export function Segmented({ value, onChange, options, size = 'sm' }) {
  return (
    <div className="seg" role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={size === 'xs' ? '!px-2 !py-0.5' : ''}
          title={o.title}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, accent = false, tone }) {
  const toneCls = tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-bad' : accent ? 'text-accent' : 'text-fg-100';
  return (
    <div className="min-w-0 rounded-lg border border-ink-700 bg-ink-800/70 px-3 py-2">
      <div className="label-caps truncate">{label}</div>
      <div className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${toneCls}`}>{value}</div>
      {sub ? <div className="truncate text-[11px] text-fg-500">{sub}</div> : null}
    </div>
  );
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 100) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}

export function TabToolbar({ children, className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-850/80 px-3 py-2 ${className}`}>
      {children}
    </div>
  );
}
