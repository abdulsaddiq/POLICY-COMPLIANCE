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

  if (/web page or error text|not a real pdf/.test(text)) {
    return 'This file saved as a web page or error instead of a real PDF. Try downloading a fresh copy and uploading it again.';
  }

  if (/missing %pdf-|invalid file type/.test(text)) {
    return "This file isn't a valid PDF document. Please choose a real .pdf file.";
  }

  if (/truncated|corrupted|missing %%eof|integrity check/.test(text)) {
    return 'This PDF looks incomplete or damaged. Try exporting or downloading it again.';
  }

  if (/empty \(0 bytes\)/.test(text)) {
    return 'This file is empty. Please choose a PDF with content.';
  }

  if (/encrypt|password/.test(text)) {
    return 'This PDF is password-protected. Please upload an unlocked copy.';
  }

  if (/exceeds|maximum allowed size|too large|file too large|limit_file_size/.test(text)) {
    return 'This file is too large (max 15 MB). Please choose a smaller PDF.';
  }

  if (/up to 12 pdf|limit_file_count/.test(text)) {
    return 'Please upload up to 12 PDF files at a time.';
  }

  if (/ocr|scanned|image-only|no extractable text|zero indexable text/.test(text)) {
    return "This PDF looks like scanned images without selectable text. Please upload a text-based PDF.";
  }

  if (/security check|csrf|403/.test(text)) {
    return 'Please refresh this page once and try uploading your PDF again.';
  }

  if (/embedding|gemini|timed out|timeout|rate limit|429|503|temporarily|busy|api key/.test(text)) {
    return 'Our reading service is temporarily busy. Please try uploading again in a moment.';
  }

  if (/failed to fetch|networkerror|network request|load failed|connection/.test(text)) {
    return 'Connection was interrupted while uploading. Please check your internet and try again.';
  }

  if (/sign in|401/.test(text)) {
    return 'Your session expired. Please sign in again to upload policies.';
  }

  return "We couldn't read this PDF. Please try another file.";
}

export function sanitizeEmployeeFacingText(text: string): string {
  if (!text) return '';
  return text.replace(/\s*\([^)]*(?:chunk|embedding|rerank|gemini|token|vector|model)[^)]*\)/gi, '').trim();
}
