import { Tag } from 'lucide-react';

export default function TagBadgeList({
  tags = [],
  maxVisible = null,
  className = '',
}) {
  if (!Array.isArray(tags) || tags.length === 0) {
    return null;
  }

  const visibleTags =
    typeof maxVisible === 'number' && maxVisible > 0
      ? tags.slice(0, maxVisible)
      : tags;
  const hiddenCount = tags.length - visibleTags.length;

  return (
    <div
      aria-label="Note tags"
      className={['flex flex-wrap items-center gap-1.5', className]
        .filter(Boolean)
        .join(' ')}
    >
      {visibleTags.map((tag) => (
        <span
          key={tag.id}
          className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-md border border-sage-border/75 bg-sage-soft/55 type-pill text-sage"
        >
          <Tag size={10} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{tag.name}</span>
        </span>
      ))}
      {hiddenCount > 0 ? (
        <span className="type-count-badge text-ink-muted px-1">
          +{hiddenCount}
        </span>
      ) : null}
    </div>
  );
}
