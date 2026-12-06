/* Customer chat client: streams the agent's answer, renders the live trace. */

const $ = (sel) => document.querySelector(sel);

const STORAGE_KEY = 'northwind.session';

const state = {
  sessionKey: localStorage.getItem(STORAGE_KEY) || null,
  conversation: null,
  messages: [],
  sending: false,
  traceTurn: 0,
  trace: null,
  rated: false,
  escalatedShown: false,
  starterQuestions: [],
};

const INTENT_COLORS = {
  refund_request: '#f97316',
  order_inquiry: '#6366f1',
  technical_support: '#06b6d4',
  billing: '#ec4899',
  account: '#a855f7',
  shipping: '#14b8a6',
  shipping_delay: '#0ea5e9',
  warranty: '#84cc16',
  complaint: '#ef4444',
  promotions: '#eab308',
  human_handoff: '#f43f5e',
  general_question: '#94a3b8',
};

const POLICY_RULES = [
  ['human_requested', 'Customer asked for a human'],
  ['angry_customer', 'Sentiment detected as angry'],
  ['complaint', 'Classified as a complaint'],
  ['low_confidence', 'Confidence below 0.55'],
  ['no_kb_match', 'No knowledge base match'],
  ['payment_dispute', 'Payment dispute'],
  ['manual_approval', 'Needs manual approval'],
  ['repeat_unresolved', 'Repeated uncertain turns'],
  ['policy_exception', 'Policy exception disputed'],
];

/* -------------------------------------------------------------------------- */
/* Utilities                                                                   */
/* -------------------------------------------------------------------------- */

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const timeOf = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

function toast(message, kind = '') {
  const node = el('div', `toast ${kind}`, esc(message));
  $('#toasts').appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    node.style.transition = 'all .2s';
    setTimeout(() => node.remove(), 220);
  }, 4200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

const scrollToBottom = () => {
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
};

/* -------------------------------------------------------------------------- */
/* Boot                                                                        */
/* -------------------------------------------------------------------------- */

async function init() {
  try {
    const boot = await api('/api/bootstrap');
    applyBootstrap(boot);
  } catch (error) {
    toast(`Could not reach the support service: ${error.message}`, 'error');
  }

  await openConversation();
  $('#composer-input').focus();
}

function applyBootstrap(boot) {
  state.starterQuestions = boot.starters || [];

  $('#agent-name').textContent = boot.brand.agentName;
  $('#agent-role').textContent = boot.brand.agentRole;
  $('#chat-title').textContent = `${boot.brand.agentName} · ${boot.brand.agentRole}`;
  $('#kb-count').textContent = boot.faqCount;
  $('#engine-model').textContent = boot.llm.live ? boot.llm.model : 'offline rules';
  $('#engine-storage').textContent = boot.storage === 'sqlite' ? 'SQLite (WAL)' : 'JSON store';
  $('#engine-badge').textContent = boot.llm.live ? `${boot.llm.model} · live` : 'offline rule engine';
  $('#agent-live-label').textContent = boot.llm.live ? 'Online · LLM grounded' : 'Online · offline mode';

  const topics = $('#topic-list');
  topics.innerHTML = '';
  for (const topic of boot.topics) {
    const chip = el('button', 'topic-chip', `<i style="background:${topic.color}"></i>${esc(topic.label)}`);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      const prompts = {
        refund_request: 'I want to return an item I bought last week',
        order_inquiry: 'Where is my order NW-48213?',
        technical_support: 'My headphones will not pair with my laptop',
        billing: 'I was charged twice for the same order',
        warranty: 'The left ear cup stopped working after 8 months',
        shipping: 'How long does shipping take and what does it cost?',
      };
      send(prompts[topic.id] || topic.label);
    });
    topics.appendChild(chip);
  }
}

