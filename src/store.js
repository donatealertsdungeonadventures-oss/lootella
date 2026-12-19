import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './env.js';

fs.mkdirSync(config.dataDir, { recursive: true });

const DB_FILE = path.join(config.dataDir, 'db.json');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function uid(n = 4) {
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}

/** Уникальный пароль пользователя — «как токен бота», вместо ID. */
export function makePassword() {
  return `HG-${uid(4)}-${uid(4)}`;
}

/** Админ по числовому ID; @username — только если числовых ID нет вовсе. */
function configuredAdmin(id, username) {
  if (config.adminIds.includes(String(id))) return true;
  if (config.adminIds.length) return false;
  return config.adminNames.includes(String(username || '').toLowerCase());
}

export function newUser(tg) {
  const now = Date.now();
  return {
    id: String(tg.id),
    password: makePassword(),
    username: tg.username || '',
    firstName: tg.first_name || 'Игрок',
    lastName: tg.last_name || '',
    photo: tg.photo_url || '',
    balance: 0,
    createdAt: now,
    lastSeen: now,
    banned: false,
    admin: configuredAdmin(tg.id, tg.username),
    stats: {
      cases: 0,
      upgrades: 0,
      upgradesWon: 0,
      wagered: 0,
      won: 0,
      bestWin: 0,
      deposits: 0,
      deposited: 0,
      withdrawn: 0,
      promoUsed: 0,
      dailyStreak: 0,
      dailyLast: 0,
      maxWinStreak: 0
    },
    netProfit: 0,
    lossStreak: 0,
    winStreak: 0,
    bonusClaimed: false,
    depositTiers: [],
    ref: { by: null, credited: 0, pending: 0, reward: 0 },
    freeGift: { unlocked: false, claimed: false },
    inventory: [],
    quests: { day: '', cases: 0, upgrades: 0, wins: 0, deposit: 0, claimed: [] },
    ach: [],
    level: 1,
    cashback: { pool: 0, last: 0 },
    wheel: { freeLast: 0, last: 0 },
    flags: {}
  };
}

const DEFAULTS = {
  version: 1,
  users: {},
  promos: {},
  promoUses: {},
  deposits: [],
  withdrawals: [],
  feed: [],
  logs: [],
  seq: { deposit: 1, withdrawal: 1, feed: 1, log: 1 },
  settings: {
    winRate: 0.33,
    houseEdge: 0.26,
    pity: 6,
    newbieBoost: 0.12,
    rigging: 1,
    jackpotChance: 0.004,
    fakeFeed: true,
    maintenance: false,
    minDeposit: 25,
    minWithdraw: 250,
    refRequired: 5,
    refCap: 4,
    welcomeBonus: 15,
    dailyBase: 5,
    refReward: 5,
    upgraderMax: 50,
    depositBonus: true,
    channels: []
  }
};

let db = null;
let saveTimer = null;
let dirty = false;

const REMOTE = !!(config.redisUrl && config.redisToken);
const DB_KEY = 'lootella:db';

async function redis(cmd, body) {
  const res = await fetch(`${config.redisUrl}/${cmd}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${config.redisToken}`, 'content-type': 'text/plain' },
    body
  });
  const data = await res.json();
  return data.result;
}

function migrate(data) {
  const base = structuredClone(DEFAULTS);
  const out = { ...base, ...data };
  out.settings = { ...base.settings, ...(data.settings || {}) };
  out.seq = { ...base.seq, ...(data.seq || {}) };
  for (const key of ['users', 'promos', 'promoUses']) out[key] = out[key] || {};
  for (const key of ['deposits', 'withdrawals', 'feed', 'logs']) out[key] = Array.isArray(out[key]) ? out[key] : [];
  return out;
}

