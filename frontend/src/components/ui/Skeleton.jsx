export default function Skeleton({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={['animate-pulse rounded-lg bg-sunken', className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-surface border border-border rounded-[16px] p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-3">
      <Skeleton className="h-5 w-2/3" />
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-5/6" />
        <Skeleton className="h-3.5 w-3/5" />
      </div>
      <div className="pt-2 flex items-center justify-between">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-6 w-6 rounded-full" />
      </div>
    </div>
  );
}

export function SkeletonRow({ className = '' }) {
  return (
    <div
      className={[
        'px-5 py-4 flex items-center justify-between gap-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="space-y-2 flex-1 min-w-0">
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-3.5 w-3/4 max-w-full" />
      </div>
      <Skeleton className="h-4 w-16 shrink-0" />
    </div>
  );
}

export function SkeletonText({ lines = 3, className = '' }) {
  const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-5/6', 'w-2/3'];
  return (
    <div className={['space-y-2.5', className].filter(Boolean).join(' ')}>
      {Array.from({ length: Math.max(1, lines) }, (_, idx) => (
        <Skeleton
          key={idx}
          className={`h-4 ${widths[idx % widths.length]}`}
        />
      ))}
    </div>
  );
}
