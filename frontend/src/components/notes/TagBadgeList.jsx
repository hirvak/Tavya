import { Tag } from 'lucide-react';
import Badge from '../ui/Badge';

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
        <Badge key={tag.id} variant="accent" className="max-w-full">
          <Tag size={11} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{tag.name}</span>
        </Badge>
      ))}
      {hiddenCount > 0 ? (
        <Badge variant="neutral">+{hiddenCount}</Badge>
      ) : null}
    </div>
  );
}
