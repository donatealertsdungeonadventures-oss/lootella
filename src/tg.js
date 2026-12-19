import crypto from 'node:crypto';
import { config } from './env.js';

const API = `https://api.telegram.org/bot${config.botToken}`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function tg(method, payload = {}, { retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${API}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) return data.result;
      if (data.error_code === 429) {
        await sleep((data.parameters?.retry_after || 2) * 1000);
        continue;
      }
      if (data.error_code === 400 && /not modified|message is not modified/i.test(data.description || '')) {
        return null;
      }
      console.error(`[tg] ${method}:`, data.description || data.error_code);
      return null;
    } catch (err) {
      if (attempt === retries) {
        console.error(`[tg] ${method} network:`, err.message);
        return null;
      }
      await sleep(1200);
    }
  }
  return null;
}

export const sendMessage = (chat_id, text, extra = {}) =>
  tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });

export const editMessage = (chat_id, message_id, text, extra = {}) =>
  tg('editMessageText', { chat_id, message_id, text, parse_mode: 'HTML', ...extra });

export const answerCb = (id, text = '', alert = false) =>
  tg('answerCallbackQuery', { callback_query_id: id, text, show_alert: alert });

export const getMe = () => tg('getMe');

export const setMyCommands = (commands) => tg('setMyCommands', { commands });

export const webAppButton = (text, path = '/') => {
  const url = `${config.publicUrl}${path}`;
  return config.isHttps ? { text, web_app: { url } } : { text, callback_data: 'openapp' };
};

export const appKeyboard = () =>
  config.isHttps
    ? { inline_keyboard: [[{ text: '🚀 Открыть Lootella', web_app: { url: config.publicUrl } }]] }
    : { inline_keyboard: [[{ text: '🚀 Открыть Lootella', callback_data: 'openapp' }]] };

/** Валидация initData из Telegram WebApp. */
export function verifyInitData(initData, botToken, maxAgeSec = 86400) {
  if (!initData) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    const pairs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
    const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const check = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
    const a = Buffer.from(check);
    const b = Buffer.from(String(hash).toLowerCase());
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const authDate = Number(params.get('auth_date') || 0);
    const now = Date.now() / 1000;
    if (!authDate || authDate > now + 300) return null;
    if (maxAgeSec && now - authDate > maxAgeSec) return null;
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !/^\d+$/.test(String(user.id || ''))) return null;
    return { user, authDate, startParam: params.get('start_param') || '' };
  } catch {
    return null;
  }
}
