export default function StatsCard({ label, value, icon: Icon = null, helper }) {
  return (
    <div className="bg-surface border border-border rounded-xl p-5 flex items-start justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          {label}
        </p>
        <p className="font-serif text-[30px] font-semibold text-ink leading-none tabular-nums">
          {value}
        </p>
        {helper ? (
          <p className="text-xs text-ink-secondary pt-1">{helper}</p>
        ) : null}
      </div>

      {Icon ? (
        <div className="w-10 h-10 rounded-lg bg-sunken border border-border flex items-center justify-center text-ink-secondary shrink-0">
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
}
