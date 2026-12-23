/**
 * Converts backend/network errors into short, friendly, non-technical employee messages.
 * Never exposes API keys, model names, stack traces, status codes, or internal diagnostics.
 */
export function friendlyCheckError(raw: unknown): {
  message: string;
  action?: 'add_policy' | 'retry';
} {
  const text = (raw instanceof Error ? raw.message : String(raw || '')).toLowerCase();

  if (/no indexed polic|upload at least one/.test(text)) {
    return {
      message: 'Add a company policy first so we can check your proposal.',
      action: 'add_policy',
    };
  }

  if (/short|at least \d+ char|too brief|describe your proposal/.test(text)) {
    return {
      message: 'Please share a bit more detail about what you are planning.',
    };
  }

  if (/too long|exceeds|max(imum)? length/.test(text)) {
    return {
      message: 'Your note is a little too long. Please shorten it and try again.',
    };
  }

  if (/invalid proposal|not a proposal|looks like a greeting|only punctuation/.test(text)) {
    return {
      message: 'Describe a specific action you are planning so we can check it.',
    };
  }

  return {
    message: "We couldn't check your proposal right now. Please try again.",
    action: 'retry',
  };
}

export function friendlyUploadError(raw: unknown): string {
  const text = (raw instanceof Error ? raw.message : String(raw || '')).toLowerCase();

  if (/duplicate|already indexed/.test(text)) {
    return 'This policy is already in your library.';
  }

  if (/encrypt|password/.test(text)) {
    return 'This PDF is password-protected. Please upload an unlocked copy.';
  }

  if (/exceeds|maximum allowed size|too large/.test(text)) {
    return 'This file is too large. Please choose a smaller PDF.';
  }

  if (/ocr|scanned|image-only|no extractable text/.test(text)) {
    return "We couldn't read any text from this PDF. Please choose a text-based file.";
  }

  return "We couldn't read this PDF. Please choose another file.";
}

export function sanitizeEmployeeFacingText(text: string): string {
  if (!text) return '';
  return text.replace(/\s*\([^)]*(?:chunk|embedding|rerank|gemini|token|vector|model)[^)]*\)/gi, '').trim();
}
