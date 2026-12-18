import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Мини-парсер .env — без зависимостей. */
function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

const port = Number(process.env.PORT || 8080);
const envPublicUrl = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
const publicUrl = envPublicUrl || renderUrl || `http://localhost:${port}`;

export const config = {
  root: ROOT,
  port,
  publicUrl,
  isHttps: publicUrl.startsWith('https://'),
  explicitPublicUrl: envPublicUrl,
  autoTunnel: process.env.AUTO_TUNNEL !== '0' && !envPublicUrl && !renderUrl,
  botToken: (process.env.BOT_TOKEN || '').trim(),
  giftReceiver: (process.env.GIFT_RECEIVER || 'senpsio0').replace(/^@/, ''),
  allowDev: process.env.ALLOW_DEV === '1',
  adminIds: (process.env.ADMIN_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => /^\d+$/.test(s)),
  adminNames: (process.env.ADMIN_IDS || '')
    .split(',')
    .map((s) => s.trim().replace(/^@/, '').toLowerCase())
    .filter((s) => s && !/^\d+$/.test(s)),
  dataDir: path.join(ROOT, 'data'),
  publicDir: path.join(ROOT, 'public'),
  redisUrl: (process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || '').trim().replace(/\/+$/, ''),
  redisToken: (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || '').trim(),
  apiBase: '/api'
};

export const hasRealToken = /^\d+:[\w-]{30,}$/.test(config.botToken);
