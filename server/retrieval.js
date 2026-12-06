/**
 * FAQ retrieval: a compact BM25 implementation over the knowledge base.
 *
 * Why lexical and not embeddings: support questions are dominated by exact
 * domain terms (order number, refund, warranty, firmware). BM25 handles those
 * deterministically, costs nothing per turn, and can explain *why* an article
 * matched - which the UI shows in the live agent-trace panel.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'could', 'did', 'do',
  'does', 'for', 'from', 'get', 'got', 'had', 'has', 'have', 'how', 'i', 'if', 'in', 'into', 'is',
  'it', 'its', 'me', 'my', 'of', 'on', 'or', 'our', 'please', 'so', 'that', 'the', 'their', 'them',
  'then', 'there', 'these', 'they', 'this', 'to', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your', 'im', 'ive', 'dont', 'cant',
]);

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map((word) => (word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word));
}

function parseKeywords(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
  }
}

/**
 * Build a searchable index. Documents are weighted: the curated keyword list
 * carries more signal than prose, the question more than the category.
 */
export function buildIndex(faqs) {
  const docs = faqs.map((faq) => {
    const keywords = parseKeywords(faq.keywords);
    const keywordText = keywords.join(' ');
    // The answer body is deliberately NOT indexed: it is long, full of incidental
    // words, and made "order" match an article about password resets.
    const fields = [
      { text: faq.question, weight: 2.6 },
      { text: keywordText, weight: 2.2 },
      { text: faq.category, weight: 1.0 },
    ];

    const tokens = [];
    const keywordSet = new Set(tokenize(keywordText));
    for (const field of fields) {
      const fieldTokens = tokenize(field.text);
      for (let i = 0; i < field.weight * 3; i += 1) tokens.push(...fieldTokens);
    }

    const tf = new Map();
    for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);

    return {
      faq,
      tf,
      length: tokens.length || 1,
      keywordSet,
      keywordPhrases: keywords
        .map((k) => String(k).toLowerCase().trim())
        .filter((k) => k.split(/\s+/).length > 1),
      questionLower: String(faq.question).toLowerCase(),
    };
  });

  const df = new Map();
  for (const doc of docs) {
    for (const token of doc.tf.keys()) df.set(token, (df.get(token) || 0) + 1);
  }

  const avgLength = docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1);
  return { docs, df, avgLength, total: docs.length };
}

const K1 = 1.4;
const B = 0.72;

/**
 * @returns {Array<{id, question, answer, category, score, relevance, matched: string[]}>}
 */
export function searchFaqs(index, query, { limit = 4, minRelevance = 0.18 } = {}) {
  const queryTokens = [...new Set(tokenize(query))];
  if (!queryTokens.length || !index.docs.length) return [];

  const lowerQuery = String(query).toLowerCase();
  const results = [];

  for (const doc of index.docs) {
    let score = 0;
    const matched = [];

    for (const token of queryTokens) {
      const freq = doc.tf.get(token) || 0;
      if (!freq) continue;
      const docFreq = index.df.get(token) || 0;
      const idf = Math.log(1 + (index.total - docFreq + 0.5) / (docFreq + 0.5));
      const norm = freq * (K1 + 1) / (freq + K1 * (1 - B + B * (doc.length / index.avgLength)));
      score += idf * norm;
      matched.push(token);
    }

    if (!score) continue;

    // Curated keyword hits are a strong signal that the article is on-topic.
    for (const token of queryTokens) {
      if (doc.keywordSet.has(token)) score += 1.1;
    }
    // Multi-word keyword phrases ("where is my order") beat bag-of-words noise.
    for (const phrase of doc.keywordPhrases) {
      if (lowerQuery.includes(phrase)) score += 3.2;
    }
    // Exact question phrasing.
    if (lowerQuery.length > 12 && doc.questionLower.includes(lowerQuery.trim())) score += 2.5;
    // Editorial priority acts as a light tie-breaker.
    score += (doc.faq.priority || 0) / 400;

    results.push({
      id: doc.faq.id,
      question: doc.faq.question,
      answer: doc.faq.answer,
      category: doc.faq.category,
      score,
      matched: [...new Set(matched)],
    });
  }

  results.sort((a, b) => b.score - a.score);
  const top = results.slice(0, limit);

  // Relevance is expressed against a fixed reference so the UI can show a
  // stable percentage instead of a score that only means something relatively.
  return top
    .map((row) => ({ ...row, relevance: Math.min(1, row.score / 7) }))
    .filter((row) => row.relevance >= minRelevance);
}

export function getKeywords(faq) {
  return parseKeywords(faq.keywords);
}
