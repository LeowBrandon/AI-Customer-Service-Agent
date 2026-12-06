import { searchFaqs } from './retrieval.js';
import {
  triage as llmTriage,
  streamReply,
  guessIntent,
  buildReplySystemPrompt,
  LLMError,
} from './llm.js';
import { config } from './config.js';

/* -------------------------------------------------------------------------- */
/* Escalation policy                                                           */
/* -------------------------------------------------------------------------- */

const PRIORITY_RANK = { low: 0, normal: 1, high: 2, urgent: 3 };

const TRIGGER_LABELS = {
  human_requested: 'Customer explicitly asked for a human specialist',
  angry_customer: 'Customer sentiment detected as angry',
  complaint: 'Conversation classified as a complaint',
  low_confidence: 'Intent confidence below the automation threshold',
  no_kb_match: 'No knowledge base article matched the question',
  payment_dispute: 'Payment dispute requires operations review',
  manual_approval: 'Request needs an approval the assistant cannot grant',
  repeat_unresolved: 'Repeated low-confidence turns without resolution',
  policy_exception: 'Customer is disputing a policy decision',
  low_csat: 'Customer left a low satisfaction score',
};

function heuristicTriage(text, matches, history) {
  const intent = guessIntent(text);
  const confident = matches.length > 0 && matches[0].relevance > 0.35;
  const angry = /(angry|furious|unacceptable|ridiculous|joke|terrible|worst|sue|lawyer)/i.test(text);
  return {
    intent,
    confidence: confident ? 0.72 : 0.45,
    sentiment: angry ? 'angry' : /(thanks|thank you|great|perfect)/i.test(text) ? 'positive' : 'neutral',
    urgency: angry ? 'high' : 'medium',
    wantsHuman: /(human|real person|agent|manager|supervisor|speak to someone)/i.test(text),
    summary: '',
    entities: { orderId: (text.match(/NW-\d{4,6}/i) || [null])[0], product: null, amount: null },
    tokens: null,
    engine: 'heuristic',
    history,
  };
}

/**
 * Deterministic escalation policy. The LLM may *suggest* an escalation, but the
 * final decision is made here so it is auditable and testable.
 */
