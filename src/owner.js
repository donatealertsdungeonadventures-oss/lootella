import crypto from 'node:crypto';
import { config } from './env.js';

/** Подпись ссылки входа владельца в чужой аккаунт. */
export function ownerSign(id, exp) {
  return crypto
    .createHmac('sha256', config.botToken)
    .update(`as:${id}:${exp}`)
    .digest('hex')
    .slice(0, 24);
}

/** Подписанная ссылка на мини-апп с входом в аккаунт id. */
export function ownerUrl(id, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const exp = Date.now() + ttlMs;
  const base = String(config.publicUrl || '').replace(/\/+$/, '');
  return `${base}/?as=${encodeURIComponent(id)}&exp=${exp}&k=${ownerSign(id, exp)}`;
}
