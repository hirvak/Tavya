import { Loader2, Star } from 'lucide-react';

export default function FavouriteButton({
  isFavourite = false,
  onToggle,
  loading = false,
  disabled = false,
  className = '',
}) {
  const handleClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!disabled && !loading) {
      onToggle?.();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || loading}
      aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
      aria-pressed={Boolean(isFavourite)}
      title={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
      className={[
        'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out',
        'hover:bg-sunken cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {loading ? (
        <Loader2
          size={18}
          strokeWidth={1.75}
          className="animate-spin text-ink-muted"
          aria-hidden="true"
        />
      ) : (
        <Star
          size={18}
          strokeWidth={1.75}
          className={
            isFavourite
              ? 'fill-warning text-warning'
              : 'text-ink-muted hover:text-ink'
          }
          aria-hidden="true"
        />
      )}
    </button>
  );
}
