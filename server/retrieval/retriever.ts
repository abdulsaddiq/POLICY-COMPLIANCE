import type { AppSettings } from '../config/settings';
import type { PolicyDatabase } from '../database/db';
import type { EvidenceSnapshotItem, PolicyChunk, RetrievedCandidate, UserScope } from '../types';
import { cosineSimilarity, type GeminiEmbedder } from '../ingestion/embedder';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'could',
  'do', 'does', 'for', 'from', 'had', 'has', 'have', 'he', 'her', 'his', 'i', 'if',
  'in', 'into', 'is', 'it', 'its', 'may', 'me', 'my', 'of', 'on', 'or', 'our', 'she',
  'should', 'so', 'some', 'such', 'that', 'the', 'their', 'them', 'then', 'there',
  'these', 'they', 'this', 'to', 'too', 'us', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'who', 'will', 'with', 'would', 'you', 'your', 'about', 'want',
  'like', 'need', 'plan', 'planning', 'going', 'proposal',
]);

const PROHIBITION_TERMS = ['prohibit', 'forbidden', 'never', 'must not', 'strictly', 'not permitted', 'ban', 'banned', 'disallowed', 'zero-tolerance', 'cannot'];
const APPROVAL_TERMS = ['approval', 'pre-approval', 'approve', 'approver', 'exception', 'waiver', 'escalate', 'written consent', 'authorization', 'threshold', 'exceed'];
const DEFINITION_TERMS = ['definition', 'definitions', 'means', 'scope', 'effective date', 'superseded', 'replaces', 'applies to'];

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$€£%.,/-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.,/-]+|[.,/-]+$/g, ''))
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function extractNumericTokens(text: string): string[] {
  const matches = text.match(/(?:[$€£]\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:usd|eur|gbp|%|days?|nights?|hours?|months?|years?|weeks?|km|miles?|gb|mb))/gi);
  return (matches ?? []).map((m) => m.toLowerCase().replace(/\s+/g, ''));
}

function extractBigrams(tokens: string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    set.add(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return set;
}

export function computeBm25Scores(query: string, docs: PolicyChunk[]): number[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0 || docs.length === 0) return docs.map(() => 0);

  const docTokenLists = docs.map((d) => tokenize(`${d.documentTitle} ${d.sectionClause} ${d.heading} ${d.text}`));
  const avgDocLen = docTokenLists.reduce((acc, list) => acc + list.length, 0) / Math.max(1, docs.length);
  const k1 = 1.5;
  const b = 0.75;

  const df = new Map<string, number>();
  for (const qt of new Set(qTokens)) {
    let count = 0;
    for (const tokens of docTokenLists) {
      if (tokens.includes(qt)) count++;
    }
    df.set(qt, count);
  }

  return docTokenLists.map((tokens) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

    let score = 0;
    for (const qt of qTokens) {
      const freq = tf.get(qt) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
      const num = freq * (k1 + 1);
      const denom = freq + k1 * (1 - b + b * (tokens.length / Math.max(1, avgDocLen)));
      score += idf * (num / denom);
    }
    return score;
  });
}

/**
 * Deterministic cross-encoder-style pairwise reranker scoring each (query, policy clause) pair.
 * Note: Raw reranker scores are NOT calibrated probabilities.
 */
