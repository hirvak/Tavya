import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Mic, Plus, Star } from 'lucide-react';

const QUICK_ACTION_ITEMS = [
  {
    to: '/notes/new',
    title: 'Create a Note',
    subtitle: 'Start a fresh draft',
    icon: Plus,
    iconWrapClass: 'bg-accent-soft border border-accent/25 text-accent',
    cardHoverClass: 'hover:border-accent/60',
    arrowClass: 'text-accent',
  },
  {
    to: '/record',
    title: 'Record Audio',
    subtitle: 'Capture voice in studio',
    icon: Mic,
    iconWrapClass: 'bg-sage-soft border border-sage-border text-sage',
    cardHoverClass: 'hover:border-sage-border',
    arrowClass: 'text-sage',
  },
  {
    to: '/notes',
    title: 'View All Notes',
    subtitle: 'Browse your workspace',
    icon: FileText,
    iconWrapClass: 'bg-sunken border border-border text-ink-secondary',
    cardHoverClass: 'hover:border-ink-muted/70',
    arrowClass: 'text-ink-muted',
  },
  {
    to: '/notes?favourite=true',
    title: 'View Favourites',
    subtitle: 'Starred notes shortcut',
    icon: Star,
    iconWrapClass: 'bg-warning/15 border border-warning/30 text-warning',
    iconClass: 'fill-warning text-warning',
    cardHoverClass: 'hover:border-warning/60',
    arrowClass: 'text-ink-muted',
  },
];

export default function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="quick-actions-heading"
          className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted"
        >
          Quick actions
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {QUICK_ACTION_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={[
                'group bg-surface border border-border rounded-2xl p-4 shadow-[var(--shadow-card)]',
                'hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-[1px]',
                'flex items-center justify-between gap-3 transition-[border-color,box-shadow,transform] duration-150 ease-in-out',
                item.cardHoverClass,
              ].join(' ')}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={[
                    'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                    item.iconWrapClass,
                  ].join(' ')}
                >
                  <Icon
                    size={18}
                    strokeWidth={1.75}
                    className={item.iconClass || ''}
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-ink-muted truncate">
                    {item.subtitle}
                  </p>
                </div>
              </div>
              <ArrowRight
                size={16}
                strokeWidth={1.75}
                className={[
                  'shrink-0 transition-transform duration-150 ease-in-out group-hover:translate-x-0.5',
                  item.arrowClass,
                ].join(' ')}
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