export function decideEscalation({ triageResult, matches, text, previousMessages }) {
  const triggers = [];
  const add = (code, priority = 'high') => {
    if (!triggers.some((t) => t.code === code)) {
      triggers.push({ code, label: TRIGGER_LABELS[code] || code, priority });
    }
  };

  const t = triageResult;
  const lower = String(text || '').toLowerCase();

  if (t.wantsHuman || t.intent === 'human_handoff') add('human_requested', 'high');
  if (t.sentiment === 'angry') add('angry_customer', 'high');
  if (t.intent === 'complaint') add('complaint', 'high');
  if (t.confidence < 0.55) add('low_confidence', 'normal');
  if (!matches.length && t.confidence < 0.7) add('no_kb_match', 'normal');

  if (/(double|twice|two charges|charged twice|duplicate|unauthori[sz]ed)/i.test(lower)) {
    add('payment_dispute', 'urgent');
  }
  if (/(approve|authorise|authorize|exception|waive|override|escalate)/i.test(lower) && t.confidence < 0.75) {
    add('manual_approval', 'high');
  }

  // Two consecutive uncertain turns is a strong signal that the bot is looping.
  const recent = previousMessages.filter((m) => m.role === 'assistant').slice(-2);
  const uncertainStreak = recent.filter((m) => typeof m.confidence === 'number' && m.confidence < 0.65).length;
  if (uncertainStreak >= 2 && t.confidence < 0.75) add('repeat_unresolved', 'normal');

  // A disputed policy decision that the assistant already acknowledged is not
  // something the bot should keep arguing.
  if (t.intent === 'refund_request' && /(not fair|unfair|dispute|policy|joke)/i.test(lower)) {
    add('policy_exception', 'high');
  }

  const escalate = triggers.length > 0;
  const priority = triggers.reduce(
    (acc, trigger) => (PRIORITY_RANK[trigger.priority] > PRIORITY_RANK[acc] ? trigger.priority : acc),
    escalate ? 'normal' : 'low',
  );

  return {
    escalate,
    triggers,
    priority,
    triggerCode: triggers[0]?.code || null,
    reason: triggers.length
      ? triggers.map((t2) => t2.label).join('; ')
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Fallback composer (no API key / upstream failure)                           */
/* -------------------------------------------------------------------------- */

function composeFallback({ matches, triageResult, decision }) {
  if (decision.escalate && !matches.length) {
    return "I do not want to guess at this one - it is not covered by anything I can confirm, and a wrong answer would waste your time. I am passing it to a human specialist with the full conversation attached, so you will not have to repeat yourself.";
  }

  if (matches.length) {
    const top = matches[0];
    const tail = decision.escalate
      ? '\n\nI am also bringing in a specialist, because this needs a decision I cannot make on my own.'
      : '\n\nIf that does not match what you are seeing, tell me the exact error or order number and I will narrow it down.';
    return `${top.answer}${tail}`;
  }

  if (triageResult.intent === 'human_handoff') {
    return 'Of course - I am bringing in a human specialist now. Your conversation and order context go with the handoff, so you will not have to explain it twice.';
  }

  return "I can help with refunds, orders, shipping, payments, warranty and product setup. Tell me a little more about what is going wrong and I will either answer it or bring in a human who can.";
}

/* -------------------------------------------------------------------------- */
/* Suggestions                                                                 */
/* -------------------------------------------------------------------------- */

const SUGGESTIONS = {
  refund_request: ['What is the refund timeline?', 'Send me a return label', 'Talk to a human'],
  order_inquiry: ['Where is my order?', 'Change my delivery address', 'Cancel this order'],
  shipping_delay: ['Open a carrier trace', 'Refund my shipping fee', 'Talk to a human'],
  technical_support: ['How do I factory reset?', 'Update the firmware', 'Check my warranty'],
  billing: ['Why was I charged twice?', 'Update my payment method', 'Talk to a human'],
  account: ['Reset my password', 'Delete my account data', 'Talk to a human'],
  warranty: ['Start a warranty claim', 'What does the warranty cover?', 'Talk to a human'],
  complaint: ['Talk to a human', 'What is your refund policy?', 'Escalate this'],
  promotions: ['Can I stack promo codes?', 'Do you price match?', 'Talk to a human'],
  human_handoff: ['What is the wait time?', 'Send my transcript by email', 'Never mind'],
  general_question: ['Track my order', 'Start a return', 'Talk to a human'],
};

export function suggestionsFor(intent, escalated) {
  const base = SUGGESTIONS[intent] || SUGGESTIONS.general_question;
  if (escalated) return ['What happens next?', 'Send my transcript by email', 'Start a new chat'];
  return base.slice(0, 3);
}

/* -------------------------------------------------------------------------- */
/* Turn orchestration                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Runs one conversational turn and yields SSE-friendly events.
 * The user message is persisted before generation so a crash never loses input.
 */
export async function* runTurn({ repo, conversation, text, faqIndex }) {
  const startedAt = Date.now();
  const userMessage = repo.addMessage({
    conversationId: conversation.id,
    role: 'user',
    content: text,
  });
  yield { type: 'user', message: userMessage };

  const allMessages = repo.listMessages(conversation.id);
  const history = allMessages.filter((m) => m.id !== userMessage.id);

  const matches = searchFaqs(faqIndex, text, { limit: 4 });
  yield {
    type: 'retrieval',
    matches: matches.map((m) => ({
      id: m.id,
      question: m.question,
      category: m.category,
      relevance: Number(m.relevance.toFixed(3)),
      matched: m.matched,
    })),
  };

  let triageResult;
  let engine = 'llm';
  let llmWarning = null;

  try {
    triageResult = await llmTriage({
      history,
      text,
      kbTitles: matches.map((m) => m.question),
    });
  } catch (error) {
    engine = 'fallback';
    llmWarning =
      error instanceof LLMError && error.code === 'llm_not_configured'
        ? 'Running on the offline rule engine - no LLM key configured.'
        : `LLM unavailable (${error.code || 'error'}), used the offline rule engine.`;
    console.warn('[pipeline] triage fallback:', error.message);
    triageResult = heuristicTriage(text, matches, history);
  }

  yield {
    type: 'triage',
    intent: triageResult.intent,
    confidence: triageResult.confidence,
    sentiment: triageResult.sentiment,
    urgency: triageResult.urgency,
    wantsHuman: triageResult.wantsHuman,
    summary: triageResult.summary,
    entities: triageResult.entities,
    engine,
    warning: llmWarning,
  };

  const decision = decideEscalation({
    triageResult,
    matches,
    text,
    previousMessages: history,
  });

  yield {
    type: 'policy',
    escalate: decision.escalate,
    triggers: decision.triggers,
    priority: decision.priority,
  };

  const replyMessages = [
    {
      role: 'system',
      content: buildReplySystemPrompt({
        kb: matches,
        escalating: decision.escalate,
        escalationReason: decision.reason || 'customer needs a decision the assistant cannot make',
        customerName: conversation.customer_name,
      }),
    },
    ...history.slice(-config.limits.historyTurns * 2).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    })),
    { role: 'user', content: text },
  ];

  let answer = '';
  let tokens = null;

  if (engine === 'llm') {
    try {
      for await (const chunk of streamReply({ messages: replyMessages })) {
        if (chunk.type === 'delta') {
          answer += chunk.text;
          yield { type: 'delta', text: chunk.text };
        } else if (chunk.type === 'usage') {
          tokens = chunk.usage?.total_tokens ?? null;
        }
      }
    } catch (error) {
      console.warn('[pipeline] reply stream failed:', error.message);
      if (!answer) {
        engine = 'fallback';
        llmWarning = 'The language model was unreachable for this turn; answered from the knowledge base.';
        answer = composeFallback({ matches, triageResult, decision });
        yield { type: 'delta', text: answer };
      } else {
        engine = 'llm_partial';
      }
    }
  } else {
    answer = composeFallback({ matches, triageResult, decision });
    yield { type: 'delta', text: answer };
  }

  const latencyMs = Date.now() - startedAt;

  const assistantMessage = repo.addMessage({
    conversationId: conversation.id,
    role: 'assistant',
    content: answer.trim(),
    intent: triageResult.intent,
    confidence: triageResult.confidence,
    sentiment: triageResult.sentiment,
    sources: matches.map((m) => ({ id: m.id, question: m.question, relevance: Number(m.relevance.toFixed(3)) })),
    latencyMs,
    tokens,
  });

  /* --- persist conversation state ---------------------------------------- */

  const conversationPatch = {
    primary_intent: triageResult.intent,
    sentiment: triageResult.sentiment,
    priority: decision.escalate ? decision.priority : conversation.priority || 'normal',
    status: conversation.status === 'resolved' || conversation.status === 'closed' ? 'active' : conversation.status,
  };

  let escalation = repo.getEscalationByConversation(conversation.id);

  if (decision.escalate && !escalation) {
    escalation = repo.createEscalation({
      conversationId: conversation.id,
      reason: decision.reason,
      triggerCode: decision.triggerCode,
      priority: decision.priority,
    });
    conversationPatch.status = 'escalated';
    conversationPatch.escalated_at = new Date().toISOString();
  } else if (decision.escalate && escalation && escalation.status === 'queued') {
    conversationPatch.status = 'escalated';
  }

  const updatedConversation = repo.updateConversation(conversation.id, conversationPatch);

  yield {
    type: 'done',
    message: {
      ...assistantMessage,
      sources: matches.map((m) => ({ id: m.id, question: m.question, relevance: Number(m.relevance.toFixed(3)) })),
    },
    conversation: updatedConversation,
    escalation,
    policy: decision,
    suggestions: suggestionsFor(triageResult.intent, Boolean(escalation)),
    engine,
    warning: llmWarning,
    latencyMs,
  };
}
