import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { config, ROOT } from './config.js';
import { createRepository } from './store.js';
import { buildIndex } from './retrieval.js';
import { runTurn } from './pipeline.js';
import { buildAnalytics, queryConversations, conversationDetail, intentLabel } from './analytics.js';
import { signAdminToken, verifyAdminToken, checkPasscode, rateLimit } from './auth.js';
import { INTENTS } from './seed-data.js';

const PUBLIC_DIR = path.join(ROOT, 'public');

const repo = await createRepository({ dataDir: config.dataDir, driver: config.storeDriver });
let faqIndex = buildIndex(repo.listFaqs());
const refreshIndex = () => {
  faqIndex = buildIndex(repo.listFaqs());
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJson(req, limit = 128 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Payload too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

const isSessionKey = (value) => typeof value === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(value);

const ADMIN_COOKIE = 'nw_admin';

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1));
  }
  return null;
}

function isSecureRequest(req) {
  return String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https');
}

/**
 * Admin identity travels in an HttpOnly cookie: reverse proxies in front of the
 * app commonly strip or rewrite `Authorization`, and a cookie keeps the token
 * out of JavaScript entirely. A Bearer header is still accepted for curl.
 */
function requireAdmin(req) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
  const token = readCookie(req, ADMIN_COOKIE) || bearer;
  const payload = verifyAdminToken(token);
  if (!payload) throw new HttpError(401, 'Admin session expired, please sign in again');
  return payload;
}

/* -------------------------------------------------------------------------- */
/* Static files                                                                */
/* -------------------------------------------------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(res, pathname) {
  let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (relative === 'admin' || relative === 'admin/') relative = 'admin.html';

  const target = path.resolve(PUBLIC_DIR, relative);
  if (!target.startsWith(PUBLIC_DIR)) throw new HttpError(403, 'Forbidden');

  let filePath = target;
  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch {
    // fall through to the read attempt below
  }

  let content;
  try {
    content = await fs.promises.readFile(filePath);
  } catch {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<h1 style="font-family:sans-serif">404 - not found</h1>');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    'content-length': content.length,
  });
  res.end(content);
}

/* -------------------------------------------------------------------------- */
/* Customer API                                                                */
/* -------------------------------------------------------------------------- */

function bootstrapPayload() {
  return {
    brand: config.brand,
    llm: { live: config.llm.live, model: config.llm.model },
    storage: repo.driverName,
    faqCount: repo.listFaqs().length,
    topics: INTENTS.filter((i) =>
      ['refund_request', 'order_inquiry', 'technical_support', 'billing', 'warranty', 'shipping'].includes(i.id),
    ).map((i) => ({ id: i.id, label: i.label, color: i.color })),
    starters: [
      'Where is my order NW-48213?',
      'I want to return my Aria Pro headphones',
      'My headphones will not pair with my laptop',
      'I was charged twice for the same order',
    ],
  };
}

function publicConversation(conversation, messages) {
  return {
    id: conversation.id,
    sessionKey: conversation.session_key,
    customerName: conversation.customer_name,
    status: conversation.status,
    intent: conversation.primary_intent,
    intentLabel: conversation.primary_intent ? intentLabel(conversation.primary_intent) : null,
    sentiment: conversation.sentiment,
    satisfaction: conversation.satisfaction,
    createdAt: conversation.created_at,
    escalatedAt: conversation.escalated_at,
    escalation: (() => {
      const esc = repo.getEscalationByConversation(conversation.id);
      if (!esc) return null;
      return {
        id: esc.id,
        status: esc.status,
        priority: esc.priority,
        reason: esc.reason,
        createdAt: esc.created_at,
      };
    })(),
    messages: messages.map((m) => ({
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
      createdAt: m.created_at,
    })),
  };
}

