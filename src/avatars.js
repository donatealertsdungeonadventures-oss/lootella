/** Реальные аватарки из Telegram: тянем фото профиля через Bot API и кэшируем локально. */
import fs from 'node:fs';
import path from 'node:path';
import { config } from './env.js';
import { save } from './store.js';
import { tg } from './tg.js';

const DIR = path.join(config.dataDir, 'avatars');
const pending = new Set();
const CHECK_TTL = 6 * 3600 * 1000;

export function avatarDir() {
  fs.mkdirSync(DIR, { recursive: true });
  return DIR;
}

export async function ensureAvatar(user) {
  if (!user || user.photo || pending.has(user.id)) return;
  if (!/^\d+$/.test(String(user.id))) return;
  const now = Date.now();
  if (user.avatarChecked && now - user.avatarChecked < CHECK_TTL) return;
  user.avatarChecked = now;
  pending.add(user.id);
  try {
    const res = await tg('getUserProfilePhotos', { user_id: Number(user.id), limit: 1 });
    const sizes = res?.photos?.[0];
    if (sizes?.length) {
      const best = [...sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const file = await tg('getFile', { file_id: best.file_id });
      if (file?.file_path) {
        const url = `https://api.telegram.org/file/bot${config.botToken}/${file.file_path}`;
        const r = await fetch(url);
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          const dir = avatarDir();
          const ext = (file.file_path.split('.').pop() || 'jpg').toLowerCase();
          const name = `${user.id}.${ext}`;
          fs.writeFileSync(path.join(dir, name), buf);
          user.photo = `/avatars/${name}`;
          save();
        }
      }
    }
  } catch {
    // нет фото / приватность / сеть — просто оставляем плейсхолдер
  } finally {
    pending.delete(user.id);
  }
}

/** Фоновая подгрузка для списков (топ, админка). */
export function ensureAvatars(users) {
  for (const u of users.slice(0, 25)) ensureAvatar(u).catch(() => {});
}
