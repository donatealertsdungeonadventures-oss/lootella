import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './env.js';
import { getDb, save, loadDb, saveNow, dbDirty } from './store.js';
import { makeFakeFeedEntry } from './game.js';
import { handleApi } from './api.js';
import { startBot, botState } from './bot.js';
import { avatarDir } from './avatars.js';
import { ensureAvatars } from './avatars.js';
import { syncStoredPrices, reloadPrices } from './cases.js';
import { refreshPrices } from './prices.js';
import { startTunnel } from './tunnel.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        req.destroy();
        resolve({});
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: https://t.me https://telegram.org",
  "media-src 'self'",
  "connect-src 'self' https://telegram.org",
  "font-src 'self' https://fonts.gstatic.com",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://telegram.org https://*.telegram.org"
].join('; ');

const CORS_ORIGIN = (() => {
  try {
    return new URL(config.publicUrl).origin;
  } catch {
    return '';
  }
})();

function setSecurityHeaders(req, res) {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('content-security-policy', CSP);
  if (req.headers['x-forwarded-proto'] === 'https' || config.isHttps) {
    res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
}

function serveStatic(req, res, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('bad request');
    return;
  }
  if (decoded.includes('\0')) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('bad request');
    return;
  }
  let rel = decoded.replace(/^[/\\]+/, '');
  if (rel === '') rel = 'index.html';
  if (rel.includes(':') || /^[a-zA-Z]:/.test(rel)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden');
    return;
  }
  const file = path.resolve(config.publicDir, '.' + path.sep + rel);
  const relFile = path.relative(config.publicDir, file);
  if (
    relFile === '..' ||
    relFile.startsWith('..' + path.sep) ||
    relFile.includes(':' + path.sep) ||
    path.isAbsolute(relFile)
  ) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden');
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA fallback только для маршрутов без расширения
      if (path.extname(rel)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }
      const index = path.join(config.publicDir, 'index.html');
      fs.readFile(index, (e2, buf) => {
        if (e2) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
          return;
        }
        res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' }).end(buf);
      });
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=120';
    res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'cache-control': cache });
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.destroy();
    });
    stream.pipe(res);
  });
}

function serveAvatar(res, name) {
  const safe = path.basename(name);
  const file = path.join(avatarDir(), safe);
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('no avatar');
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const type = ext === '.png' ? 'image/png' : MIME[ext] || 'image/jpeg';
  res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=86400' });
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  setSecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    const headers = {
      'access-control-allow-headers': 'content-type, x-init-data, x-dev-id, x-as-id, x-as-key, x-as-exp, x-ref',
      'access-control-allow-methods': 'GET, POST, OPTIONS'
    };
    if (CORS_ORIGIN) {
      headers['access-control-allow-origin'] = CORS_ORIGIN;
      headers.vary = 'Origin';
    }
    res.writeHead(204, headers);
    return res.end();
  }

  if (url.pathname === '/health' || url.pathname === '/api/health') {
    const d = getDb();
    const body = JSON.stringify({
      ok: true,
      bot: botState.started,
      username: botState.username,
      users: Object.keys(d.users).length,
      uptime: Math.round(process.uptime())
    });
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(body);
  }

  if (url.pathname.startsWith('/avatars/')) {
    return serveAvatar(res, url.pathname.slice('/avatars/'.length));
  }

  if (url.pathname.startsWith('/api')) {
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      // dev-помощник: сохраняет отрендеренную картинку подарка
      if (url.pathname === '/api/dev/asset' && config.allowDev) {
        const m = /^data:image\/png;base64,(.+)$/.exec(body.data || '');
        if (!m) {
          res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: false }));
          return;
        }
        const dir = path.join(config.publicDir, 'assets', ['gifts', 'nft', 'brand'].includes(body.dir) ? body.dir : 'gifts');
        fs.mkdirSync(dir, { recursive: true });
        const buf = Buffer.from(m[1], 'base64');
        const safeName = String(body.name || 'asset').replace(/[^\w.-]/g, '');
        fs.writeFileSync(path.join(dir, `${safeName}.png`), buf);
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, bytes: buf.length }));
        return;
      }
      if (url.pathname === '/api/dev/save-text' && config.allowDev) {
        const file = path.join(config.publicDir, String(body.name || 'saved.txt').replace(/[^\w.\-]/g, ''));
        fs.writeFileSync(file, String(body.text || ''), 'utf8');
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, bytes: (body.text || '').length }));
        return;
      }
      return await handleApi(req, res, url, body);
    } catch (err) {
      console.error('[api]', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Ошибка сервера' }));
      }
      return;
    }
  }

  if (req.method === 'GET') return serveStatic(req, res, url.pathname);
  res.writeHead(405).end('method not allowed');
  } catch (err) {
    console.error('[http]', err);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    if (!res.writableEnded) res.end('Ошибка сервера');
  }
});

