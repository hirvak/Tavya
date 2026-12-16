import apiClient from './client';

export const MAX_WORKSPACE_TEXT_LENGTH = 20000;
export const MAX_TRANSLATION_TEXT_LENGTH = 5000;
export const AI_REQUEST_TIMEOUT_MS = 90000;

export const MIN_QUESTION_COUNT = 1;
export const MAX_QUESTION_COUNT = 20;
export const MIN_FLASHCARD_COUNT = 1;
export const MAX_FLASHCARD_COUNT = 20;
export const MAX_ASK_QUESTION_LENGTH = 2000;
export const MIN_ASK_LIMIT = 1;
export const MAX_ASK_LIMIT = 10;

export const WORKSPACE_TOOL_OPTIONS = [
  {
    value: 'notes',
    label: 'AI Notes',
    description: 'Structured detailed, meeting, or study notes.',
  },
  {
    value: 'summary',
    label: 'AI Summary',
    description: 'Concise summary, key points, and action items.',
  },
  {
    value: 'rewrite',
    label: 'AI Rewriting',
    description: 'Refine tone for clarity, warmth, or brevity.',
  },
  {
    value: 'translation',
    label: 'Translation',
    description: 'Translate across English, Hindi, and Gujarati.',
  },
  {
    value: 'questions',
    label: 'Question Generator',
    description: 'Practice MCQs, short answers, and true/false.',
  },
  {
    value: 'flashcards',
    label: 'Flashcards',
    description: 'Interactive front/back study cards with explanations.',
  },
];

export const WORKSPACE_LANGUAGES = [
  { value: 'en', label: 'English', nativeLabel: 'EN' },
  { value: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { value: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
];

export const WORKSPACE_NOTE_TYPES = [
  {
    value: 'detailed',
    label: 'Detailed',
    description: 'Headings, explanations, and takeaways.',
  },
  {
    value: 'meeting',
    label: 'Meeting',
    description: 'Decisions, discussion points, and action items.',
  },
  {
    value: 'study',
    label: 'Study',
    description: 'Definitions, concepts, and revision points.',
  },
];

export const REWRITE_TONE_OPTIONS = [
  { value: 'professional', label: 'Professional' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'formal', label: 'Formal' },
  { value: 'concise', label: 'Concise' },
];

export const QUESTION_TYPE_OPTIONS = [
  { value: 'mixed', label: 'Mixed' },
  { value: 'mcq', label: 'MCQ' },
  { value: 'short_answer', label: 'Short Answer' },
  { value: 'true_false', label: 'True / False' },
];

export const QUESTION_DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

export function isAiRequestCanceled(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError';
}

export function extractAiApiError(err, fallback = 'AI request failed. Please try again.') {
  if (!err?.response) {
    if (err?.code === 'ECONNABORTED') {
      return 'The AI request timed out. Please try again.';
    }
    return "Can't reach the server, try again.";
  }

  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg;
  }

  switch (err.response.status) {
    case 404:
      return 'Requested resource was not found.';
    case 409:
      return 'This action cannot be performed in the current state.';
    case 422:
      return 'Please check your input and selected options.';
    case 502:
      return 'The AI service returned an invalid response. Please try again.';
    case 503:
      return 'The AI service is temporarily unavailable.';
    case 504:
      return 'The AI service request timed out. Please try again.';
    default:
      return fallback;
  }
}

/**
 * Validates whether an AI Workspace response contains usable output for its tool.
 */
export function hasUsableWorkspaceResult(response) {
  if (!response || typeof response !== 'object') return false;
  const { tool, result } = response;
  if (!result || typeof result !== 'object') return false;

  switch (tool) {
    case 'notes':
      return typeof result.content === 'string' && result.content.trim().length > 0;
    case 'summary':
      return typeof result.summary === 'string' && result.summary.trim().length > 0;
    case 'rewrite':
      return (
        typeof result.rewritten_text === 'string' &&
        result.rewritten_text.trim().length > 0
      );
    case 'translation':
      return (
        typeof result.translated_text === 'string' &&
        result.translated_text.trim().length > 0
      );
    case 'questions':
      return Array.isArray(result.questions) && result.questions.length > 0;
    case 'flashcards':
      return Array.isArray(result.flashcards) && result.flashcards.length > 0;
    default:
      return false;
  }
}

/**
 * Calls `POST /ai-workspace/generate` using the strict backend `AIWorkspaceRequest` contract (`extra="forbid"`).
 */
export async function generateWorkspaceContent(
  {
    tool,
    text,
    language = 'en',
    noteType = 'detailed',
    title = '',
    sourceLanguage = null,
    targetLanguage = null,
    tone = 'professional',
    questionType = 'mixed',
    difficulty = 'medium',
    questionCount = 5,
    flashcardCount = 10,
  },
  { signal } = {}
) {
  const cleanedText = typeof text === 'string' ? text.trim() : '';

  const payload = {
    tool,
    text: cleanedText,
  };

  if (tool === 'notes') {
    payload.language = language;
    payload.note_type = noteType;
    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (trimmedTitle) {
      payload.title = trimmedTitle;
    }
  } else if (tool === 'summary') {
    payload.language = language;
  } else if (tool === 'rewrite') {
    payload.language = language;
    payload.tone = tone;
  } else if (tool === 'translation') {
    payload.target_language = targetLanguage;
    if (sourceLanguage) {
      payload.source_language = sourceLanguage;
    }
  } else if (tool === 'questions') {
    payload.language = language;
    payload.question_type = questionType;
    payload.difficulty = difficulty;
    payload.question_count = Number(questionCount);
  } else if (tool === 'flashcards') {
    payload.language = language;
    payload.flashcard_count = Number(flashcardCount);
  }

  const response = await apiClient.post('/ai-workspace/generate', payload, {
    signal,
    timeout: AI_REQUEST_TIMEOUT_MS,
  });

  return response.data;
}

/**
 * Sends a single-turn RAG query to `POST /ask` grounded in the user's saved notes and recordings.
 */
export async function askRecordings(
  { question, limit = 5 },
  { signal } = {}
) {
  const cleanedQuestion = typeof question === 'string' ? question.trim() : '';
  const safeLimit = Math.min(
    MAX_ASK_LIMIT,
    Math.max(MIN_ASK_LIMIT, Number(limit) || 5)
  );

  const response = await apiClient.post(
    '/ask',
    {
      question: cleanedQuestion.slice(0, MAX_ASK_QUESTION_LENGTH),
      limit: safeLimit,
    },
    {
      signal,
      timeout: AI_REQUEST_TIMEOUT_MS,
    }
  );

  return response.data;
}