async function openConversation() {
  if (!state.sessionKey) {
    renderConversation();
    return;
  }

  try {
    const data = await api(`/api/conversations/${state.sessionKey}`);
    state.conversation = data;
    state.messages = data.messages || [];
    state.rated = typeof data.satisfaction === 'number';
    state.escalatedShown = Boolean(data.escalation);
    renderConversation();
  } catch {
    // Unknown or expired session - start fresh without creating a record yet.
    localStorage.removeItem(STORAGE_KEY);
    state.sessionKey = null;
    state.messages = [];
    renderConversation();
  }
}

function renderConversation() {
  const box = $('#messages');
  box.innerHTML = '';

  if (!state.messages.length) {
    renderHero();
    return;
  }

  for (const message of state.messages) appendMessage(message, { animate: false });

  if (state.conversation?.escalation && !state.escalatedShown) {
    appendEscalationCard(state.conversation.escalation);
    state.escalatedShown = true;
  }

  if (state.messages.filter((m) => m.role === 'assistant').length >= 2 && !state.rated) {
    appendCsatCard();
  }

  scrollToBottom();
}

function renderHero() {
  const box = $('#messages');
  const starters = state.starterQuestions
    .map(
      (question) =>
        `<button class="starter" type="button" data-q="${esc(question)}">
           <svg><use href="#i-spark"></use></svg><span>${esc(question)}</span>
         </button>`,
    )
    .join('');

  box.appendChild(
    el(
      'div',
      'hero',
      `<div class="hero-badge"><svg><use href="#i-shield"></use></svg>Grounded in ${$('#kb-count').textContent} knowledge base articles</div>
       <h2>Hi, I'm Ada.</h2>
       <p>I can handle refunds, order tracking, payments, warranty claims and product setup on my own. If it needs a human decision, I hand you over with the full context attached.</p>
       <div class="starters">${starters}</div>`,
    ),
  );

  box.querySelectorAll('.starter').forEach((button) => {
    button.addEventListener('click', () => send(button.dataset.q));
  });
}

/* -------------------------------------------------------------------------- */
/* Message rendering                                                           */
/* -------------------------------------------------------------------------- */

function appendMessage(message, { animate = true } = {}) {
  const isUser = message.role === 'user';
  const row = el('div', `msg ${isUser ? 'user' : 'assistant'}`);
  if (!animate) row.style.animation = 'none';

  const avatar = el('div', 'msg-avatar', isUser ? 'Y' : 'A');

  const body = el('div', 'msg-body');
  const bubble = el('div', 'bubble');
  bubble.textContent = message.content;
  body.appendChild(bubble);

  if (!isUser) {
    body.appendChild(buildMeta(message));
    const sources = Array.isArray(message.sources) ? message.sources : [];
    if (sources.length) body.appendChild(buildSources(sources));
  }

  row.appendChild(avatar);
  row.appendChild(body);
  $('#messages').appendChild(row);

  if (animate) scrollToBottom();
  return { row, body, bubble };
}

function buildMeta(message) {
  const meta = el('div', 'msg-meta');
  const intent = message.intent;
  const color = INTENT_COLORS[intent] || '#94a3b8';

  if (intent) {
    meta.appendChild(
      el(
        'span',
        'intent-tag',
        `<i style="width:5px;height:5px;border-radius:50%;background:${color};display:inline-block"></i>${esc(
          message.intentLabel || intent.replace(/_/g, ' '),
        )}`,
      ),
    );
  }

  if (typeof message.confidence === 'number') {
    const wrap = el('span', 'msg-meta');
    wrap.style.gap = '5px';
    wrap.innerHTML = `<span class="conf-bar"><i style="width:${Math.round(message.confidence * 100)}%"></i></span><span>${Math.round(
      message.confidence * 100,
    )}% confidence</span>`;
    meta.appendChild(wrap);
  }

  if (typeof message.latencyMs === 'number' && message.latencyMs > 0) {
    meta.appendChild(el('span', '', `${(message.latencyMs / 1000).toFixed(1)}s`));
  }

  meta.appendChild(el('span', '', timeOf(message.createdAt || new Date().toISOString())));
  return meta;
}