export function rerankCandidatePair(
  query: string,
  fullProposal: string,
  chunk: PolicyChunk,
  denseScore: number,
  bm25Score: number,
  maxBm25: number
): { score: number; breakdown: RetrievedCandidate['featureBreakdown'] } {
  const qTokens = tokenize(query);
  const pTokens = tokenize(fullProposal);
  const chunkText = `${chunk.documentTitle} ${chunk.sectionClause} ${chunk.heading} ${chunk.text}`;
  const cTokens = tokenize(chunkText);
  const cTokenSet = new Set(cTokens);
  const cLower = chunkText.toLowerCase();
  const qLower = query.toLowerCase();
  const pLower = fullProposal.toLowerCase();

  // Normalized BM25 contribution
  const normBm25 = maxBm25 > 0 ? Math.min(1, bm25Score / maxBm25) : 0;

  // Query coverage + bigram proximity
  const overlapCount = new Set(qTokens.filter((t) => cTokenSet.has(t))).size;
  const qBigrams = extractBigrams(qTokens);
  const cBigrams = extractBigrams(cTokens);
  let bigramHits = 0;
  for (const bg of qBigrams) {
    if (cBigrams.has(bg)) bigramHits++;
  }
  const phraseMatch = qBigrams.size > 0 ? Math.min(1, (bigramHits / Math.min(4, qBigrams.size)) * 0.7 + (overlapCount / Math.max(1, Math.min(8, qTokens.length))) * 0.3) : 0;

  // Numeric/currency/unit boundary alignment
  const qNums = extractNumericTokens(`${query} ${fullProposal}`);
  let numericMatch = 0;
  if (qNums.length > 0) {
    let matchedCategories = 0;
    for (const num of qNums) {
      if (num.includes('$') && /\$|\busd\b/.test(cLower)) matchedCategories += 0.5;
      if (num.includes('€') && /€|\beur\b/.test(cLower)) matchedCategories += 0.5;
      if (/(day|night|hour|week|month|year)/.test(num) && /(day|night|hour|week|month|year)/.test(cLower)) matchedCategories += 0.5;
      if (/(%|percent)/.test(num) && /(%|percent)/.test(cLower)) matchedCategories += 0.5;
      const digits = num.replace(/[^0-9]/g, '');
      if (digits && cLower.includes(digits)) matchedCategories += 0.6;
    }
    numericMatch = Math.min(1, matchedCategories / Math.max(1, qNums.length));
  }

  // Domain & clause structural relevance bonus
  let clauseBonus = 0;
  if (APPROVAL_TERMS.some((term) => cLower.includes(term)) && /exceed|over|above|more than|approve|waiver|exception|upgrade|business class|vendor|purchase|hotel|flight|meal|remote|international/i.test(pLower)) {
    clauseBonus += 0.14;
  }
  if (chunk.sectionClause !== 'General') {
    clauseBonus += 0.04;
  }
  if (/(exception|override|supersede|conflict|notwithstanding)/i.test(cLower)) {
    clauseBonus += 0.08;
  }

  // Negation / prohibition signal match
  let negationBonus = 0;
  const hasProhibition = PROHIBITION_TERMS.some((term) => cLower.includes(term));
  if (hasProhibition && /\b(no|not|without|never|public|personal|usb|chatgpt|unapproved|crypto|alcohol|gift|gambling|first class|bypass|skip|disable|confidential|customer data|pii|ssn|source code|competitor|bribe)\b/i.test(qLower + ' ' + pLower)) {
    negationBonus += 0.18;
  }

  // Weighted raw reranker score (NOT a probability)
  const rawScore =
    denseScore * 0.38 +
    normBm25 * 0.24 +
    phraseMatch * 0.16 +
    numericMatch * 0.08 +
    clauseBonus * 0.08 +
    negationBonus * 0.06;

  // Ensure scores remain clean numbers preserving true ordering
  const score = Number(Math.max(0, rawScore + clauseBonus * 0.25 + negationBonus * 0.25).toFixed(4));

  return {
    score,
    breakdown: {
      cosine: Number(denseScore.toFixed(4)),
      bm25: Number(normBm25.toFixed(4)),
      numericMatch: Number(numericMatch.toFixed(4)),
      phraseMatch: Number(phraseMatch.toFixed(4)),
      clauseBonus: Number(clauseBonus.toFixed(4)),
      negationBonus: Number(negationBonus.toFixed(4)),
    },
  };
}

export interface RetrievalResult {
  candidates: RetrievedCandidate[];
  selectedEvidence: EvidenceSnapshotItem[];
  embeddingDimensions: number;
  embeddingMs: number;
  retrievalMs: number;
  rerankingMs: number;
}

