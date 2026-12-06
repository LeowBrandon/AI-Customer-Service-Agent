import { INTENTS } from './seed-data.js';

const INTENT_LABELS = Object.fromEntries(INTENTS.map((i) => [i.id, i.label]));
const INTENT_COLORS = Object.fromEntries(INTENTS.map((i) => [i.id, i.color]));

const REASON_LABELS = {
  human_requested: 'Asked for a human',
  angry_customer: 'Angry sentiment',
  complaint: 'Complaint',
  low_confidence: 'Low confidence',
  no_kb_match: 'No KB match',
  payment_dispute: 'Payment dispute',
  manual_approval: 'Needs approval',
  repeat_unresolved: 'Repeated attempts',
  policy_exception: 'Policy exception',
  low_csat: 'Low CSAT score',
};

export const intentLabel = (id) => INTENT_LABELS[id] || (id ? id.replace(/_/g, ' ') : 'Unclassified');
export const intentColor = (id) => INTENT_COLORS[id] || '#94a3b8';

const dayKey = (value) => {
  const d = value ? new Date(value) : new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const round = (value, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/**
 * Builds every number the dashboard renders. Computed in JS from the raw rows so
 * the SQLite and JSON drivers share one implementation.
 */
export function buildAnalytics(repo, { days = 14 } = {}) {
  const conversations = repo.allConversations();
  const messages = repo.allMessages();
  const escalations = repo.allEscalations();

  const now = Date.now();
  const escalatedIds = new Set(escalations.map((e) => e.conversation_id));

  const resolved = conversations.filter((c) => c.status === 'resolved' || c.status === 'closed');
  const active = conversations.filter((c) => c.status === 'active');
  const escalatedConvs = conversations.filter((c) => c.status === 'escalated' || escalatedIds.has(c.id));
  const satisfaction = conversations.map((c) => c.satisfaction).filter((v) => typeof v === 'number');

  const assistantMessages = messages.filter((m) => m.role === 'assistant');
  const latencies = assistantMessages.map((m) => m.latency_ms).filter((v) => typeof v === 'number' && v > 0);

  const openEscalations = escalations.filter((e) => e.status === 'queued' || e.status === 'in_progress');

  /* ------------------------------ KPI cards ------------------------------ */

  const kpis = {
    totalConversations: conversations.length,
    conversationsDelta: (() => {
      const thisWeek = conversations.filter((c) => now - new Date(c.created_at).getTime() < 7 * 864e5).length;
      const lastWeek = conversations.filter((c) => {
        const age = now - new Date(c.created_at).getTime();
        return age >= 7 * 864e5 && age < 14 * 864e5;
      }).length;
      if (!lastWeek) return null;
      return round(((thisWeek - lastWeek) / lastWeek) * 100, 0);
    })(),
    resolutionRate: conversations.length ? round((resolved.length / conversations.length) * 100, 0) : 0,
    containmentRate: conversations.length
      ? round(((conversations.length - escalatedConvs.length) / conversations.length) * 100, 0)
      : 0,
    escalationRate: conversations.length
      ? round((escalatedConvs.length / conversations.length) * 100, 0)
      : 0,
    avgSatisfaction: satisfaction.length ? round(mean(satisfaction), 2) : null,
    satisfactionResponses: satisfaction.length,
    avgLatencyMs: latencies.length ? Math.round(mean(latencies)) : null,
    avgMessages: conversations.length
      ? round(mean(conversations.map((c) => c.message_count || 0)), 1)
      : 0,
    openEscalations: openEscalations.length,
    activeConversations: active.length,
    resolvedConversations: resolved.length,
    escalatedConversations: escalatedConvs.length,
    totalMessages: messages.length,
  };

  /* ----------------------------- daily series ---------------------------- */

  const buckets = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now - i * 864e5);
    const key = dayKey(d);
    buckets.set(key, { date: key, conversations: 0, escalations: 0, resolved: 0, satisfaction: [] });
  }

  for (const conv of conversations) {
    const bucket = buckets.get(dayKey(conv.created_at));
    if (bucket) {
      bucket.conversations += 1;
      if (conv.status === 'resolved' || conv.status === 'closed') bucket.resolved += 1;
      if (typeof conv.satisfaction === 'number') bucket.satisfaction.push(conv.satisfaction);
    }
  }
  for (const esc of escalations) {
    const bucket = buckets.get(dayKey(esc.created_at));
    if (bucket) bucket.escalations += 1;
  }

  const series = [...buckets.values()].map((b) => ({
    date: b.date,
    conversations: b.conversations,
    escalations: b.escalations,
    resolved: b.resolved,
    csat: b.satisfaction.length ? round(mean(b.satisfaction), 2) : null,
  }));

  /* --------------------------- distributions ----------------------------- */

  const intentCounts = new Map();
  for (const conv of conversations) {
    const key = conv.primary_intent || 'unclassified';
    intentCounts.set(key, (intentCounts.get(key) || 0) + 1);
  }
  const intents = [...intentCounts.entries()]
    .map(([id, count]) => ({ id, label: intentLabel(id), color: intentColor(id), count }))
    .sort((a, b) => b.count - a.count);

  const csatDistribution = [1, 2, 3, 4, 5].map((rating) => ({
    rating,
    count: conversations.filter((c) => c.satisfaction === rating).length,
  }));

  const sentimentCounts = { positive: 0, neutral: 0, negative: 0, angry: 0 };
  for (const conv of conversations) {
    if (conv.sentiment && sentimentCounts[conv.sentiment] !== undefined) sentimentCounts[conv.sentiment] += 1;
  }

  const reasonCounts = new Map();
  for (const esc of escalations) {
    const key = esc.trigger_code || 'other';
    reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
  }
  const escalationReasons = [...reasonCounts.entries()]
    .map(([code, count]) => ({ code, label: REASON_LABELS[code] || code.replace(/_/g, ' '), count }))
    .sort((a, b) => b.count - a.count);

  const channelCounts = new Map();
  for (const conv of conversations) {
    const key = conv.channel || 'web';
    channelCounts.set(key, (channelCounts.get(key) || 0) + 1);
  }

  return {
    generatedAt: new Date().toISOString(),
    rangeDays: days,
    kpis,
    series,
    intents,
    csatDistribution,
    sentiment: sentimentCounts,
    escalationReasons,
    channels: [...channelCounts.entries()].map(([id, count]) => ({ id, count })),
    kbSize: repo.listFaqs().length,
    storage: repo.driverName,
  };
}

