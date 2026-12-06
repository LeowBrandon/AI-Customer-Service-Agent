/* Operations console: transcripts, escalation queue, CSAT analytics, KB editor. */

import { areaChart, donut, barChart, hBars, sparkline } from './charts.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const TOKEN_KEY = 'northwind.admin.token';

const state = {
  token: sessionStorage.getItem(TOKEN_KEY) || '',
  view: 'overview',
  days: 14,
  overview: null,
  conv: { page: 1, status: 'all', intent: 'all', q: '' },
  faqs: [],
  drawerId: null,
};

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const timeAgo = (iso) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const dateTime = (iso) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const ageLabel = (minutes) => {
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
};

const stars = (n) =>
  n
    ? `<span class="stars">${[1, 2, 3, 4, 5]
        .map((i) => `<span class="${i <= n ? '' : 'off'}">★</span>`)
        .join('')}</span>`
    : '<span class="muted">—</span>';

function toast(message, kind = '') {
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.textContent = message;
  $('#toasts').appendChild(node);
  setTimeout(() => node.remove(), 4200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && !path.endsWith('/login')) {
    signOut(true);
    throw new Error('Session expired');
  }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

/* -------------------------------------------------------------------------- */
/* Auth                                                                        */
/* -------------------------------------------------------------------------- */

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = $('#login-error');
  errorBox.hidden = true;
  const button = event.target.querySelector('button');
  button.disabled = true;

  try {
    const data = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode: $('#passcode').value }),
    });
    state.token = data.token;
    sessionStorage.setItem(TOKEN_KEY, data.token);
    await boot();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

function signOut(silent = false) {
  state.token = '';
  sessionStorage.removeItem(TOKEN_KEY);
  $('#admin-shell').hidden = true;
  $('#login-gate').hidden = false;
  $('#passcode').value = '';
  if (!silent) toast('Signed out');
}

$('#signout-btn').addEventListener('click', () => signOut());

/* -------------------------------------------------------------------------- */
/* Boot                                                                        */
/* -------------------------------------------------------------------------- */

async function boot() {
  try {
    await loadOverview();
  } catch (error) {
    if (!state.token) return;
    toast(error.message, 'error');
    return;
  }

  $('#login-gate').hidden = true;
  $('#admin-shell').hidden = false;
  switchView(state.view);
}

