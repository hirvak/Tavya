import { useState } from 'react';
import { Eye, EyeOff, Languages } from 'lucide-react';
import { getAiLanguageLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import AiFlashcardsInteractive from './AiFlashcardsInteractive';
import AiQuestionsInteractive from './AiQuestionsInteractive';
import AiSummaryDisplay from './AiSummaryDisplay';
import FormattedAiText from './FormattedAiText';

const NOTE_TYPE_LABELS = {
  detailed: 'Detailed Notes',
  meeting: 'Meeting Notes',
  study: 'Study Notes',
};

const TONE_LABELS = {
  professional: 'Professional Tone',
  friendly: 'Friendly Tone',
  formal: 'Formal Tone',
  concise: 'Concise Tone',
};

export default function AiStructuredNoteView({ note }) {
  const [showOriginalRewrite, setShowOriginalRewrite] = useState(false);

  if (!isValidStructuredNote(note)) {
    const hasPlainText =
      typeof note?.content === 'string' && note.content.trim().length > 0;
    return hasPlainText ? (
      <div className="text-base leading-[1.7] text-ink whitespace-pre-wrap break-words">
        {note.content}
      </div>
    ) : (
      <p className="text-sm text-ink-muted italic">
        This note has no body text yet.
      </p>
    );
  }

  const { content_type: contentType, structured_content: data } = note;

  if (contentType === 'ai_notes') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {data.note_type ? (
            <Badge variant="neutral">
              {NOTE_TYPE_LABELS[data.note_type] || data.note_type}
            </Badge>
          ) : null}
          {data.language ? (
            <Badge variant="neutral">{getAiLanguageLabel(data.language)}</Badge>
          ) : null}
        </div>
        <FormattedAiText content={data.content} />
      </div>
    );
  }

  if (contentType === 'ai_summary') {
    return (
      <div className="space-y-4">
        {data.language ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{getAiLanguageLabel(data.language)}</Badge>
          </div>
        ) : null}
        <AiSummaryDisplay data={data} />
      </div>
    );
  }

  if (contentType === 'ai_rewrite') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {data.tone ? (
              <Badge variant="neutral">
                {TONE_LABELS[data.tone] || data.tone}
              </Badge>
            ) : null}
            {data.language ? (
              <Badge variant="neutral">
                {getAiLanguageLabel(data.language)}
              </Badge>
            ) : null}
          </div>
          {data.original_text ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={showOriginalRewrite ? EyeOff : Eye}
              onClick={() => setShowOriginalRewrite((prev) => !prev)}
            >
              {showOriginalRewrite ? 'Hide Original' : 'Compare Original'}
            </Button>
          ) : null}
        </div>

        <div
          className={
            showOriginalRewrite
              ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
              : 'space-y-3'
          }
        >
          {showOriginalRewrite ? (
            <div className="rounded-xl border border-border bg-sunken/50 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Original Text
              </p>
              <p className="text-sm leading-[1.7] text-ink-secondary whitespace-pre-wrap break-words">
                {data.original_text}
              </p>
            </div>
          ) : null}

          <div
            className={
              showOriginalRewrite
                ? 'rounded-xl border border-border bg-paper/60 p-4 space-y-2'
                : ''
            }
          >
            {showOriginalRewrite ? (
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                Rewritten Text
              </p>
            ) : null}
            <FormattedAiText content={data.rewritten_text} />
          </div>
        </div>
      </div>
    );
  }

  if (contentType === 'ai_translation') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">
            <Languages size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {data.source_language
                ? `${getAiLanguageLabel(data.source_language)} → ${getAiLanguageLabel(
                    data.target_language
                  )}`
                : `Auto-detected → ${getAiLanguageLabel(data.target_language)}`}
            </span>
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {data.original_text ? (
            <section className="rounded-xl border border-border bg-sunken/40 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <span>Original Text</span>
                <span>
                  {data.source_language
                    ? getAiLanguageLabel(data.source_language)
                    : 'Auto-detected'}
                </span>
              </div>
              <p className="text-sm leading-[1.7] text-ink-secondary whitespace-pre-wrap break-words">
                {data.original_text}
              </p>
            </section>
          ) : null}

          <section className="rounded-2xl border border-sage-border bg-sage-soft/45 p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-sage">
              <span>Translated Text</span>
              <span>{getAiLanguageLabel(data.target_language)}</span>
            </div>
            <p className="text-base leading-[1.75] text-ink whitespace-pre-wrap break-words">
              {data.translated_text}
            </p>
          </section>
        </div>
      </div>
    );
  }

  if (contentType === 'ai_questions') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {data.question_type ? (
            <Badge variant="neutral" className="uppercase">
              {String(data.question_type).replace('_', ' ')}
            </Badge>
          ) : null}
          {data.difficulty ? (
            <Badge variant="neutral" className="capitalize">
              {data.difficulty}
            </Badge>
          ) : null}
          {data.language ? (
            <Badge variant="neutral">{getAiLanguageLabel(data.language)}</Badge>
          ) : null}
        </div>
        <AiQuestionsInteractive data={data} />
      </div>
    );
  }

  if (contentType === 'ai_flashcards') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">
            {data.flashcards.length}{' '}
            {data.flashcards.length === 1 ? 'card' : 'cards'}
          </Badge>
          {data.language ? (
            <Badge variant="neutral">{getAiLanguageLabel(data.language)}</Badge>
          ) : null}
        </div>
        <AiFlashcardsInteractive data={data} />
      </div>
    );
  }

  return (
    <div className="text-base leading-[1.7] text-ink whitespace-pre-wrap break-words">
      {note.content}
    </div>
  );
}