/** List rows for the conversations table, newest first, with filters + paging. */
export function queryConversations(repo, { status, intent, q, page = 1, pageSize = 12 } = {}) {
  const escalations = repo.allEscalations();
  const escalationByConv = new Map(escalations.map((e) => [e.conversation_id, e]));

  let rows = repo.allConversations().slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  if (status && status !== 'all') {
    if (status === 'escalated') rows = rows.filter((c) => c.status === 'escalated' || escalationByConv.has(c.id));
    else if (status === 'resolved') rows = rows.filter((c) => c.status === 'resolved' || c.status === 'closed');
    else rows = rows.filter((c) => c.status === status);
  }
  if (intent && intent !== 'all') rows = rows.filter((c) => c.primary_intent === intent);
  if (q) {
    const needle = String(q).toLowerCase();
    rows = rows.filter(
      (c) =>
        String(c.customer_name || '').toLowerCase().includes(needle) ||
        String(c.customer_email || '').toLowerCase().includes(needle) ||
        String(c.id).toLowerCase().includes(needle) ||
        String(c.primary_intent || '').toLowerCase().includes(needle),
    );
  }

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const slice = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return {
    total,
    page: safePage,
    pageSize,
    totalPages,
    rows: slice.map((c) => {
      const esc = escalationByConv.get(c.id) || null;
      return {
        id: c.id,
        customerName: c.customer_name || 'Anonymous visitor',
        customerEmail: c.customer_email || null,
        status: c.status,
        intent: c.primary_intent,
        intentLabel: intentLabel(c.primary_intent),
        sentiment: c.sentiment,
        priority: c.priority,
        satisfaction: c.satisfaction,
        messageCount: c.message_count,
        channel: c.channel,
        createdAt: c.created_at,
        escalation: esc ? { id: esc.id, status: esc.status, priority: esc.priority } : null,
      };
    }),
  };
}

/** Full transcript + escalation for the detail drawer. */
export function conversationDetail(repo, id) {
  const conversation = repo.getConversation(id);
  if (!conversation) return null;
  const messages = repo.listMessages(id).map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    intent: m.intent,
    intentLabel: m.intent ? intentLabel(m.intent) : null,
    confidence: m.confidence,
    sources: (() => {
      try {
        return m.sources ? JSON.parse(m.sources) : [];
      } catch {
        return [];
      }
    })(),
    latencyMs: m.latency_ms,
    tokens: m.tokens,
    createdAt: m.created_at,
  }));

  const escalation = repo.getEscalationByConversation(id);

  return {
    id: conversation.id,
    customerName: conversation.customer_name || 'Anonymous visitor',
    customerEmail: conversation.customer_email || null,
    status: conversation.status,
    intent: conversation.primary_intent,
    intentLabel: intentLabel(conversation.primary_intent),
    sentiment: conversation.sentiment,
    priority: conversation.priority,
    satisfaction: conversation.satisfaction,
    feedback: conversation.feedback,
    channel: conversation.channel,
    messageCount: conversation.message_count,
    createdAt: conversation.created_at,
    escalatedAt: conversation.escalated_at,
    resolvedAt: conversation.resolved_at,
    messages,
    escalation: escalation
      ? {
          id: escalation.id,
          reason: escalation.reason,
          triggerCode: escalation.trigger_code,
          priority: escalation.priority,
          status: escalation.status,
          assignedTo: escalation.assigned_to,
          notes: escalation.notes,
          createdAt: escalation.created_at,
          resolvedAt: escalation.resolved_at,
        }
      : null,
  };
}
