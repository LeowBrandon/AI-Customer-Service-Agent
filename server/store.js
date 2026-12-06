import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { seedFaqs, seedDemoConversations } from './seed-data.js';

/**
 * Schema is declared once and consumed by both storage drivers, so the SQLite
 * and the portable JSON backend can never drift apart.
 */
const SCHEMA = {
  conversations: [
    ['id', 'TEXT PRIMARY KEY'],
    ['session_key', 'TEXT'],
    ['customer_name', 'TEXT'],
    ['customer_email', 'TEXT'],
    ['channel', 'TEXT'],
    ['status', 'TEXT'],
    ['primary_intent', 'TEXT'],
    ['sentiment', 'TEXT'],
    ['priority', 'TEXT'],
    ['satisfaction', 'INTEGER'],
    ['feedback', 'TEXT'],
    ['message_count', 'INTEGER'],
    ['escalated_at', 'TEXT'],
    ['resolved_at', 'TEXT'],
    ['created_at', 'TEXT'],
    ['updated_at', 'TEXT'],
  ],
  messages: [
    ['id', 'TEXT PRIMARY KEY'],
    ['conversation_id', 'TEXT'],
    ['role', 'TEXT'],
    ['content', 'TEXT'],
    ['intent', 'TEXT'],
    ['confidence', 'REAL'],
    ['sentiment', 'TEXT'],
    ['sources', 'TEXT'],
    ['latency_ms', 'INTEGER'],
    ['tokens', 'INTEGER'],
    ['created_at', 'TEXT'],
  ],
  escalations: [
    ['id', 'TEXT PRIMARY KEY'],
    ['conversation_id', 'TEXT'],
    ['reason', 'TEXT'],
    ['trigger_code', 'TEXT'],
    ['priority', 'TEXT'],
    ['status', 'TEXT'],
    ['assigned_to', 'TEXT'],
    ['notes', 'TEXT'],
    ['created_at', 'TEXT'],
    ['resolved_at', 'TEXT'],
  ],
  faqs: [
    ['id', 'TEXT PRIMARY KEY'],
    ['category', 'TEXT'],
    ['question', 'TEXT'],
    ['answer', 'TEXT'],
    ['keywords', 'TEXT'],
    ['priority', 'INTEGER'],
    ['created_at', 'TEXT'],
    ['updated_at', 'TEXT'],
  ],
};

export const TABLES = Object.keys(SCHEMA);
const COLUMNS = Object.fromEntries(
  Object.entries(SCHEMA).map(([table, defs]) => [table, defs.map(([name]) => name)]),
);

const nowIso = () => new Date().toISOString();

/* -------------------------------------------------------------------------- */
/* Driver: portable JSON file store                                            */
/* -------------------------------------------------------------------------- */

class JsonDriver {
  constructor(file) {
    this.file = file;
    this.data = Object.fromEntries(TABLES.map((t) => [t, []]));
    this.writeChain = Promise.resolve();
  }

  init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        for (const table of TABLES) {
          if (Array.isArray(parsed[table])) this.data[table] = parsed[table];
        }
      } catch (error) {
        console.error('[store] corrupt JSON store, starting empty:', error.message);
      }
    }
    return this;
  }

  all(table) {
    return this.data[table].map((row) => ({ ...row }));
  }

  get(table, id) {
    const row = this.data[table].find((r) => r.id === id);
    return row ? { ...row } : null;
  }

  insert(table, row) {
    this.data[table].push({ ...row });
    this.persist();
    return { ...row };
  }

  update(table, id, patch) {
    const row = this.data[table].find((r) => r.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    this.persist();
    return { ...row };
  }

  delete(table, id) {
    const index = this.data[table].findIndex((r) => r.id === id);
    if (index === -1) return false;
    this.data[table].splice(index, 1);
    this.persist();
    return true;
  }

  persist() {
    const snapshot = JSON.stringify(this.data);
    this.writeChain = this.writeChain
      .then(async () => {
        const tmp = `${this.file}.tmp`;
        await fs.promises.writeFile(tmp, snapshot, 'utf8');
        await fs.promises.rename(tmp, this.file);
      })
      .catch((error) => console.error('[store] persist failed:', error.message));
    return this.writeChain;
  }
}