async function loadOverview() {
  const data = await api(`/api/admin/overview?days=${state.days}`);
  state.overview = data;

  $('#rail-engine').textContent = data.storage === 'sqlite' ? 'SQLite · WAL' : 'JSON store';
  $('#rail-storage').textContent = `${data.kbSize} KB articles`;
  $('#queue-badge').hidden = data.queue.length === 0;
  $('#queue-badge').textContent = data.queue.length;

  renderKpis(data);
  renderCharts(data);
  renderRecent(data.recent);

  if (state.view === 'escalations') renderEscalations(data.queue);
  fillIntentFilter();
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                    */
/* -------------------------------------------------------------------------- */

function renderKpis(data) {
  const k = data.kpis;
  const spark = sparkline(data.series.map((d) => d.conversations));
  const sparkEsc = sparkline(data.series.map((d) => d.escalations), { color: '#fb7185' });

  const delta = k.conversationsDelta;
  const deltaHtml =
    delta === null
      ? '<span>no prior period to compare</span>'
      : `<span class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span><span>vs previous ${data.rangeDays}d</span>`;

  const cards = [
    {
      label: 'Conversations',
      value: k.totalConversations,
      unit: 'chats',
      foot: deltaHtml,
      spark,
    },
    {
      label: 'AI containment',
      value: k.containmentRate,
      unit: '%',
      foot: `<span>${k.totalConversations - k.escalatedConversations} of ${k.totalConversations} closed without a human</span>`,
      spark: sparkEsc,
    },
    {
      label: 'Satisfaction',
      value: k.avgSatisfaction === null ? '—' : k.avgSatisfaction,
      unit: k.avgSatisfaction === null ? '' : '/ 5',
      foot: `<span>${k.satisfactionResponses} ratings · ${k.resolvedConversations} resolved</span>`,
      spark: '',
    },
    {
      label: 'Avg answer time',
      value: k.avgLatencyMs === null ? '—' : (k.avgLatencyMs / 1000).toFixed(1),
      unit: k.avgLatencyMs === null ? '' : 's',
      foot: `<span>${k.totalMessages} messages persisted · ${k.avgMessages} per chat</span>`,
      spark: '',
    },
  ];

  $('#kpi-grid').innerHTML = cards
    .map(
      (card) => `<div class="kpi">
        <span class="kpi-label">${card.label}</span>
        <div class="kpi-value">${card.value}<small>${card.unit}</small></div>
        <div class="kpi-foot">${card.foot}</div>
        ${card.spark ? `<div class="kpi-spark">${card.spark}</div>` : ''}
      </div>`,
    )
    .join('');
}

function renderCharts(data) {
  $('#chart-volume').innerHTML = areaChart(data.series);

  const top = data.intents.slice(0, 6);
  const rest = data.intents.slice(6).reduce((sum, item) => sum + item.count, 0);
  if (rest) top.push({ id: 'other', label: 'Other', color: '#475569', count: rest });
  $('#chart-intents').innerHTML = donut(top);

  $('#csat-avg').innerHTML =
    data.kpis.avgSatisfaction === null
      ? '—'
      : `${data.kpis.avgSatisfaction}<small> / 5</small>`;

  $('#chart-csat').innerHTML = barChart(
    data.csatDistribution.map((d) => ({
      label: `${d.rating}★`,
      count: d.count,
      color: d.rating <= 2 ? '#fb7185' : d.rating === 3 ? '#f7b955' : '#35d39a',
    })),
  );

  $('#chart-reasons').innerHTML = hBars(
    data.escalationReasons.map((r) => ({ label: r.label, count: r.count })),
  );
}

function conversationTable(rows) {
  if (!rows.length) return '<div class="muted" style="padding:24px 4px">No conversations match these filters.</div>';

  return `<div class="table-wrap"><table class="data">
    <thead><tr>
      <th>Customer</th><th>Intent</th><th>Status</th><th>CSAT</th><th>Msgs</th><th>When</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (row) => `<tr data-conv-id="${esc(row.id)}">
            <td><div class="cell-person">
              <div class="avatar-sm">${esc(
                (row.customerName || 'A')
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join(''),
              )}</div>
              <div><strong>${esc(row.customerName)}</strong><span>${esc(row.customerEmail || row.id.slice(0, 8))}</span></div>
            </div></td>
            <td>${esc(row.intentLabel)}</td>
            <td><span class="status-tag ${esc(row.status)}"><i></i>${esc(row.status)}</span></td>
            <td>${stars(row.satisfaction)}</td>
            <td class="muted">${row.messageCount}</td>
            <td class="muted">${timeAgo(row.createdAt)}</td>
          </tr>`,
        )
        .join('')}
    </tbody></table></div>`;
}

function renderRecent(rows) {
  $('#recent-table').innerHTML = conversationTable(rows);
  bindRows('#recent-table');
}

function bindRows(scope) {
  $$(`${scope} tbody tr`).forEach((row) => {
    row.addEventListener('click', () => openDrawer(row.dataset.convId));
  });
}

/* -------------------------------------------------------------------------- */
/* Conversations view                                                          */
/* -------------------------------------------------------------------------- */

async function loadConversations() {
  const params = new URLSearchParams({
    status: state.conv.status,
    intent: state.conv.intent,
    q: state.conv.q,
    page: String(state.conv.page),
    pageSize: '12',
  });
  const data = await api(`/api/admin/conversations?${params}`);

  $('#conv-table').innerHTML = conversationTable(data.rows);
  bindRows('#conv-table');
  $('#conv-count').textContent = `${data.total} conversations · page ${data.page} of ${data.totalPages}`;
  renderPager(data);
}

function renderPager(data) {
  const pager = $('#conv-pager');
  if (data.totalPages <= 1) {
    pager.innerHTML = '';
    return;
  }

  const pages = [];
  const from = Math.max(1, data.page - 2);
  const to = Math.min(data.totalPages, from + 4);
  for (let i = from; i <= to; i += 1) pages.push(i);

  pager.innerHTML = `
    <button ${data.page === 1 ? 'disabled' : ''} data-page="${data.page - 1}">Prev</button>
    ${pages.map((p) => `<button class="${p === data.page ? 'active' : ''}" data-page="${p}">${p}</button>`).join('')}
    <button ${data.page === data.totalPages ? 'disabled' : ''} data-page="${data.page + 1}">Next</button>`;

  pager.querySelectorAll('button[data-page]').forEach((button) => {
    button.addEventListener('click', () => {
      state.conv.page = Number(button.dataset.page);
      loadConversations();
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Escalations view                                                            */
/* -------------------------------------------------------------------------- */

function renderEscalations(queue) {
  $('#esc-count').textContent = `${queue.length} open`;
  if (!queue.length) {
    $('#esc-list').innerHTML =
      '<div class="muted" style="padding:26px 4px">Queue is clear. Every conversation was handled by the AI or already resolved.</div>';
    return;
  }

  $('#esc-list').innerHTML = queue
    .map(
      (item) => `<div class="esc-row">
        <span class="prio ${esc(item.priority)}"></span>
        <div class="esc-main">
          <strong>${esc(item.customerName)} · ${esc(item.id)}</strong>
          <span>${esc(item.reason)}</span>
        </div>
        <span class="status-tag ${item.status === 'in_progress' ? 'escalated' : 'active'}"><i></i>${esc(
          item.status.replace('_', ' '),
        )}</span>
        <div class="esc-actions">
          <span class="muted">${ageLabel(item.ageMinutes)}</span>
          <button class="btn btn-ghost small" data-open="${esc(item.conversationId)}" type="button">Open</button>
        </div>
      </div>`,
    )
    .join('');

  $$('#esc-list [data-open]').forEach((button) => {
    button.addEventListener('click', () => openDrawer(button.dataset.open));
  });
}

/* -------------------------------------------------------------------------- */
/* Knowledge base                                                              */
/* -------------------------------------------------------------------------- */

async function loadFaqs() {
  const data = await api('/api/admin/faqs');
  state.faqs = data.faqs;
  renderFaqs();
}

function renderFaqs() {
  $('#kb-list').innerHTML = state.faqs
    .map(
      (faq) => `<div class="kb-row">
        <span class="kb-cat">${esc(faq.category)}</span>
        <div>
          <strong>${esc(faq.question)}</strong>
          <p>${esc(faq.answer)}</p>
        </div>
        <div class="kb-tools">
          <button class="icon-btn" data-faq-edit="${esc(faq.id)}" title="Edit"><svg><use href="#i-edit"></use></svg></button>
          <button class="icon-btn" data-faq-del="${esc(faq.id)}" title="Delete"><svg><use href="#i-trash"></use></svg></button>
        </div>
      </div>`,
    )
    .join('');

  $$('#kb-list [data-faq-edit]').forEach((button) => {
    button.addEventListener('click', () => openFaqModal(state.faqs.find((f) => f.id === button.dataset.faqEdit)));
  });

  $$('#kb-list [data-faq-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const faq = state.faqs.find((f) => f.id === button.dataset.faqDel);
      if (!confirm(`Delete "${faq.question}"? Retrieval will stop using it immediately.`)) return;
      try {
        await api(`/api/admin/faqs/${faq.id}`, { method: 'DELETE' });
        toast('Article deleted', 'success');
        await loadFaqs();
        await loadOverview();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

function openFaqModal(faq) {
  const editing = Boolean(faq);
  const modal = $('#modal');
  $('#modal-card').innerHTML = `
    <h3>${editing ? 'Edit article' : 'New knowledge base article'}</h3>
    <label>Category</label>
    <input id="faq-category" value="${esc(faq?.category || 'General')}" maxlength="40">
    <label>Question</label>
    <input id="faq-question" value="${esc(faq?.question || '')}" placeholder="What does the customer ask?" maxlength="300">
    <label>Answer (ground truth the agent may quote)</label>
    <textarea id="faq-answer" placeholder="Policies, numbers, steps…">${esc(faq?.answer || '')}</textarea>
    <label>Keywords (comma separated, include multi-word phrases)</label>
    <input id="faq-keywords" value="${esc((faq?.keywords || []).join(', '))}">
    <div class="modal-actions">
      <button class="btn btn-ghost" type="button" data-close>Cancel</button>
      <button class="btn btn-primary" type="button" data-save>${editing ? 'Save changes' : 'Create article'}</button>
    </div>`;

  modal.hidden = false;
  $('#modal-card [data-close]').addEventListener('click', closeModal);
  $('#modal-card [data-save]').addEventListener('click', async () => {
    const payload = {
      category: $('#faq-category').value.trim() || 'General',
      question: $('#faq-question').value.trim(),
      answer: $('#faq-answer').value.trim(),
      keywords: $('#faq-keywords')
        .value.split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    };
    if (!payload.question || !payload.answer) {
      toast('Question and answer are required', 'error');
      return;
    }
    try {
      if (editing) await api(`/api/admin/faqs/${faq.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      else await api('/api/admin/faqs', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      toast(editing ? 'Article updated' : 'Article created', 'success');
      await loadFaqs();
      await loadOverview();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

function closeModal() {
  $('#modal').hidden = true;
  $('#modal-card').innerHTML = '';
}

$('#modal').addEventListener('click', (event) => {
  if (event.target.id === 'modal') closeModal();
});

/* -------------------------------------------------------------------------- */
/* Drawer                                                                      */
/* -------------------------------------------------------------------------- */

async function openDrawer(id) {
  if (!id) return;
  state.drawerId = id;
  const drawer = $('#drawer');
  drawer.hidden = false;
  $('#drawer-body').innerHTML = '<div class="muted">Loading transcript…</div>';

  try {
    const detail = await api(`/api/admin/conversations/${id}`);
    renderDrawer(detail);
  } catch (error) {
    $('#drawer-body').innerHTML = `<div class="muted">${esc(error.message)}</div>`;
  }
}

function renderDrawer(detail) {
  $('#drawer-name').textContent = detail.customerName;
  $('#drawer-meta').textContent = `${detail.id.slice(0, 8)} · ${detail.channel} · ${dateTime(detail.createdAt)}`;

  const meta = [
    ['Status', `<span class="status-tag ${esc(detail.status)}"><i></i>${esc(detail.status)}</span>`],
    ['Intent', esc(detail.intentLabel)],
    ['Sentiment', esc(detail.sentiment || '—')],
    ['Priority', esc(detail.priority || '—')],
    ['Messages', detail.messageCount],
    ['CSAT', stars(detail.satisfaction)],
  ];

  const transcript = detail.messages
    .map((message) => {
      const roleLabel = message.role === 'user' ? 'Customer' : message.role === 'agent' ? 'Human agent' : 'Ada';
      const initial = message.role === 'user' ? 'C' : message.role === 'agent' ? 'H' : 'A';
      const confidence =
        typeof message.confidence === 'number'
          ? `<span>${Math.round(message.confidence * 100)}%</span>`
          : '';
      return `<div class="tr-msg ${esc(message.role)}">
        <div class="tr-avatar">${initial}</div>
        <div class="tr-body">
          <p>${esc(message.content)}</p>
          <div class="tr-meta"><span>${roleLabel}</span>${confidence}${
            message.latencyMs ? `<span>${(message.latencyMs / 1000).toFixed(1)}s</span>` : ''
          }<span>${dateTime(message.createdAt)}</span></div>
        </div>
      </div>`;
    })
    .join('');

  const escalationPanel = detail.escalation
    ? `<div class="esc-panel">
        <h4>Escalation ${esc(detail.escalation.id)} <span class="status-tag ${
          detail.escalation.status === 'resolved' ? 'resolved' : 'escalated'
        }"><i></i>${esc(detail.escalation.status.replace('_', ' '))}</span></h4>
        <p>${esc(detail.escalation.reason)}</p>
        <div class="esc-actions-row">
          <select id="esc-status">
            ${['queued', 'in_progress', 'resolved']
              .map(
                (status) =>
                  `<option value="${status}" ${status === detail.escalation.status ? 'selected' : ''}>${status.replace(
                    '_',
                    ' ',
                  )}</option>`,
              )
              .join('')}
          </select>
          <input id="esc-assignee" placeholder="Assign to" value="${esc(detail.escalation.assignedTo || '')}">
          <button class="btn btn-primary small" id="esc-save" type="button">Save</button>
        </div>
        ${
          detail.escalation.notes
            ? `<p style="margin:9px 0 0;font-size:11px;color:#8b97ad">Note: ${esc(detail.escalation.notes)}</p>`
            : ''
        }
      </div>`
    : '';

  const feedback = detail.feedback
    ? `<div class="esc-panel" style="border-color:var(--line-2);background:rgba(255,255,255,.02)">
        <h4>Customer feedback</h4><p>“${esc(detail.feedback)}”</p></div>`
    : '';

  $('#drawer-body').innerHTML = `
    <div class="meta-grid">
      ${meta.map(([label, value]) => `<div class="meta-cell"><span>${label}</span><strong>${value}</strong></div>`).join('')}
    </div>
    ${escalationPanel}
    ${feedback}
    <div>
      <h4 style="margin:0 0 10px;font-size:12px;color:var(--text-3);text-transform:uppercase;letter-spacing:.07em">Transcript</h4>
      <div class="transcript">${transcript}</div>
    </div>`;

  const saveBtn = $('#esc-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      try {
        await api(`/api/admin/escalations/${detail.escalation.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: $('#esc-status').value,
            assignedTo: $('#esc-assignee').value.trim(),
          }),
        });
        toast('Escalation updated', 'success');
        await openDrawer(detail.id);
        await loadOverview();
        if (state.view === 'conversations') await loadConversations();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }
}

$('#drawer-close').addEventListener('click', () => {
  $('#drawer').hidden = true;
  state.drawerId = null;
});

/* -------------------------------------------------------------------------- */
/* Navigation                                                                  */
/* -------------------------------------------------------------------------- */

const VIEW_META = {
  overview: ['Overview', 'Resolution quality, volume and where the bot hands over'],
  conversations: ['Conversations', 'Every transcript, filterable and searchable'],
  escalations: ['Escalation queue', 'Handoffs waiting for a human specialist'],
  kb: ['Knowledge base', 'The corpus the retrieval step searches'],
};

function switchView(view) {
  state.view = view;
  $$('.rail-item[data-view]').forEach((item) => item.classList.toggle('active', item.dataset.view === view));
  $$('.view').forEach((section) => {
    section.hidden = section.id !== `view-${view}`;
  });

  const [title, sub] = VIEW_META[view];
  $('#view-title').textContent = title;
  $('#view-sub').textContent = sub;

  if (view === 'conversations') loadConversations();
  if (view === 'escalations') renderEscalations(state.overview?.queue || []);
  if (view === 'kb') loadFaqs();
}

$$('.rail-item[data-view]').forEach((item) => {
  item.addEventListener('click', () => switchView(item.dataset.view));
});

$$('[data-goto]').forEach((button) => {
  button.addEventListener('click', () => switchView(button.dataset.goto));
});

$('#refresh-btn').addEventListener('click', async () => {
  try {
    await loadOverview();
    if (state.view === 'conversations') await loadConversations();
    if (state.view === 'kb') await loadFaqs();
    toast('Refreshed', 'success');
  } catch (error) {
    toast(error.message, 'error');
  }
});

$$('#range-switch button').forEach((button) => {
  button.addEventListener('click', async () => {
    $$('#range-switch button').forEach((b) => b.classList.toggle('active', b === button));
    state.days = Number(button.dataset.days);
    try {
      await loadOverview();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
});

$('#new-faq').addEventListener('click', () => openFaqModal(null));

let searchTimer = null;
$('#conv-search').addEventListener('input', (event) => {
  clearTimeout(searchTimer);
  const value = event.target.value;
  searchTimer = setTimeout(() => {
    state.conv.q = value;
    state.conv.page = 1;
    loadConversations();
  }, 260);
});

$('#conv-status').addEventListener('change', (event) => {
  state.conv.status = event.target.value;
  state.conv.page = 1;
  loadConversations();
});

$('#conv-intent').addEventListener('change', (event) => {
  state.conv.intent = event.target.value;
  state.conv.page = 1;
  loadConversations();
});

function fillIntentFilter() {
  const intents = state.overview?.intents || [];
  const select = $('#conv-intent');
  const current = state.conv.intent;
  select.innerHTML =
    '<option value="all">All intents</option>' +
    intents.map((item) => `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join('');
  select.value = intents.some((i) => i.id === current) ? current : 'all';
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!$('#modal').hidden) closeModal();
    else if (!$('#drawer').hidden) {
      $('#drawer').hidden = true;
      state.drawerId = null;
    }
  }
});

/* -------------------------------------------------------------------------- */

if (state.token) boot();
else $('#login-gate').hidden = false;