function buildSources(sources) {
  const wrap = el('div', 'sources');
  for (const source of sources.slice(0, 3)) {
    const pct = Math.round((source.relevance || 0) * 100);
    wrap.appendChild(
      el(
        'span',
        'source-pill',
        `<svg style="width:11px;height:11px"><use href="#i-book"></use></svg><b>${esc(
          source.question,
        )}</b><span style="color:#4d5a75">· ${pct}%</span>`,
      ),
    );
  }
  return wrap;
}

/* -------------------------------------------------------------------------- */
/* Escalation + CSAT                                                           */
/* -------------------------------------------------------------------------- */

function appendEscalationCard(escalation) {
  const queuePosition = 1 + (escalation.status === 'queued' ? 1 : 0);
  const priorityLabel = (escalation.priority || 'normal').toUpperCase();

  const row = el('div', 'msg assistant');
  row.appendChild(el('div', 'msg-avatar', 'A'));

  const body = el('div', 'msg-body');
  body.style.maxWidth = '100%';
  body.appendChild(
    el(
      'div',
      'escalation-card',
      `<div class="escalation-head">
         <div class="escalation-icon"><svg><use href="#i-user"></use></svg></div>
         <div>
           <strong>Handed to a human specialist</strong>
           <span>Ticket ${esc(escalation.id)} · ${esc(priorityLabel)} priority</span>
         </div>
       </div>
       <div class="escalation-grid">
         <div class="escalation-cell"><span>Queue</span><strong>#${queuePosition}</strong></div>
         <div class="escalation-cell"><span>Est. wait</span><strong>~12 min</strong></div>
         <div class="escalation-cell"><span>Transcript</span><strong>attached</strong></div>
       </div>
       <p class="escalation-note">${esc(escalation.reason || 'A specialist is reviewing the conversation.')}</p>`,
    ),
  );

  row.appendChild(body);
  $('#messages').appendChild(row);
  scrollToBottom();
}