export class PolicyRetriever {
  constructor(
    private settings: AppSettings,
    private db: PolicyDatabase,
    private embedder: GeminiEmbedder
  ) {}

  async retrieveAndRerank(proposal: string, subQueries: string[], scope?: UserScope): Promise<RetrievalResult> {
    const chunks = this.db.getAllChunks(true, scope);
    if (chunks.length === 0) {
      throw new Error('No policy documents are indexed. Upload and index at least one policy PDF before checking compliance.');
    }

    const embedStart = Date.now();
    const queries = subQueries.length > 0 ? subQueries : [proposal];
    const queryEmbeddings = await this.embedder.embedTexts(queries);
    const embeddingMs = Date.now() - embedStart;
    const embeddingDimensions = queryEmbeddings[0]?.length ?? 0;

    const retrievalStart = Date.now();
    const chunkMap = new Map<string, PolicyChunk>();
    for (const c of chunks) chunkMap.set(c.id, c);

    // Stage 1: broad semantic candidate retrieval per sub-query (before reranking)
    const candidateByChunk = new Map<
      string,
      { chunk: PolicyChunk; bestDense: number; bestBm25: number; bestSubQuery: string; maxBm25: number }
    >();

    for (let qi = 0; qi < queries.length; qi++) {
      const qText = queries[qi];
      const qVec = queryEmbeddings[qi];
      const bm25Scores = computeBm25Scores(qText, chunks);
      const maxBm25 = Math.max(...bm25Scores, 0.0001);

      const scored = chunks.map((chunk, idx) => ({
        chunk,
        denseScore: chunk.embedding && chunk.embedding.length === qVec.length ? cosineSimilarity(qVec, chunk.embedding) : 0,
        bm25Score: bm25Scores[idx],
      }));

      scored.sort((a, b) => b.denseScore - a.denseScore);
      const topSlice = scored.slice(0, this.settings.ragTopK);

      for (const item of topSlice) {
        const existing = candidateByChunk.get(item.chunk.id);
        if (!existing || item.denseScore > existing.bestDense) {
          candidateByChunk.set(item.chunk.id, {
            chunk: item.chunk,
            bestDense: item.denseScore,
            bestBm25: item.bm25Score,
            bestSubQuery: qText,
            maxBm25,
          });
        }
      }
    }

    const pool = Array.from(candidateByChunk.values());
    pool.sort((a, b) => b.bestDense - a.bestDense);
    const retrievalMs = Date.now() - retrievalStart;

    // Stage 2: rerank proposal–clause pairs with cross-encoder-style scorer
    const rerankStart = Date.now();
    const initialRanked: RetrievedCandidate[] = pool.map((entry, idx) => {
      const reranked = rerankCandidatePair(
        entry.bestSubQuery,
        proposal,
        entry.chunk,
        entry.bestDense,
        entry.bestBm25,
        entry.maxBm25
      );
      return {
        chunkId: entry.chunk.id,
        documentId: entry.chunk.documentId,
        documentName: entry.chunk.documentName,
        documentTitle: entry.chunk.documentTitle,
        pageNumber: entry.chunk.pageNumber,
        sectionClause: entry.chunk.sectionClause,
        heading: entry.chunk.heading,
        text: entry.chunk.text,
        subQuery: entry.bestSubQuery,
        denseScore: Number(entry.bestDense.toFixed(4)),
        bm25Score: Number(entry.bestBm25.toFixed(4)),
        initialRank: idx + 1,
        rerankerScore: reranked.score,
        rerankRank: 0,
        selected: false,
        selectionReason: '',
        featureBreakdown: reranked.breakdown,
      };
    });

    const sortedByRerank = [...initialRanked].sort((a, b) => b.rerankerScore - a.rerankerScore);
    sortedByRerank.forEach((item, idx) => {
      item.rerankRank = idx + 1;
    });

    // Stage 3: select evidence covering each sub-query + linked exceptions/definitions/thresholds
    const selectedIds = new Set<string>();
    const minScore = this.settings.ragMinRelevanceScore;
    const finalK = Math.max(this.settings.ragFinalK, queries.length > 1 ? Math.min(8, queries.length * 2 + 2) : this.settings.ragFinalK);

    // Ensure at least top relevant chunk per sub-query when above threshold
    for (const qText of queries) {
      const match = sortedByRerank.find((c) => c.subQuery === qText && c.rerankerScore >= minScore && !selectedIds.has(c.chunkId));
      if (match && selectedIds.size < finalK) {
        selectedIds.add(match.chunkId);
        match.selected = true;
        match.selectionReason = queries.length > 1 ? `Top evidence for sub-action: "${qText.slice(0, 56)}"` : 'Highest reranked policy clause';
      }
    }

    // Fill remaining slots with top reranked clauses above threshold
    for (const cand of sortedByRerank) {
      if (selectedIds.size >= finalK) break;
      if (selectedIds.has(cand.chunkId)) continue;
      if (cand.rerankerScore >= minScore) {
        selectedIds.add(cand.chunkId);
        cand.selected = true;
        cand.selectionReason =
          /(exception|waiver|supersede|override)/i.test(cand.text)
            ? 'Exception / override clause'
            : /(approv|threshold|limit|exceed)/i.test(cand.text)
              ? 'Threshold / approval clause'
              : 'High reranker relevance';
      }
    }

    // Pull in a linked definition/exception/effective-date chunk from the top selected documents if available
    const topDocIds = new Set(sortedByRerank.filter((c) => c.selected).map((c) => c.documentId));
    if (selectedIds.size > 0 && selectedIds.size < finalK + 2) {
      const linkedChunk = chunks.find(
        (c) =>
          topDocIds.has(c.documentId) &&
          !selectedIds.has(c.id) &&
          DEFINITION_TERMS.some((term) => c.text.toLowerCase().includes(term)) &&
          /(exception|supersede|effective|applies to|approval)/i.test(c.text)
      );
      if (linkedChunk) {
        const existingCand = sortedByRerank.find((c) => c.chunkId === linkedChunk.id);
        if (existingCand) {
          existingCand.selected = true;
          existingCand.selectionReason = 'Linked definition / applicability / exception context';
          selectedIds.add(linkedChunk.id);
        } else {
          const added: RetrievedCandidate = {
            chunkId: linkedChunk.id,
            documentId: linkedChunk.documentId,
            documentName: linkedChunk.documentName,
            documentTitle: linkedChunk.documentTitle,
            pageNumber: linkedChunk.pageNumber,
            sectionClause: linkedChunk.sectionClause,
            heading: linkedChunk.heading,
            text: linkedChunk.text,
            subQuery: queries[0],
            denseScore: 0,
            bm25Score: 0,
            initialRank: sortedByRerank.length + 1,
            rerankerScore: minScore,
            rerankRank: sortedByRerank.length + 1,
            selected: true,
            selectionReason: 'Linked definition / applicability / exception context',
            featureBreakdown: {
              cosine: 0,
              bm25: 0,
              numericMatch: 0,
              phraseMatch: 0,
              clauseBonus: 0.1,
              negationBonus: 0,
            },
          };
          sortedByRerank.push(added);
          selectedIds.add(linkedChunk.id);
        }
      }
    }

    const rerankingMs = Date.now() - rerankStart;

    const selectedEvidence: EvidenceSnapshotItem[] = sortedByRerank
      .filter((c) => c.selected)
      .map((c) => ({
        chunk_id: c.chunkId,
        document: c.documentName,
        document_id: c.documentId,
        page: c.pageNumber,
        clause: c.sectionClause,
        heading: c.heading,
        text: c.text,
        reranker_score: c.rerankerScore,
        initial_rank: c.initialRank,
        rerank_rank: c.rerankRank,
        selection_reason: c.selectionReason,
      }));

    return {
      candidates: sortedByRerank,
      selectedEvidence,
      embeddingDimensions,
      embeddingMs,
      retrievalMs,
      rerankingMs,
    };
  }
}
