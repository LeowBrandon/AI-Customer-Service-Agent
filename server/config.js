import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Minimal .env loader - keeps the app dependency free. Values already present in
 * the real environment always win, so a platform-injected variable is never
 * overridden by a stale file.
 */
function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const apiKey = process.env.LLM_API_KEY || process.env.DEEPSEEK_API_KEY || '';

export const config = {
  port: Number(process.env.PORT || 3000),
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || 'data'),
  storeDriver: (process.env.STORE_DRIVER || 'auto').toLowerCase(),
  admin: {
    passcode: process.env.ADMIN_PASSCODE || 'northwind-demo',
    secret: process.env.ADMIN_SECRET || 'dev-only-secret-please-change',
    tokenTtlMs: 8 * 60 * 60 * 1000,
  },
  llm: {
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
    apiKey,
    model: process.env.LLM_MODEL || 'deepseek-chat',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 45000),
    /** true when a key is configured - the UI surfaces this as a status badge. */
    live: Boolean(apiKey),
  },
  brand: {
    company: 'Northwind Audio',
    agentName: 'Ada',
    agentRole: 'AI Support Specialist',
    tagline: 'Answers in seconds. Humans on standby.',
  },
  limits: {
    maxMessageChars: 2000,
    historyTurns: 10,
    chatPerHourPerIp: 60,
    loginAttemptsPer10Min: 8,
  },
};