function appendCsatCard() {
  if (document.querySelector('.csat-card')) return;

  const row = el('div', 'msg assistant');
  row.appendChild(el('div', 'msg-avatar', 'A'));

  const body = el('div', 'msg-body');
  body.style.maxWidth = '100%';

  const card = el(
    'div',
    'csat-card',
    `<h4>Did this conversation help?</h4>
     <p>Your rating feeds the satisfaction metric on the operations console.</p>
     <div class="csat-stars">
       ${[1, 2, 3, 4, 5]
         .map(
           (n) =>
             `<button class="csat-star" type="button" data-rating="${n}" aria-label="${n} star"><svg><use href="#i-star"></use></svg></button>`,
         )
         .join('')}
     </div>
     <div class="csat-comment">
       <input type="text" maxlength="240" placeholder="Add a note for the team (optional)">
       <button class="btn btn-primary small" type="button" data-send-comment>Send</button>
     </div>
     <p class="csat-thanks" hidden></p>`,
  );

  let selected = 0;
  let submitted = false;
  const stars = [...card.querySelectorAll('.csat-star')];
  const thanks = card.querySelector('.csat-thanks');

  const post = async (comment) => {
    try {
      await api(`/api/conversations/${state.sessionKey}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating: selected, comment }),
      });
      state.rated = true;
      thanks.hidden = false;
      thanks.textContent =
        selected <= 3
          ? `Thanks — ${selected}/5 recorded. A specialist will review this transcript.`
          : `Thanks — ${selected}/5 recorded.`;
      if (selected <= 3) toast('Low score flagged for human review', 'success');
      scrollToBottom();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  stars.forEach((star) => {
    star.addEventListener('click', async () => {
      selected = Number(star.dataset.rating);
      stars.forEach((s) => s.classList.toggle('on', Number(s.dataset.rating) <= selected));
      card.querySelector('.csat-comment').classList.add('show');
      scrollToBottom();
      if (!submitted) {
        submitted = true;
        await post('');
      }
    });
  });

  const input = card.querySelector('input');
  card.querySelector('[data-send-comment]').addEventListener('click', () => {
    if (!selected) {
      toast('Pick a rating first', 'error');
      return;
    }
    post(input.value.trim());
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (selected) post(input.value.trim());
    }
  });

  body.appendChild(card);
  row.appendChild(body);
  $('#messages').appendChild(row);
  scrollToBottom();
}

/* -------------------------------------------------------------------------- */
/* Live trace                                                                  */
/* -------------------------------------------------------------------------- */

function resetTrace() {
  state.trace = { retrieval: [], triage: null, policy: null };
  state.traceTurn += 1;
  $('#trace-turn').textContent = `turn ${state.traceTurn}`;
  renderTrace();
}

function renderTrace() {
  const body = $('#trace-body');
  body.innerHTML = '';

  if (!state.trace) {
    body.appendChild(
      el(
        'div',
        'trace-empty',
        `<div class="trace-empty-icon"><svg><use href="#i-spark"></use></svg></div>
         <strong>Nothing to trace yet</strong>
         <p>Send a message and this panel shows the retrieval hits, the detected intent and every escalation check.</p>`,
      ),
    );
    return;
  }

  const { retrieval, triage, policy } = state.trace;

  /* 1 - retrieval */
  const step1 = el('div', 'trace-step');
  step1.appendChild(
    el(
      'div',
      'trace-step-head',
      `<span class="step-num">1</span><strong>FAQ retrieval</strong><span class="${retrieval.length ? 'ok' : 'warn'}">${
        retrieval.length ? `${retrieval.length} hits` : 'no hits'
      }</span>`,
    ),
  );
  if (retrieval.length) {
    for (const hit of retrieval.slice(0, 3)) {
      step1.appendChild(
        el(
          'div',
          'retrieval-item',
          `<div class="retrieval-top"><span>${esc(hit.question)}</span><b>${Math.round(hit.relevance * 100)}%</b></div>
           <div class="rel-bar"><i style="width:${Math.round(hit.relevance * 100)}%"></i></div>`,
        ),
      );
    }
  } else {
    step1.appendChild(el('p', 'escalation-note', 'Nothing in the knowledge base matched this wording.'));
  }
  body.appendChild(step1);

  /* 2 - intent */
  const step2 = el('div', 'trace-step');
  step2.appendChild(
    el('div', 'trace-step-head', `<span class="step-num">2</span><strong>Intent recognition</strong>`),
  );
  if (triage) {
    const color = INTENT_COLORS[triage.intent] || '#94a3b8';
    const sentimentClass = ['negative', 'angry'].includes(triage.sentiment) ? 'bad' : triage.sentiment === 'positive' ? 'good' : '';
    step2.appendChild(
      el(
        'div',
        'intent-big',
        `<strong style="color:${color}">${esc((triage.intent || '').replace(/_/g, ' '))}</strong><span>${Math.round(
          (triage.confidence || 0) * 100,
        )}%</span>`,
      ),
    );
    step2.appendChild(
      el(
        'div',
        'pill-row',
        `<span class="pill ${sentimentClass}">${esc(triage.sentiment)}</span>
         <span class="pill">urgency: ${esc(triage.urgency)}</span>
         ${triage.entities?.orderId ? `<span class="pill">${esc(triage.entities.orderId)}</span>` : ''}
         ${triage.wantsHuman ? '<span class="pill warn">wants human</span>' : ''}
         <span class="pill" style="text-transform:none">${triage.engine === 'llm' ? 'LLM' : 'rules'}</span>`,
      ),
    );
    if (triage.summary) {
      step2.appendChild(el('p', 'escalation-note', esc(triage.summary)));
    }
  } else {
    step2.appendChild(el('p', 'escalation-note', 'Classifying…'));
  }
  body.appendChild(step2);

  /* 3 - policy */
  const step3 = el('div', 'trace-step');
  const failed = new Set((policy?.triggers || []).map((t) => t.code));
  step3.appendChild(
    el(
      'div',
      'trace-step-head',
      `<span class="step-num">3</span><strong>Escalation policy</strong><span class="${
        policy?.escalate ? 'warn' : 'ok'
      }">${policy ? (policy.escalate ? 'hand over' : 'stay automated') : 'pending'}</span>`,
    ),
  );

  const list = el('div', 'rule-list');
  for (const [code, label] of POLICY_RULES) {
    const hit = failed.has(code);
    const rule = el(
      'div',
      `rule ${hit ? 'fail' : 'pass'}`,
      `<svg><use href="${hit ? '#i-alert' : '#i-check'}"></use></svg><span>${esc(label)}</span>`,
    );
    list.appendChild(rule);
  }
  step3.appendChild(list);
  body.appendChild(step3);
}

