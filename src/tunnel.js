/**
 * Автоматический HTTPS-туннель для Mini App (tunnelmole).
 *
 * Включается, когда в .env не задан PUBLIC_URL (и нет RENDER_EXTERNAL_URL):
 * сервер сам поднимает туннель на свой порт, пишет полученный URL в config.publicUrl
 * и периодически проверяет доступность /api/health через публичный адрес.
 * Если туннель умер — пересоздаёт его и обновляет config.publicUrl (новые кнопки
 * в боте сразу получают свежий адрес).
 */
import { config } from './env.js';

let enabled = false;
let starting = null;
let currentUrl = '';
let failures = 0;

const TIMEOUT_MS = 30000;

async function openTunnel() {
  if (starting) return starting;
  starting = (async () => {
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`таймаут ${TIMEOUT_MS / 1000} с`)), TIMEOUT_MS);
      });
      const { tunnelmole } = await import('tunnelmole');
      const url = String(await Promise.race([tunnelmole({ port: config.port }), timeout])).replace(/\/+$/, '');
      if (!/^https?:\/\//.test(url)) throw new Error('tunnelmole вернул некорректный URL');
      currentUrl = url;
      config.publicUrl = url;
      config.isHttps = url.startsWith('https://');
      failures = 0;
      console.log(`[tunnel] публичный URL: ${url}`);
      return url;
    } catch (err) {
      console.error('[tunnel] не удалось поднять туннель:', err?.message || err);
      return '';
    } finally {
      clearTimeout(timer);
      starting = null;
    }
  })();
  return starting;
}

async function probe() {
  if (!currentUrl) {
    if (!starting) openTunnel();
    return;
  }
  try {
    const r = await fetch(`${config.publicUrl}/api/health`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    failures = 0;
  } catch (err) {
    failures++;
    console.warn(`[tunnel] проверка ${failures}/2 не прошла: ${err?.message || err}`);
    if (failures >= 2) {
      failures = 0;
      currentUrl = '';
      console.warn('[tunnel] пересоздаю туннель…');
      openTunnel();
    }
  }
}

/** Запускает туннель (вызывать после server.listen). */
export function startTunnel() {
  if (enabled) return;
  enabled = true;
  openTunnel();
  setInterval(probe, 60000);
}