/* -------------------------------------------------------------------------- */
/* Driver: SQLite (node:sqlite, Node >= 22.5)                                  */
/* -------------------------------------------------------------------------- */

class SqliteDriver {
  constructor(file, DatabaseSync) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
  }

  init() {
    this.db.exec('PRAGMA journal_mode = WAL');
    for (const [table, defs] of Object.entries(SCHEMA)) {
      this.db.exec(`CREATE TABLE IF NOT EXISTS ${table} (${defs.map(([n, t]) => `${n} ${t}`).join(', ')})`);
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_conversations_created ON conversations (created_at)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_escalations_status ON escalations (status)');
    return this;
  }

  all(table) {
    return this.db.prepare(`SELECT * FROM ${table}`).all().map((row) => ({ ...row }));
  }

  get(table, id) {
    const row = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    return row ? { ...row } : null;
  }

  insert(table, row) {
    const cols = COLUMNS[table].filter((c) => row[c] !== undefined);
    const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    this.db.prepare(sql).run(...cols.map((c) => row[c]));
    return { ...row };
  }

  update(table, id, patch) {
    const cols = COLUMNS[table].filter((c) => patch[c] !== undefined && c !== 'id');
    if (cols.length) {
      const sql = `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`;
      this.db.prepare(sql).run(...cols.map((c) => patch[c]), id);
    }
    return this.get(table, id);
  }

  delete(table, id) {
    const result = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    return result.changes > 0;
  }
}

/* -------------------------------------------------------------------------- */
/* Repository - business level access, driver agnostic                         */
/* -------------------------------------------------------------------------- */

const byNewest = (a, b) => String(b.created_at).localeCompare(String(a.created_at));

export class Repository {
  constructor(driver, driverName) {
    this.driver = driver;
    this.driverName = driverName;
    this.ready = false;
  }

  /* ---------------------------- seeding ---------------------------------- */

  async ensureSeed() {
    if (this.driver.all('faqs').length === 0) {
      for (const faq of seedFaqs()) this.driver.insert('faqs', faq);
      console.log('[store] seeded FAQ knowledge base');
    }
    if (this.driver.all('conversations').length === 0) {
      const { conversations, messages, escalations } = seedDemoConversations();
      for (const row of conversations) this.driver.insert('conversations', row);
      for (const row of messages) this.driver.insert('messages', row);
      for (const row of escalations) this.driver.insert('escalations', row);
      console.log('[store] seeded demo conversations');
    }
    this.ready = true;
  }

  /* ------------------------------ FAQs ----------------------------------- */

  listFaqs() {
    return this.driver.all('faqs').sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }

  getFaq(id) {
    return this.driver.get('faqs', id);
  }

  createFaq({ category, question, answer, keywords = [], priority = 50 }) {
    const stamp = nowIso();
    return this.driver.insert('faqs', {
      id: `faq-${randomUUID().slice(0, 8)}`,
      category: category || 'General',
      question,
      answer,
      keywords: JSON.stringify(keywords),
      priority,
      created_at: stamp,
      updated_at: stamp,
    });
  }

  updateFaq(id, patch) {
    const clean = { ...patch, updated_at: nowIso() };
    if (Array.isArray(clean.keywords)) clean.keywords = JSON.stringify(clean.keywords);
    return this.driver.update('faqs', id, clean);
  }

  deleteFaq(id) {
    return this.driver.delete('faqs', id);
  }

  /* -------------------------- conversations ------------------------------ */

  createConversation({ sessionKey, customerName = null, customerEmail = null, channel = 'web' }) {
    const stamp = nowIso();
    const row = {
      id: randomUUID(),
      session_key: sessionKey,
      customer_name: customerName,
      customer_email: customerEmail,
      channel,
      status: 'active',
      primary_intent: null,
      sentiment: 'neutral',
      priority: 'normal',
      satisfaction: null,
      feedback: null,
      message_count: 0,
      escalated_at: null,
      resolved_at: null,
      created_at: stamp,
      updated_at: stamp,
    };
    return this.driver.insert('conversations', row);
  }

