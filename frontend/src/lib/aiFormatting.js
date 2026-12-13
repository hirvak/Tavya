export const AI_LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  gu: 'Gujarati',
};

export function stripMarkdownForSpeech(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^- \[[ xX]\]\s+/gm, '')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getAiLanguageLabel(code) {
  return AI_LANGUAGE_LABELS[code] || String(code || 'English');
}

export function resolveDefaultAiLanguage(transcriptionLanguage) {
  const normalized = String(transcriptionLanguage || '')
    .trim()
    .toLowerCase();
  if (normalized.startsWith('hi')) return 'hi';
  if (normalized.startsWith('gu')) return 'gu';
  return 'en';
}

export async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below for restricted contexts
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function formatAiSummaryAsNoteContent(summaryData) {
  if (!summaryData || typeof summaryData !== 'object') return '';

  const sections = [];
  const summaryText = String(summaryData.summary || '').trim();
  if (summaryText) {
    sections.push(`## Summary\n\n${summaryText}`);
  }

  const keyPoints = Array.isArray(summaryData.key_points)
    ? summaryData.key_points.map((p) => String(p || '').trim()).filter(Boolean)
    : [];
  if (keyPoints.length > 0) {
    sections.push(
      `## Key Points\n\n${keyPoints.map((point) => `- ${point}`).join('\n')}`
    );
  }

  const actionItems = Array.isArray(summaryData.action_items)
    ? summaryData.action_items.map((a) => String(a || '').trim()).filter(Boolean)
    : [];
  if (actionItems.length > 0) {
    sections.push(
      `## Action Items\n\n${actionItems.map((item) => `- [ ] ${item}`).join('\n')}`
    );
  }

  return sections.join('\n\n');
}

export function formatQuestionsAsNoteContent(questionsData) {
  const questions = Array.isArray(questionsData?.questions)
    ? questionsData.questions
    : [];
  if (questions.length === 0) return '';

  return questions
    .map((q, idx) => {
      const lines = [`### ${idx + 1}. ${q.question}`];
      if (Array.isArray(q.options) && q.options.length > 0) {
        q.options.forEach((opt, optIdx) => {
          const letter = String.fromCharCode(65 + optIdx);
          lines.push(`- ${letter}. ${opt}`);
        });
      }
      lines.push(`**Answer:** ${q.correct_answer}`);
      if (q.explanation) {
        lines.push(`**Explanation:** ${q.explanation}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

export function formatFlashcardsAsNoteContent(flashcardsData) {
  const cards = Array.isArray(flashcardsData?.flashcards)
    ? flashcardsData.flashcards
    : [];
  if (cards.length === 0) return '';

  return cards
    .map((card, idx) => {
      const lines = [
        `### Card ${idx + 1}: ${card.front}`,
        `**Answer:** ${card.back}`,
      ];
      if (card.explanation) {
        lines.push(`**Explanation:** ${card.explanation}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

export function formatWorkspaceResultForCopy(response) {
  if (!response || !response.result) return '';
  const { tool, result } = response;

  switch (tool) {
    case 'notes':
      return `${result.title ? `${result.title}\n\n` : ''}${result.content || ''}`.trim();
    case 'summary':
      return formatAiSummaryAsNoteContent(result);
    case 'rewrite':
      return String(result.rewritten_text || '').trim();
    case 'translation':
      return String(result.translated_text || '').trim();
    case 'questions':
      return formatQuestionsAsNoteContent(result);
    case 'flashcards':
      return formatFlashcardsAsNoteContent(result);
    default:
      return '';
  }
}

export const WORKSPACE_TOOL_TO_NOTE_TYPE = {
  notes: 'ai_notes',
  summary: 'ai_summary',
  rewrite: 'ai_rewrite',
  translation: 'ai_translation',
  questions: 'ai_questions',
  flashcards: 'ai_flashcards',
};

export const NOTE_CONTENT_TYPE_LABELS = {
  normal: 'Note',
  ai_notes: 'AI Notes',
  ai_summary: 'AI Summary',
  ai_rewrite: 'AI Rewrite',
  ai_translation: 'Translation',
  ai_questions: 'Questions',
  ai_flashcards: 'Flashcards',
};

export function getNoteContentTypeLabel(contentType) {
  return NOTE_CONTENT_TYPE_LABELS[contentType] || 'Note';
}

export function isValidStructuredNote(note) {
  if (!note || typeof note !== 'object') return false;
  const { content_type: contentType, structured_content: data } = note;
  if (!contentType || contentType === 'normal' || !data || typeof data !== 'object') {
    return false;
  }

  switch (contentType) {
    case 'ai_notes':
      return typeof data.content === 'string' && data.content.trim().length > 0;
    case 'ai_summary':
      return typeof data.summary === 'string' && data.summary.trim().length > 0;
    case 'ai_rewrite':
      return typeof data.rewritten_text === 'string' && data.rewritten_text.trim().length > 0;
    case 'ai_translation':
      return typeof data.translated_text === 'string' && data.translated_text.trim().length > 0;
    case 'ai_questions':
      return Array.isArray(data.questions) && data.questions.length > 0;
    case 'ai_flashcards':
      return Array.isArray(data.flashcards) && data.flashcards.length > 0;
    default:
      return false;
  }
}

export function formatWorkspaceResultForNote(response) {
  if (!response || !response.result) {
    return {
      defaultTitle: 'AI Workspace Note',
      content: '',
      content_type: 'normal',
      structured_content: null,
    };
  }
  const { tool, result } = response;
  const contentType = WORKSPACE_TOOL_TO_NOTE_TYPE[tool] || 'normal';

  switch (tool) {
    case 'notes':
      return {
        defaultTitle: String(result.title || 'AI Notes').trim().slice(0, 255),
        content: String(result.content || '').trim(),
        content_type: contentType,
        structured_content: result,
      };
    case 'summary':
      return {
        defaultTitle: `AI Summary (${getAiLanguageLabel(result.language || response.language)})`,
        content: formatAiSummaryAsNoteContent(result),
        content_type: contentType,
        structured_content: result,
      };
    case 'rewrite': {
      const tone = result.tone
        ? result.tone.charAt(0).toUpperCase() + result.tone.slice(1)
        : 'Rewritten';
      return {
        defaultTitle: `${tone} Rewrite (${getAiLanguageLabel(result.language || response.language)})`,
        content: String(result.rewritten_text || '').trim(),
        content_type: contentType,
        structured_content: result,
      };
    }
    case 'translation':
      return {
        defaultTitle: `Translation (${getAiLanguageLabel(result.target_language || response.language)})`,
        content: String(result.translated_text || '').trim(),
        content_type: contentType,
        structured_content: result,
      };
    case 'questions':
      return {
        defaultTitle: `Practice Questions (${getAiLanguageLabel(result.language || response.language)})`,
        content: formatQuestionsAsNoteContent(result),
        content_type: contentType,
        structured_content: result,
      };
    case 'flashcards':
      return {
        defaultTitle: `Study Flashcards (${getAiLanguageLabel(result.language || response.language)})`,
        content: formatFlashcardsAsNoteContent(result),
        content_type: contentType,
        structured_content: result,
      };
    default:
      return {
        defaultTitle: 'AI Workspace Note',
        content: '',
        content_type: 'normal',
        structured_content: null,
      };
  }
}
