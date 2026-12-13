/**
 * Returns a formatted calendar string for today (e.g., "Friday, Dec 4, 2026").
 */
export function formatTodayDate() {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());
}

/**
 * Checks whether an ISO timestamp falls on today's local calendar date.
 */
export function isCreatedToday(isoDate) {
  if (!isoDate) return false;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;

  const now = new Date();
  return (
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate()
  );
}

/**
 * Formats an ISO timestamp into a concise relative or short date label.
 */
export function formatNoteDate(isoDate) {
  if (!isoDate) return 'Unknown date';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Unknown date';

  const diffMs = Date.now() - parsed.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24 && isCreatedToday(isoDate)) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

/**
 * Formats an ISO timestamp with date and time for the individual note view.
 */
export function formatDetailedDate(isoDate) {
  if (!isoDate) return 'Unknown';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

/**
 * Produces a single-line or compact content snippet safely from nullable note text.
 */
export function getContentPreview(content, maxLength = 120) {
  if (typeof content !== 'string') return 'No content yet';
  const cleaned = content
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^- \[[ xX]\]\s+/gm, '');
  const normalized = cleaned.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'No content yet';
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}
