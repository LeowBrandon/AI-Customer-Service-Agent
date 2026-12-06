import test from 'node:test';
import assert from 'node:assert/strict';

import { seedFaqs } from '../server/seed-data.js';
import { buildIndex, searchFaqs } from '../server/retrieval.js';

const index = buildIndex(seedFaqs());

const CASES = [
  ['Where is my order NW-48213? It was supposed to arrive Tuesday.', 'faq-order-tracking'],
  ['My headphones will not pair with my laptop', 'faq-tech-pairing'],
  ['I was charged twice for the same order', 'faq-payment-failed'],
  ['Can I cancel my order?', 'faq-order-change'],
  ['How long does shipping take?', 'faq-shipping-times'],
  ['my battery drains fast', 'faq-tech-battery'],
  ['I forgot my password', 'faq-account-login'],
  ['Do you ship to Japan?', 'faq-shipping-international'],
  ['what does the warranty cover', 'faq-warranty'],
  ['where do I send my return', 'faq-return-label'],
  ['my order never arrived', 'faq-order-missing'],
  ['the firmware update failed', 'faq-tech-firmware'],
];

for (const [query, expected] of CASES) {
  test(`retrieves ${expected} for "${query.slice(0, 40)}"`, () => {
    const results = searchFaqs(index, query, { limit: 3 });
    assert.ok(results.length > 0, 'expected at least one hit');
    assert.equal(results[0].id, expected);
  });
}

test('returns nothing for an unrelated question', () => {
  const results = searchFaqs(index, 'what is the capital of France', { limit: 3 });
  assert.equal(results.length, 0);
});

test('relevance is bounded and ordered', () => {
  const results = searchFaqs(index, 'refund timeline for an opened item', { limit: 4 });
  for (const row of results) {
    assert.ok(row.relevance >= 0 && row.relevance <= 1);
  }
  for (let i = 1; i < results.length; i += 1) {
    assert.ok(results[i - 1].score >= results[i].score);
  }
});

test('the answer body is not indexed', () => {
  // "arrive" only appears in the password-reset answer body, so it must not
  // pull that article into a shipping query.
  const results = searchFaqs(index, 'parcel arrive', { limit: 3 });
  assert.ok(!results.some((r) => r.id === 'faq-account-login'));
});