export function loadDb() {
  if (db) return db;
  try {
    if (fs.existsSync(DB_FILE)) {
      db = migrate(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
    } else {
      db = structuredClone(DEFAULTS);
    }
  } catch (err) {
    console.error('[db] не смог прочитать db.json, стартую с пустой базы:', err.message);
    db = structuredClone(DEFAULTS);
  }
  return db;
}

// На хостинге база живёт в Upstash Redis: файловая система там стирается при рестарте.
if (REMOTE) {
  try {
    const raw = await redis(`get/${DB_KEY}`);
    db = raw ? migrate(JSON.parse(raw)) : migrate(structuredClone(DEFAULTS));
    if (!raw) await redis(`set/${DB_KEY}`, JSON.stringify(db));
    console.log('[db] Upstash подключён');
  } catch (err) {
    console.error('[db] Upstash недоступен, стартую с локальной базы:', err.message);
  }
}

export const getDb = () => loadDb();
export const dbDirty = () => dirty;

/** Атомарная запись: temp + rename, чтобы база не побилась при падении. */
export function saveNow() {
  dirty = false;
  clearTimeout(saveTimer);
  if (REMOTE) {
    const payload = JSON.stringify(db);
    redis(`set/${DB_KEY}`, payload).catch((err) => console.error('[db] Upstash save:', err.message));
    return;
  }
  const tmp = `${DB_FILE}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[db] ошибка записи:', err.message);
  }
}

export function save() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

process.on('exit', () => {
  if (dirty) saveNow();
});
process.on('SIGINT', () => {
  saveNow();
  process.exit(0);
});

export function nextId(kind) {
  const d = getDb();
  d.seq[kind] = (d.seq[kind] || 1) + 1;
  return d.seq[kind] - 1;
}

export function findUserByPassword(password) {
  const d = getDb();
  const p = String(password || '').toUpperCase();
  const u = Object.values(d.users).find((x) => x.password.toUpperCase() === p) || null;
  return u ? ensureUser(u) : null;
}

export function getUser(id) {
  const d = getDb();
  const key = String(id);
  const u = Object.hasOwn(d.users, key) ? d.users[key] : null;
  return u ? ensureUser(u) : null;
}

/** Досоздаёт поля у старых аккаунтов. */
export function ensureUser(u) {
  if (!u) return u;
  if (!u.quests) u.quests = { day: '', cases: 0, upgrades: 0, wins: 0, deposit: 0, claimed: [] };
  if (!Array.isArray(u.ach)) u.ach = [];
  if (u.level == null) u.level = 1;
  if (!u.cashback) u.cashback = { pool: 0, last: 0 };
  if (!u.wheel) u.wheel = { freeLast: 0, last: 0 };
  return u;
}

export function upsertTelegramUser(tg) {
  const d = getDb();
  const id = String(tg.id);
  let user = Object.hasOwn(d.users, id) ? d.users[id] : null;
  if (!user) {
    user = newUser(tg);
    d.users[id] = user;
    save();
    return { user, isNew: true };
  }
  let changed = false;
  for (const [from, to] of [
    ['username', tg.username || ''],
    ['firstName', tg.first_name || user.firstName],
    ['lastName', tg.last_name || ''],
    ['photo', tg.photo_url || user.photo]
  ]) {
    if (user[from] !== to) {
      user[from] = to;
      changed = true;
    }
  }
  user.lastSeen = Date.now();
  ensureUser(user);
  if (changed) save();
  return { user, isNew: false };
}

export function log(text) {
  const d = getDb();
  d.logs.unshift({ id: nextId('log'), ts: Date.now(), text });
  if (d.logs.length > 500) d.logs.length = 500;
  save();
}

export function isAdmin(user) {
  if (!user) return false;
  if (user._ownerView) return true;
  return !!user.admin || configuredAdmin(user.id, user.username);
}

/** Админы и dev-аккаунты не светятся в топах, ленте и онлайне. */
export function isHiddenUser(user) {
  if (!user) return false;
  if (user.hidden) return true;
  if (isAdmin(user)) return true;
  return /^dev/i.test(String(user.id || '')) || /^dev/i.test(String(user.username || ''));
}

export function displayName(u) {
  if (!u) return 'Игрок';
  if (u.username) return `@${u.username}`;
  const clean = String(u.firstName || '')
    .replace(/[\u200b-\u200f\u2060-\u2064\ufeff]/g, '')
    .trim();
  if (clean) return clean;
  const tail = String(u.id || '').replace(/\D/g, '').slice(-4);
  return tail ? `Игрок ${tail}` : 'Игрок';
}