/* -------------------------------------------------------------------------- */
/* Suggestions                                                                 */
/* -------------------------------------------------------------------------- */

function renderSuggestions(items) {
  let row = document.querySelector('.suggest-row');
  if (!row) {
    row = el('div', 'suggest-row');
    $('.composer-wrap').insertBefore(row, $('#composer'));
  }
  row.innerHTML = '';
  for (const item of items.slice(0, 3)) {
    const chip = el('button', 'suggest-chip', esc(item));
    chip.type = 'button';
    chip.addEventListener('click', () => {
      row.innerHTML = '';
      send(item);
    });
    row.appendChild(chip);
  }
}

function clearSuggestions() {
  const row = document.querySelector('.suggest-row');
  if (row) row.innerHTML = '';
}

/* -------------------------------------------------------------------------- */
/* Sending                                                                     */
/* -------------------------------------------------------------------------- */

function appendTyping() {
  const row = el('div', 'msg assistant');
  row.id = 'typing-row';
  row.appendChild(el('div', 'msg-avatar', 'A'));

  const body = el('div', 'msg-body');
  body.appendChild(
    el(
      'div',
      'typing',
      `<div class="typing-dots"><i></i><i></i><i></i></div><span id="typing-label">Reading the knowledge base…</span>`,
    ),
  );
  row.appendChild(body);
  $('#messages').appendChild(row);
  scrollToBottom();
  return row;
}