/** Фоновая «жизнь»: подкидывает выигрыши в ленту, чтобы онлайн не выглядел пустым. */
function startFeedTicker() {
  const tick = () => {
    const d = getDb();
    if (d.settings.fakeFeed && !d.settings.maintenance) {
      const entry = makeFakeFeedEntry();
      d.feed.unshift(entry);
      if (d.feed.length > 60) d.feed.length = 60;
      save();
    }
    setTimeout(tick, 12000 + Math.random() * 26000);
  };
  setTimeout(tick, 4000);
}

loadDb();

// Безопасность: dev-аккаунты (не числовые Telegram ID) не должны иметь админ-прав.
{
  const d = getDb();
  let cleaned = 0;
  for (const u of Object.values(d.users || {})) {
    if (!/^\d+$/.test(String(u.id || '')) && u.admin) {
      u.admin = false;
      cleaned++;
    }
  }
  if (cleaned) {
    saveNow();
    console.log(`[security] сняты права админа у dev-аккаунтов: ${cleaned}`);
  }
}

const syncedPrices = syncStoredPrices(getDb());
if (syncedPrices) {
  saveNow();
  console.log(`[prices] сохранённые призы пересчитаны по реальным ценам: ${syncedPrices}`);
}

/** Чтобы лента не была пустой на старте. */
function seedFeed() {
  const d = getDb();
  if (d.feed.length >= 5) return;
  for (let i = 0; i < 7; i++) {
    const e = makeFakeFeedEntry();
    e.ts = Date.now() - (i + 1) * 47000;
    d.feed.push(e);
  }
  d.feed.sort((a, b) => b.ts - a.ts);
  save();
}
seedFeed();

let priceRefreshBusy = false;
async function autoRefreshPrices() {
  if (priceRefreshBusy) return;
  priceRefreshBusy = true;
  try {
    const res = await refreshPrices();
    // Перечитываем снимок с диска всегда: так подхватывается и ручной `npm run prices`.
    const info = reloadPrices();
    const synced = syncStoredPrices(getDb());
    if (synced) save();
    if (res.changed || synced) {
      console.log(
        `[prices] автообновление: снимок ${res.data?.date || info.date || '—'}, пересчитано записей: ${synced}`
      );
    }
    if (res.errors.length) {
      console.log(`[prices] часть источников недоступна (используется прошлый снимок): ${res.errors.join('; ')}`);
    }
  } catch (err) {
    console.warn('[prices] ошибка автообновления:', err?.message || err);
  } finally {
    priceRefreshBusy = false;
  }
}

server.listen(config.port, () => {
  console.log(`\n⭐ Lootella server: http://localhost:${config.port}`);
  console.log(`   DEV-вход: ${config.allowDev ? `http://localhost:${config.port}/?dev=1` : 'выключен (ALLOW_DEV=0)'}`);
  console.log(`   Публичный URL: ${config.publicUrl}`);
  console.log(`   Подарки: @${config.giftReceiver}\n`);
  if (config.allowDev && config.isHttps) {
    console.warn('[security] ALLOW_DEV=1 на публичном HTTPS — срочно выключи!');
  }
  if (config.autoTunnel) startTunnel();
  startFeedTicker();
  startBot();
  setTimeout(autoRefreshPrices, 1500);
  setInterval(autoRefreshPrices, 6 * 60 * 60 * 1000);

  const warmAvatars = () => {
    try {
      ensureAvatars(Object.values(getDb().users));
    } catch {}
  };
  setTimeout(warmAvatars, 4000);
  setInterval(warmAvatars, 8 * 60 * 1000);

  // Страховка на хостинге: не терять несохранённые изменения.
  setInterval(() => {
    if (dbDirty()) saveNow();
  }, 15000);

  // Render free засыпает без входящих запросов — пингуем себя.
  if (process.env.RENDER_EXTERNAL_URL) {
    setInterval(() => {
      fetch(`${config.publicUrl}/api/health`).catch(() => {});
    }, 10 * 60 * 1000);
  }
});
