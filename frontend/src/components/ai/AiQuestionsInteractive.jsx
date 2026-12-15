import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, RotateCcw, XCircle } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Textarea } from '../ui/Input';

const TYPE_LABEL = {
  mcq: 'MCQ',
  short_answer: 'Short Answer',
  true_false: 'True / False',
};

export default function AiQuestionsInteractive({ data }) {
  const questions = useMemo(
    () => (Array.isArray(data?.questions) ? data.questions : []),
    [data]
  );

  const [selectedOptions, setSelectedOptions] = useState({});
  const [shortAnswers, setShortAnswers] = useState({});
  const [revealedMap, setRevealedMap] = useState({});

  useEffect(() => {
    setSelectedOptions({});
    setShortAnswers({});
    setRevealedMap({});
  }, [data]);

  const objectiveStats = useMemo(() => {
    let checked = 0;
    let correct = 0;
    questions.forEach((q, idx) => {
      if (q.question_type !== 'short_answer' && revealedMap[idx]) {
        checked += 1;
        if (selectedOptions[idx] === q.correct_answer) {
          correct += 1;
        }
      }
    });
    return { checked, correct };
  }, [questions, revealedMap, selectedOptions]);

  const allRevealed =
    questions.length > 0 && questions.every((_, idx) => Boolean(revealedMap[idx]));

  const handleToggleReveal = (idx) => {
    setRevealedMap((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleRevealAll = () => {
    if (allRevealed) {
      setRevealedMap({});
      return;
    }
    const next = {};
    questions.forEach((_, idx) => {
      next[idx] = true;
    });
    setRevealedMap(next);
  };

  const handleReset = () => {
    setSelectedOptions({});
    setShortAnswers({});
    setRevealedMap({});
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {objectiveStats.checked > 0 ? (
            <Badge variant="success">
              Score: {objectiveStats.correct} / {objectiveStats.checked} checked
            </Badge>
          ) : (
            <span className="text-xs text-ink-muted">
              Select an answer or reveal solutions to check your understanding.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={RotateCcw}
            onClick={handleReset}
          >
            Reset
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={allRevealed ? EyeOff : Eye}
            onClick={handleRevealAll}
          >
            {allRevealed ? 'Hide All Answers' : 'Reveal All Answers'}
          </Button>
        </div>
      </div>

      <ol className="space-y-4">
        {questions.map((item, idx) => {
          const isObjective =
            item.question_type === 'mcq' || item.question_type === 'true_false';
          const options = Array.isArray(item.options) ? item.options : [];
          const chosen = selectedOptions[idx];
          const isRevealed = Boolean(revealedMap[idx]);
          const isCorrect = isObjective && chosen === item.correct_answer;

          return (
            <li
              key={idx}
              className="rounded-2xl border border-border bg-paper/55 p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="text-xs font-mono font-medium text-ink-muted">
                  Question {idx + 1} of {questions.length}
                </span>
                <Badge variant="neutral">
                  {TYPE_LABEL[item.question_type] || item.question_type}
                </Badge>
              </div>

              <p className="text-sm sm:text-base font-medium text-ink leading-relaxed">
                {item.question}
              </p>

              {isObjective && options.length > 0 ? (
                <div className="space-y-2" role="radiogroup" aria-label={`Options for question ${idx + 1}`}>
                  {options.map((option, optIdx) => {
                    const isSelected = chosen === option;
                    const isOptionCorrect = option === item.correct_answer;

                    let stateClass =
                      'bg-surface border-border text-ink hover:bg-sunken/70';
                    if (isRevealed) {
                      if (isOptionCorrect) {
                        stateClass = 'bg-success/10 border-success text-ink';
                      } else if (isSelected && !isOptionCorrect) {
                        stateClass = 'bg-danger/10 border-danger text-ink';
                      }
                    } else if (isSelected) {
                      stateClass = 'bg-accent-soft border-accent text-ink';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() =>
                          setSelectedOptions((prev) => ({
                            ...prev,
                            [idx]: option,
                          }))
                        }
                        className={[
                          'w-full text-left rounded-xl border px-3.5 py-2.5 text-sm flex items-center justify-between gap-3 transition-[color,background-color,border-color] duration-150 cursor-pointer',
                          stateClass,
                        ].join(' ')}
                      >
                        <span className="flex items-start gap-2.5 min-w-0">
                          <span className="font-mono text-xs text-ink-muted mt-0.5 shrink-0">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span className="break-words">{option}</span>
                        </span>
                        {isRevealed && isOptionCorrect ? (
                          <CheckCircle2
                            size={16}
                            strokeWidth={1.75}
                            className="text-success shrink-0"
                            aria-hidden="true"
                          />
                        ) : isRevealed && isSelected && !isOptionCorrect ? (
                          <XCircle
                            size={16}
                            strokeWidth={1.75}
                            className="text-danger shrink-0"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Textarea
                  aria-label={`Your answer for question ${idx + 1}`}
                  rows={2}
                  placeholder="Write your practice answer here (optional)..."
                  value={shortAnswers[idx] || ''}
                  onChange={(e) =>
                    setShortAnswers((prev) => ({
                      ...prev,
                      [idx]: e.target.value,
                    }))
                  }
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant={isRevealed ? 'ghost' : 'secondary'}
                  size="sm"
                  leftIcon={isRevealed ? EyeOff : Eye}
                  onClick={() => handleToggleReveal(idx)}
                >
                  {isRevealed
                    ? 'Hide Answer'
                    : isObjective && chosen
                    ? 'Check Answer'
                    : 'Reveal Answer'}
                </Button>

                {isRevealed && isObjective && chosen ? (
                  <Badge variant={isCorrect ? 'success' : 'danger'}>
                    {isCorrect ? 'Correct' : 'Incorrect'}
                  </Badge>
                ) : null}
              </div>

              {isRevealed ? (
                <div className="rounded-lg border border-border bg-elevated px-3.5 py-3 space-y-1.5 text-xs">
                  <p className="text-ink">
                    <span className="font-semibold">Correct Answer:</span>{' '}
                    <span>{item.correct_answer}</span>
                  </p>
                  {item.explanation ? (
                    <p className="text-ink-secondary leading-relaxed">
                      <span className="font-semibold text-ink">Explanation:</span>{' '}
                      <span>{item.explanation}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
