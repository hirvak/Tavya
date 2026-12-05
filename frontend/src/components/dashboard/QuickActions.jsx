import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Plus, Star } from 'lucide-react';

export default function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2
        id="quick-actions-heading"
        className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
      >
        Quick actions
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/notes/new"
          className="bg-surface border border-border hover:border-accent rounded-xl p-4 flex items-center justify-between gap-3 transition-[color,border-color] duration-150 ease-in-out"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate">
                Create a Note
              </p>
              <p className="text-xs text-ink-muted truncate">
                Start a fresh draft
              </p>
            </div>
          </div>
          <ArrowRight
            size={18}
            strokeWidth={1.75}
            className="text-accent shrink-0"
            aria-hidden="true"
          />
        </Link>

        <Link
          to="/notes"
          className="bg-surface border border-border hover:border-ink-muted rounded-xl p-4 flex items-center justify-between gap-3 transition-[color,border-color] duration-150 ease-in-out"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-sunken border border-border text-ink-secondary flex items-center justify-center shrink-0">
              <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate">
                View All Notes
              </p>
              <p className="text-xs text-ink-muted truncate">
                Browse your workspace
              </p>
            </div>
          </div>
          <ArrowRight
            size={18}
            strokeWidth={1.75}
            className="text-ink-muted shrink-0"
            aria-hidden="true"
          />
        </Link>

        <Link
          to="/notes?favourite=true"
          className="bg-surface border border-border hover:border-ink-muted rounded-xl p-4 flex items-center justify-between gap-3 transition-[color,border-color] duration-150 ease-in-out"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-sunken border border-border text-ink-secondary flex items-center justify-center shrink-0">
              <Star
                size={18}
                strokeWidth={1.75}
                className="fill-warning text-warning"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate">
                View Favourites
              </p>
              <p className="text-xs text-ink-muted truncate">
                Starred notes shortcut
              </p>
            </div>
          </div>
          <ArrowRight
            size={18}
            strokeWidth={1.75}
            className="text-ink-muted shrink-0"
            aria-hidden="true"
          />
        </Link>
      </div>
    </section>
  );
}