async function handleChat(req, res) {
  const ip = clientIp(req);
  const limit = rateLimit(`chat:${ip}`, { max: config.limits.chatPerHourPerIp, windowMs: 60 * 60 * 1000 });
  if (!limit.allowed) {
    throw new HttpError(429, 'You have sent a lot of messages in the last hour. Please try again a little later.');
  }

  const body = await readJson(req);
  const sessionKey = body.sessionKey;
  const text = String(body.text || '').trim();

  if (!isSessionKey(sessionKey)) throw new HttpError(400, 'Invalid session');
  if (!text) throw new HttpError(400, 'Message is empty');
  if (text.length > config.limits.maxMessageChars) {
    throw new HttpError(400, `Message is longer than ${config.limits.maxMessageChars} characters`);
  }

  const conversation = (() => {
    const existing = repo.getConversationBySession(sessionKey);
    if (existing) return existing;
    // Lazily create on the first message so merely opening the page never
    // produces an empty conversation in the operations console.
    return repo.createConversation({
      sessionKey,
      customerName: body.customerName ? String(body.customerName).slice(0, 80) : null,
      channel: body.channel === 'mobile' ? 'mobile' : 'web',
    });
  })();

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const send = (event) => {
    if (closed) return;
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    for await (const event of runTurn({ repo, conversation, text, faqIndex })) {
      send(event);
    }
  } catch (error) {
    console.error('[chat] turn failed:', error);
    send({ type: 'error', message: 'Something went wrong on our side. Please try again.' });
  } finally {
    if (!closed) res.end();
  }
}

/* -------------------------------------------------------------------------- */
/* Admin API                                                                   */
/* -------------------------------------------------------------------------- */

function escalationQueue() {
  const conversations = new Map(repo.allConversations().map((c) => [c.id, c]));
  return repo
    .allEscalations()
    .filter((e) => e.status === 'queued' || e.status === 'in_progress')
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((e) => {
      const conv = conversations.get(e.conversation_id);
      return {
        id: e.id,
        conversationId: e.conversation_id,
        customerName: conv?.customer_name || 'Anonymous visitor',
        reason: e.reason,
        triggerCode: e.trigger_code,
        priority: e.priority,
        status: e.status,
        assignedTo: e.assigned_to,
        createdAt: e.created_at,
        ageMinutes: Math.round((Date.now() - new Date(e.created_at).getTime()) / 60000),
      };
    });
}

