import test from 'node:test';
import assert from 'node:assert/strict';

import { decideEscalation } from '../server/pipeline.js';

const base = {
  intent: 'order_inquiry',
  confidence: 0.9,
  sentiment: 'neutral',
  urgency: 'medium',
  wantsHuman: false,
  summary: '',
  entities: {},
};

const match = [{ id: 'faq-order-tracking', relevance: 0.9 }];

const decide = (overrides = {}, extra = {}) =>
  decideEscalation({
    triageResult: { ...base, ...overrides },
    matches: extra.matches ?? match,
    text: extra.text ?? 'where is my order',
    previousMessages: extra.previousMessages ?? [],
  });

test('a confident, covered question stays automated', () => {
  const decision = decide();
  assert.equal(decision.escalate, false);
  assert.equal(decision.triggers.length, 0);
  assert.equal(decision.priority, 'low');
});

test('an explicit request for a human escalates at high priority', () => {
  const decision = decide({ wantsHuman: true });
  assert.equal(decision.escalate, true);
  assert.equal(decision.triggerCode, 'human_requested');
  assert.equal(decision.priority, 'high');
});

test('intent human_handoff also escalates', () => {
  const decision = decide({ intent: 'human_handoff', wantsHuman: false });
  assert.equal(decision.escalate, true);
  assert.ok(decision.triggers.some((t) => t.code === 'human_requested'));
});

test('angry sentiment escalates', () => {
  const decision = decide({ sentiment: 'angry' });
  assert.equal(decision.escalate, true);
  assert.ok(decision.triggers.some((t) => t.code === 'angry_customer'));
});

test('a duplicate charge is urgent even when the intent is refund_request', () => {
  const decision = decide(
    { intent: 'refund_request', sentiment: 'angry', confidence: 0.95 },
    { text: 'you charged me twice, refund one of them now' },
  );
  assert.equal(decision.escalate, true);
  assert.equal(decision.priority, 'urgent');
  assert.ok(decision.triggers.some((t) => t.code === 'payment_dispute'));
});

test('low confidence escalates without a human request', () => {
  const decision = decide({ confidence: 0.4 });
  assert.equal(decision.escalate, true);
  assert.ok(decision.triggers.some((t) => t.code === 'low_confidence'));
});

test('no knowledge base match plus weak confidence escalates', () => {
  const decision = decide({ confidence: 0.6 }, { matches: [] });
  assert.equal(decision.escalate, true);
  assert.ok(decision.triggers.some((t) => t.code === 'no_kb_match'));
});

test('a strong answer with no article does not escalate on that rule alone', () => {
  const decision = decide({ confidence: 0.95 }, { matches: [] });
  assert.equal(decision.escalate, false);
});

test('two uncertain turns escalate the next one', () => {
  const previousMessages = [
    { role: 'assistant', confidence: 0.5 },
    { role: 'assistant', confidence: 0.55 },
  ];
  const decision = decide({ confidence: 0.7 }, { previousMessages });
  assert.equal(decision.escalate, true);
  assert.ok(decision.triggers.some((t) => t.code === 'repeat_unresolved'));
});

test('triggers are de-duplicated and priority takes the maximum', () => {
  const decision = decide(
    { wantsHuman: true, sentiment: 'angry', confidence: 0.4 },
    { text: 'I want a manager, this is unacceptable, charged twice' },
  );
  const codes = decision.triggers.map((t) => t.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(decision.priority, 'urgent');
});