async function send(rawText) {
  const text = String(rawText || '').trim();
  if (!text || state.sending) return;

  if (!state.sessionKey) {
    state.sessionKey = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, state.sessionKey);
  }

  state.sending = true;
  $('#send-btn').disabled = true;
  clearSuggestions();

  const hero = document.querySelector('.hero');
  if (hero) hero.remove();

  appendMessage(
    { role: 'user', content: text, createdAt: new Date().toISOString() },
    { animate: true },
  );

  const input = $('#composer-input');
  input.value = '';
  input.style.height = 'auto';

  resetTrace();
  const typing = appendTyping();

  let assistant = null;
  let buffer = '';
  let finished = false;

  const ensureBubble = () => {
    if (assistant) return assistant;
    typing.remove();
    assistant = appendMessage({ role: 'assistant', content: '', createdAt: new Date().toISOString() });
    assistant.bubble.innerHTML = '<span class="cursor"></span>';
    return assistant;
  };

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionKey: state.sessionKey, text }),
    });

    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `The agent is unavailable (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });

      const frames = pending.split('\n\n');
      pending = frames.pop() || '';

      for (const frame of frames) {
        const line = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let event;
        try {
          event = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        handleEvent(event);
      }
    }
    if (!finished) finalise(null);
  } catch (error) {
    typing.remove();
    if (assistant) assistant.row.remove();
    toast(error.message, 'error');
    appendMessage(
      {
        role: 'assistant',
        content:
          'I could not complete that request. The support service may be briefly unavailable — please try again in a moment.',
        createdAt: new Date().toISOString(),
      },
      { animate: true },
    );
  } finally {
    state.sending = false;
    $('#send-btn').disabled = false;
    input.focus();
  }

  /* ----------------------------- event router --------------------------- */

  function handleEvent(event) {
    switch (event.type) {
      case 'user':
        break;

      case 'retrieval':
        state.trace.retrieval = event.matches || [];
        renderTrace();
        if (typing.isConnected) {
          $('#typing-label').textContent = event.matches?.length
            ? `Matched ${event.matches.length} article${event.matches.length > 1 ? 's' : ''} · classifying intent…`
            : 'No article matched · classifying intent…';
        }
        break;

      case 'triage':
        state.trace.triage = event;
        renderTrace();
        if (typing.isConnected) $('#typing-label').textContent = 'Drafting a grounded answer…';
        if (event.warning) toast(event.warning, 'error');
        break;

      case 'policy':
        state.trace.policy = event;
        renderTrace();
        break;

      case 'delta': {
        const target = ensureBubble();
        buffer += event.text;
        target.bubble.textContent = buffer;
        target.bubble.appendChild(el('span', 'cursor'));
        scrollToBottom();
        break;
      }

      case 'done':
        finalise(event);
        break;

      case 'error':
        toast(event.message, 'error');
        break;

      default:
        break;
    }
  }

  function finalise(event) {
    if (finished) return;
    finished = true;
    typing.remove();

    if (event?.message) {
      const target = ensureBubble();
      target.bubble.textContent = event.message.content;
      target.body.appendChild(buildMeta(event.message));
      const sources = Array.isArray(event.message.sources) ? event.message.sources : [];
      if (sources.length) target.body.appendChild(buildSources(sources));

      state.messages.push({ role: 'user', content: text }, event.message);
      state.conversation = { ...state.conversation, ...event.conversation };

      if (event.escalation && !state.escalatedShown) {
        appendEscalationCard(event.escalation);
        state.escalatedShown = true;
      }

      if (event.suggestions?.length) renderSuggestions(event.suggestions);

      const assistantTurns = state.messages.filter((m) => m.role === 'assistant').length;
      if (assistantTurns >= 2 && !state.rated && !document.querySelector('.csat-card')) {
        appendCsatCard();
      }
    } else if (buffer) {
      const target = ensureBubble();
      target.bubble.textContent = buffer;
    }

    scrollToBottom();
  }
}

/* -------------------------------------------------------------------------- */
/* Actions                                                                     */
/* -------------------------------------------------------------------------- */

$('#composer').addEventListener('submit', (event) => {
  event.preventDefault();
  send($('#composer-input').value);
});

$('#composer-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    send($('#composer-input').value);
  }
});

$('#composer-input').addEventListener('input', (event) => {
  const input = event.target;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
});

$('#new-chat').addEventListener('click', async () => {
  localStorage.removeItem(STORAGE_KEY);
  state.sessionKey = null;
  state.messages = [];
  state.rated = false;
  state.escalatedShown = false;
  state.trace = null;
  state.traceTurn = 0;
  $('#trace-turn').textContent = 'turn 0';
  clearSuggestions();
  renderTrace();
  await openConversation();
});

$('#human-btn').addEventListener('click', async () => {
  if (!state.sessionKey) return;
  if (state.conversation?.escalation) {
    toast(`Already with a specialist · ticket ${state.conversation.escalation.id}`, '');
    return;
  }
  try {
    const data = await api(`/api/conversations/${state.sessionKey}/escalate`, { method: 'POST' });
    const last = data.conversation.messages[data.conversation.messages.length - 1];
    appendMessage(last, { animate: true });
    state.conversation = data.conversation;
    state.escalatedShown = true;
    appendEscalationCard(data.escalation);
    toast('A specialist has your transcript', 'success');
  } catch (error) {
    toast(error.message, 'error');
  }
});

init();
