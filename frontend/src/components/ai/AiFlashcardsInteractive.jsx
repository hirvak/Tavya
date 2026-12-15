import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

export default function AiFlashcardsInteractive({ data }) {
  const flashcards = useMemo(
    () => (Array.isArray(data?.flashcards) ? data.flashcards : []),
    [data]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    setCurrentIndex(0);
    setIsFlipped(false);
  }, [data]);

  if (flashcards.length === 0) return null;

  const safeIndex = Math.min(currentIndex, flashcards.length - 1);
  const card = flashcards[safeIndex];
  const progressPercent = Math.round(((safeIndex + 1) / flashcards.length) * 100);

  const goToIndex = (nextIdx) => {
    const bounded = Math.max(0, Math.min(flashcards.length - 1, nextIdx));
    setCurrentIndex(bounded);
    setIsFlipped(false);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="font-mono tabular-nums font-medium text-ink-secondary">
            Card {safeIndex + 1} of {flashcards.length}
          </span>
          <span className="font-mono tabular-nums">{progressPercent}%</span>
        </div>
        <div
          className="h-1.5 w-full rounded-full bg-sunken overflow-hidden"
          role="progressbar"
          aria-valuenow={safeIndex + 1}
          aria-valuemin={1}
          aria-valuemax={flashcards.length}
          aria-label="Flashcard progress"
        >
          <div
            className="h-full bg-accent transition-[width] duration-200 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => setIsFlipped((prev) => !prev)}
        aria-label={
          isFlipped
            ? `Flashcard ${safeIndex + 1} back side showing answer. Click to view question.`
            : `Flashcard ${safeIndex + 1} front side showing question. Click to reveal answer.`
        }
        className={[
          'w-full text-left rounded-2xl border p-6 sm:p-8 min-h-[240px] shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] flex flex-col justify-between gap-5',
          'transition-[background-color,border-color,box-shadow] duration-150 ease-in-out cursor-pointer',
          isFlipped
            ? 'bg-sage-soft/45 border-sage-border'
            : 'bg-paper/75 border-border hover:border-accent/45',
        ].join(' ')}
      >
        <div className="flex items-center justify-between gap-2">
          <Badge variant={isFlipped ? 'sage' : 'accent'}>
            {isFlipped ? 'Back · Answer' : 'Front · Prompt'}
          </Badge>
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
            <RotateCw size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Click to flip</span>
          </span>
        </div>

        {!isFlipped ? (
          <div className="my-auto py-2">
            <p className="font-serif text-lg sm:text-xl font-semibold text-ink leading-relaxed break-words">
              {card.front}
            </p>
          </div>
        ) : (
          <div className="my-auto space-y-4 py-1">
            <p className="text-base sm:text-lg font-medium text-ink leading-relaxed break-words">
              {card.back}
            </p>
            {card.explanation ? (
              <div className="rounded-lg border border-border bg-surface/90 px-4 py-3 text-xs sm:text-sm text-ink-secondary leading-relaxed">
                <span className="font-semibold text-ink">Explanation: </span>
                <span className="break-words">{card.explanation}</span>
              </div>
            ) : null}
          </div>
        )}

        <div className="text-[11px] text-ink-muted">
          {isFlipped ? 'Showing answer & explanation' : 'Think of your answer, then click to flip'}
        </div>
      </button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={ChevronLeft}
          disabled={safeIndex === 0}
          onClick={() => goToIndex(safeIndex - 1)}
        >
          Previous
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={RotateCw}
          onClick={() => setIsFlipped((prev) => !prev)}
        >
          {isFlipped ? 'Show Front' : 'Flip Card'}
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          rightIcon={ChevronRight}
          disabled={safeIndex >= flashcards.length - 1}
          onClick={() => goToIndex(safeIndex + 1)}
        >
          Next
        </Button>
      </div>

      {flashcards.length > 1 ? (
        <div
          className="flex flex-wrap items-center justify-center gap-1.5 pt-1"
          aria-label="Flashcard selector"
        >
          {flashcards.map((_, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Go to card ${idx + 1}`}
                aria-current={active ? 'step' : undefined}
                onClick={() => goToIndex(idx)}
                className={[
                  'min-w-7 h-7 px-2 rounded-lg text-xs font-mono tabular-nums transition-[color,background-color,border-color] duration-150 cursor-pointer border',
                  active
                    ? 'bg-accent text-on-accent border-accent font-semibold'
                    : 'bg-surface text-ink-secondary border-border hover:bg-sunken hover:text-ink',
                ].join(' ')}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
