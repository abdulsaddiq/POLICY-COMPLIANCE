export interface InputValidationResult {
  valid: boolean;
  error?: string;
  normalizedProposal: string;
}

const MIN_CHARS = 15;
const MAX_CHARS = 4000;

export function validateProposalInput(rawInput: unknown): InputValidationResult {
  if (typeof rawInput !== 'string') {
    return { valid: false, error: 'Proposal must be submitted as text.', normalizedProposal: '' };
  }

  // Remove unsafe control chars while preserving newlines and printable Unicode
  const cleaned = rawInput
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim();

  if (cleaned.length === 0) {
    return { valid: false, error: 'Please enter a proposal or employee action to check against company policy.', normalizedProposal: '' };
  }
  if (cleaned.length < MIN_CHARS) {
    return {
      valid: false,
      error: `Proposal is too short (${cleaned.length} characters). Provide at least ${MIN_CHARS} characters describing the action, amount, destination, or context.`,
      normalizedProposal: cleaned,
    };
  }
  if (cleaned.length > MAX_CHARS) {
    return {
      valid: false,
      error: `Proposal exceeds the ${MAX_CHARS}-character limit (${cleaned.length} characters). Shorten or split it into separate checks.`,
      normalizedProposal: cleaned,
    };
  }

  // Check for non-proposal gibberish / repeated characters / pure symbols
  const alphaWords = cleaned.match(/[A-Za-z]{2,}/g) ?? [];
  if (alphaWords.length < 3) {
    return {
      valid: false,
      error: 'Input does not look like a valid workplace proposal. Include at least three words describing the planned action.',
      normalizedProposal: cleaned,
    };
  }

  // Pure small-talk greetings check
  if (/^(?:(?:hi|hello|hey|thanks|thank you|ok|okay|there|test|testing|help|please|good morning|good afternoon|what can you do)[,!.? ]*)+$/i.test(cleaned)) {
    return {
      valid: false,
      error: 'This tool evaluates specific employee proposals against indexed company policies rather than general chat.',
      normalizedProposal: cleaned,
    };
  }

  return { valid: true, normalizedProposal: cleaned };
}

/**
 * Splits multi-action proposals into distinct retrieval sub-queries while preserving
 * shared conditions (currencies, dates, trip context, role/department modifiers).
 */
export function decomposeProposalIntoQueries(proposal: string): string[] {
  const cleaned = proposal.replace(/\s+/g, ' ').trim();

  // Extract shared context cues (amounts, currencies, dates, durations, locations)
  const sharedCues = (
    cleaned.match(/\b(international|domestic|client|customer|confidential|production|europe|asia|remote|conference|urgent|emergency|personal)\b/gi) ?? []
  )
    .map((s) => s.toLowerCase())
    .filter((v, i, arr) => arr.indexOf(v) === i);

  // Split on explicit conjunctions separating distinct actions
  const rawParts = cleaned
    .split(/(?:;\s*|\.\s+(?=(?:I |We |They |Also |Additionally |Furthermore |Next |Then |And |He |She |The employee ))|\b(?:and also|as well as|plus|in addition to)\b)/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 16);

  if (rawParts.length <= 1) {
    return [cleaned];
  }

  const queries: string[] = [cleaned];
  for (const part of rawParts.slice(0, 4)) {
    const missingCues = sharedCues.filter((cue) => !part.toLowerCase().includes(cue));
    const enriched = missingCues.length > 0 ? `${part} (${missingCues.slice(0, 3).join(', ')})` : part;
    if (!queries.includes(enriched)) {
      queries.push(enriched);
    }
  }

  return queries.slice(0, 5);
}