async function handleAdmin(req, res, url, pathname) {
  /* --- login is the only unauthenticated admin route --------------------- */
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const ip = clientIp(req);
    const attempt = rateLimit(`login:${ip}`, {
      max: config.limits.loginAttemptsPer10Min,
      windowMs: 10 * 60 * 1000,
    });
    if (!attempt.allowed) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');

    const body = await readJson(req);
    if (!checkPasscode(body.passcode)) throw new HttpError(401, 'Incorrect passcode');

    const token = signAdminToken();
    const maxAge = Math.floor(config.admin.tokenTtlMs / 1000);
    res.setHeader(
      'set-cookie',
      `${ADMIN_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${
        isSecureRequest(req) ? '; Secure' : ''
      }`,
    );
    return json(res, 200, { ok: true, expiresInMs: config.admin.tokenTtlMs });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    res.setHeader('set-cookie', `${ADMIN_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
    return json(res, 200, { ok: true });
  }

  requireAdmin(req);

  if (pathname === '/api/admin/session') {
    return json(res, 200, { authenticated: true });
  }

  if (pathname === '/api/admin/overview') {
    const days = Math.min(90, Math.max(7, Number(url.searchParams.get('days')) || 14));
    const analytics = buildAnalytics(repo, { days });
    return json(res, 200, {
      ...analytics,
      recent: queryConversations(repo, { pageSize: 6 }).rows,
      queue: escalationQueue(),
      generatedAt: new Date().toISOString(),
    });
  }

  if (pathname === '/api/admin/conversations' && req.method === 'GET') {
    return json(
      res,
      200,
      queryConversations(repo, {
        status: url.searchParams.get('status') || 'all',
        intent: url.searchParams.get('intent') || 'all',
        q: url.searchParams.get('q') || '',
        page: Number(url.searchParams.get('page')) || 1,
        pageSize: Number(url.searchParams.get('pageSize')) || 12,
      }),
    );
  }

  const detailMatch = pathname.match(/^\/api\/admin\/conversations\/([a-zA-Z0-9-]+)$/);
  if (detailMatch && req.method === 'GET') {
    const detail = conversationDetail(repo, detailMatch[1]);
    if (!detail) throw new HttpError(404, 'Conversation not found');
    return json(res, 200, detail);
  }

  const escMatch = pathname.match(/^\/api\/admin\/escalations\/([A-Za-z0-9-]+)$/);
  if (escMatch && (req.method === 'PATCH' || req.method === 'POST')) {
    const body = await readJson(req);
    const escalation = repo.getEscalation(escMatch[1]);
    if (!escalation) throw new HttpError(404, 'Escalation not found');

    const patch = {};
    if (['queued', 'in_progress', 'resolved'].includes(body.status)) patch.status = body.status;
    if (typeof body.assignedTo === 'string') patch.assigned_to = body.assignedTo || null;
    if (typeof body.notes === 'string') patch.notes = body.notes.slice(0, 2000);
    if (patch.status === 'resolved') patch.resolved_at = new Date().toISOString();

    const updated = repo.updateEscalation(escalation.id, patch);

    if (patch.status === 'resolved') {
      repo.updateConversation(escalation.conversation_id, {
        status: 'resolved',
        resolved_at: patch.resolved_at,
      });
    } else if (patch.status === 'in_progress') {
      repo.updateConversation(escalation.conversation_id, { status: 'escalated' });
    }

    return json(res, 200, updated);
  }

  if (pathname === '/api/admin/faqs' && req.method === 'GET') {
    return json(res, 200, {
      faqs: repo.listFaqs().map((faq) => ({
        ...faq,
        keywords: (() => {
          try {
            return JSON.parse(faq.keywords || '[]');
          } catch {
            return [];
          }
        })(),
      })),
    });
  }

  if (pathname === '/api/admin/faqs' && req.method === 'POST') {
    const body = await readJson(req);
    if (!body.question || !body.answer) throw new HttpError(400, 'Question and answer are required');
    const faq = repo.createFaq({
      category: body.category,
      question: String(body.question).slice(0, 300),
      answer: String(body.answer).slice(0, 4000),
      keywords: Array.isArray(body.keywords) ? body.keywords : String(body.keywords || '').split(',').map((s) => s.trim()).filter(Boolean),
      priority: Number(body.priority) || 50,
    });
    refreshIndex();
    return json(res, 201, faq);
  }

  const faqMatch = pathname.match(/^\/api\/admin\/faqs\/([a-zA-Z0-9-]+)$/);
  if (faqMatch && req.method === 'PATCH') {
    const body = await readJson(req);
    const patch = {};
    for (const key of ['category', 'question', 'answer']) {
      if (typeof body[key] === 'string') patch[key] = body[key].slice(0, 4000);
    }
    if (Array.isArray(body.keywords)) patch.keywords = body.keywords;
    if (body.priority !== undefined) patch.priority = Number(body.priority) || 50;
    const updated = repo.updateFaq(faqMatch[1], patch);
    if (!updated) throw new HttpError(404, 'Article not found');
    refreshIndex();
    return json(res, 200, updated);
  }

  if (faqMatch && req.method === 'DELETE') {
    const removed = repo.deleteFaq(faqMatch[1]);
    refreshIndex();
    return json(res, 200, { removed });
  }

  throw new HttpError(404, 'Unknown admin endpoint');
}

/* -------------------------------------------------------------------------- */
/* Router                                                                      */
/* -------------------------------------------------------------------------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('x-frame-options', 'SAMEORIGIN');

  try {
    if (pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        storage: repo.driverName,
        llm: config.llm.live ? 'configured' : 'offline',
        uptimeSeconds: Math.round(process.uptime()),
      });
    }

    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      return json(res, 200, bootstrapPayload());
    }

    if (pathname.startsWith('/api/admin')) {
      return await handleAdmin(req, res, url, pathname);
    }

    if (pathname === '/api/conversations' && req.method === 'POST') {
      const body = await readJson(req);
      let conversation = isSessionKey(body.sessionKey)
        ? repo.getConversationBySession(body.sessionKey)
        : null;

      if (!conversation) {
        conversation = repo.createConversation({
          sessionKey: isSessionKey(body.sessionKey) ? body.sessionKey : randomUUID(),
          customerName: body.customerName ? String(body.customerName).slice(0, 80) : null,
          customerEmail: body.customerEmail ? String(body.customerEmail).slice(0, 160) : null,
          channel: body.channel === 'mobile' ? 'mobile' : 'web',
        });
      }

      return json(res, 200, publicConversation(conversation, repo.listMessages(conversation.id)));
    }

    const sessionMatch = pathname.match(/^\/api\/conversations\/([a-zA-Z0-9-]{8,64})(\/[a-z]+)?$/);
    if (sessionMatch) {
      const [, sessionKey, action] = sessionMatch;
      const conversation = repo.getConversationBySession(sessionKey);
      if (!conversation) throw new HttpError(404, 'Conversation not found');

      if (!action && req.method === 'GET') {
        return json(res, 200, publicConversation(conversation, repo.listMessages(conversation.id)));
      }

      if (action === '/feedback' && req.method === 'POST') {
        const body = await readJson(req);
        const rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
          throw new HttpError(400, 'Rating must be 1-5');
        }
        const updated = repo.updateConversation(conversation.id, {
          satisfaction: rating,
          feedback: body.comment ? String(body.comment).slice(0, 1000) : null,
        });

        // A poor score on an otherwise automated conversation is worth a human look.
        let escalation = repo.getEscalationByConversation(conversation.id);
        if (rating <= 2 && !escalation) {
          escalation = repo.createEscalation({
            conversationId: conversation.id,
            reason: `Low satisfaction score (${rating}/5) after an automated conversation.`,
            triggerCode: 'low_csat',
            priority: 'high',
          });
          repo.updateConversation(conversation.id, {
            status: 'escalated',
            escalated_at: new Date().toISOString(),
          });
        }

        return json(res, 200, {
          conversation: publicConversation(
            repo.getConversation(conversation.id),
            repo.listMessages(conversation.id),
          ),
          escalation,
        });
      }

      if (action === '/escalate' && req.method === 'POST') {
        let escalation = repo.getEscalationByConversation(conversation.id);
        if (!escalation) {
          escalation = repo.createEscalation({
            conversationId: conversation.id,
            reason: 'Customer requested a human specialist from the chat header.',
            triggerCode: 'human_requested',
            priority: 'high',
          });
          repo.addMessage({
            conversationId: conversation.id,
            role: 'assistant',
            content:
              'I am bringing in a human specialist now. Your conversation, order references and the reason for the handoff are attached, so you will not have to explain it twice. Typical response time is under 15 minutes during business hours.',
            intent: 'human_handoff',
            confidence: 0.99,
            sources: [{ id: 'faq-human-agent', question: 'Can I talk to a human?', relevance: 1 }],
            latencyMs: 0,
          });
        }
        repo.updateConversation(conversation.id, {
          status: 'escalated',
          escalated_at: conversation.escalated_at || new Date().toISOString(),
        });
        return json(res, 200, {
          conversation: publicConversation(
            repo.getConversation(conversation.id),
            repo.listMessages(conversation.id),
          ),
          escalation,
        });
      }

      if (action === '/resolve' && req.method === 'POST') {
        repo.updateConversation(conversation.id, {
          status: 'resolved',
          resolved_at: new Date().toISOString(),
        });
        return json(res, 200, {
          conversation: publicConversation(
            repo.getConversation(conversation.id),
            repo.listMessages(conversation.id),
          ),
        });
      }
    }

    if (pathname === '/api/chat' && req.method === 'POST') {
      return await handleChat(req, res);
    }

    if (pathname.startsWith('/api/')) throw new HttpError(404, 'Unknown endpoint');

    return await serveStatic(res, pathname);
  } catch (error) {
    if (res.headersSent) {
      try {
        res.end();
      } catch {
        /* already closed */
      }
      return;
    }
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error('[server]', error);
    json(res, status, { error: error.message || 'Internal error' });
  }
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`\n  AI Customer Service Agent`);
  console.log(`  http://localhost:${config.port}        (customer chat)`);
  console.log(`  http://localhost:${config.port}/admin  (operations console)`);
  console.log(`  storage: ${repo.driverName}   llm: ${config.llm.live ? config.llm.model : 'offline rule engine'}\n`);
});

process.on('unhandledRejection', (error) => console.error('[server] unhandled rejection:', error));