  getConversationBySession(sessionKey) {
    return this.driver.all('conversations').find((c) => c.session_key === sessionKey) || null;
  }

  getConversation(id) {
    return this.driver.get('conversations', id);
  }

  updateConversation(id, patch) {
    return this.driver.update('conversations', id, { ...patch, updated_at: nowIso() });
  }

  allConversations() {
    return this.driver.all('conversations');
  }

  /* ----------------------------- messages -------------------------------- */

  addMessage({
    conversationId,
    role,
    content,
    intent = null,
    confidence = null,
    sentiment = null,
    sources = null,
    latencyMs = null,
    tokens = null,
    createdAt = null,
  }) {
    const row = {
      id: randomUUID(),
      conversation_id: conversationId,
      role,
      content,
      intent,
      confidence,
      sentiment,
      sources: sources ? JSON.stringify(sources) : null,
      latency_ms: latencyMs,
      tokens,
      created_at: createdAt || nowIso(),
    };
    this.driver.insert('messages', row);
    const conv = this.getConversation(conversationId);
    if (conv) {
      this.updateConversation(conversationId, {
        message_count: (conv.message_count || 0) + 1,
        updated_at: row.created_at,
      });
    }
    return row;
  }

  listMessages(conversationId) {
    return this.driver
      .all('messages')
      .filter((m) => m.conversation_id === conversationId)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  }

  allMessages() {
    return this.driver.all('messages');
  }

  /* ---------------------------- escalations ------------------------------ */

  createEscalation({ conversationId, reason, triggerCode, priority = 'normal' }) {
    const count = this.driver.all('escalations').length;
    const row = {
      id: `ESC-${1001 + count}`,
      conversation_id: conversationId,
      reason,
      trigger_code: triggerCode,
      priority,
      status: 'queued',
      assigned_to: null,
      notes: null,
      created_at: nowIso(),
      resolved_at: null,
    };
    return this.driver.insert('escalations', row);
  }

  getEscalation(id) {
    return this.driver.get('escalations', id);
  }

  getEscalationByConversation(conversationId) {
    return (
      this.driver
        .all('escalations')
        .filter((e) => e.conversation_id === conversationId)
        .sort(byNewest)[0] || null
    );
  }

  allEscalations() {
    return this.driver.all('escalations');
  }

  updateEscalation(id, patch) {
    return this.driver.update('escalations', id, patch);
  }

  /* ----------------------------- analytics ------------------------------- */

  stats() {
    return {
      driver: this.driverName,
      conversations: this.driver.all('conversations').length,
      messages: this.driver.all('messages').length,
      faqs: this.driver.all('faqs').length,
      escalations: this.driver.all('escalations').length,
    };
  }
}

/* -------------------------------------------------------------------------- */

export async function createRepository({ dataDir, driver = 'auto' }) {
  fs.mkdirSync(dataDir, { recursive: true });
  let instance;
  let name = 'json';

  const useSqlite = driver === 'sqlite' || driver === 'auto';
  if (useSqlite) {
    try {
      const { DatabaseSync } = await import('node:sqlite');
      instance = new SqliteDriver(path.join(dataDir, 'support.db'), DatabaseSync);
      name = 'sqlite';
    } catch (error) {
      if (driver === 'sqlite') {
        throw new Error(`SQLite requested but unavailable: ${error.message}`);
      }
      console.warn('[store] node:sqlite unavailable, falling back to JSON store');
    }
  }

  if (!instance) {
    instance = new JsonDriver(path.join(dataDir, 'support.json'));
    name = 'json';
  }

  instance.init();
  const repo = new Repository(instance, name);
  await repo.ensureSeed();
  console.log(`[store] ready (${name}) at ${dataDir}`);
  return repo;
}

export { nowIso };
