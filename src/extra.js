/** Ранги, квесты, достижения, кэшбэк и колесо фортуны. */
import { getDb, save, log, displayName } from './store.js';

export const dayKey = (ts = Date.now()) => new Date(ts).toISOString().slice(0, 10);

/* ---------------- ранги ---------------- */
export const RANKS = [
  { min: 0, name: 'Новичок', icon: 'leaf', bonus: 0 },
  { min: 500, name: 'Любитель', icon: 'dice', bonus: 25 },
  { min: 2000, name: 'Игрок', icon: 'target', bonus: 75 },
  { min: 10000, name: 'Хайроллер', icon: 'gem', bonus: 200 },
  { min: 50000, name: 'Легенда', icon: 'crown', bonus: 500 },
  { min: 200000, name: 'Кит', icon: 'whale', bonus: 1500 }
];

export function rankInfo(user) {
  const wagered = user.stats.wagered || 0;
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (wagered >= RANKS[i].min) idx = i;
  const cur = RANKS[idx];
  const next = RANKS[idx + 1] || null;
  const span = next ? next.min - cur.min : 1;
  return {
    level: idx + 1,
    name: cur.name,
    icon: cur.icon,
    wagered,
    next: next ? { name: next.name, min: next.min, icon: next.icon } : null,
    progress: next ? Math.max(0, Math.min(1, (wagered - cur.min) / span)) : 1,
    toNext: next ? Math.max(0, next.min - wagered) : 0
  };
}

/** Начисляет бонус при переходе на новый ранг. Возвращает апдейт или null. */
export function syncRank(user) {
  const idx = RANKS.reduce((acc, r, i) => (user.stats.wagered >= r.min ? i : acc), 0);
  const target = idx + 1;
  if (user.level == null) user.level = 1;
  if (target <= user.level) return null;
  let bonus = 0;
  const names = [];
  for (let l = user.level + 1; l <= target; l++) {
    bonus += RANKS[l - 1].bonus;
    names.push(RANKS[l - 1].name);
  }
  user.level = target;
  user.balance += bonus;
  if (bonus > 0) log(`Ранг ${displayName(user)}: ${names.join(', ')} (+${bonus}⭐)`);
  return { level: target, rank: RANKS[target - 1].name, bonus };
}

/* ---------------- квесты дня ---------------- */
export const QUEST_DEFS = [
  { id: 'cases', title: 'Открой 5 кейсов', short: 'Кейсы', target: 5, reward: 25, icon: 'gift' },
  { id: 'upgrades', title: 'Сделай 3 апгрейда', short: 'Апгрейды', target: 3, reward: 20, icon: 'bolt' },
  { id: 'wins', title: 'Выиграй 3 раза', short: 'Победы', target: 3, reward: 30, icon: 'trophy' },
  { id: 'deposit', title: 'Пополни на 100 ⭐', short: 'Депозит', target: 100, reward: 50, icon: 'card' }
];

export function ensureQuests(user) {
  const today = dayKey();
  if (!user.quests || user.quests.day !== today) {
    user.quests = { day: today, cases: 0, upgrades: 0, wins: 0, deposit: 0, claimed: [] };
  }
  return user.quests;
}

export function bumpQuest(user, key, amount = 1) {
  const q = ensureQuests(user);
  q[key] = (q[key] || 0) + amount;
}

export function questsInfo(user) {
  const q = ensureQuests(user);
  return QUEST_DEFS.map((d) => {
    const progress = Math.min(d.target, q[d.id] || 0);
    return {
      id: d.id,
      title: d.title,
      icon: d.icon,
      target: d.target,
      progress,
      reward: d.reward,
      done: progress >= d.target,
      claimed: q.claimed.includes(d.id)
    };
  });
}

export function claimQuest(user, id) {
  const q = ensureQuests(user);
  const def = QUEST_DEFS.find((d) => d.id === id);
  if (!def) return { ok: false, error: 'Квест не найден' };
  if (q.claimed.includes(id)) return { ok: false, error: 'Награда уже получена' };
  if ((q[id] || 0) < def.target) return { ok: false, error: 'Квест ещё не выполнен' };
  q.claimed.push(id);
  user.balance += def.reward;
  save();
  return { ok: true, amount: def.reward, balance: user.balance };
}

/* ---------------- достижения ---------------- */
export const ACHIEVEMENTS = [
  { id: 'cases10', title: 'Первые 10 кейсов', icon: 'gift', reward: 25, check: (u) => u.stats.cases >= 10 },
  { id: 'cases100', title: '100 кейсов', icon: 'package', reward: 150, check: (u) => u.stats.cases >= 100 },
  { id: 'cases500', title: '500 кейсов', icon: 'factory', reward: 500, check: (u) => u.stats.cases >= 500 },
  { id: 'up1', title: 'Первый апгрейд', icon: 'bolt', reward: 10, check: (u) => u.stats.upgrades >= 1 },
  { id: 'upWon10', title: '10 удачных апгрейдов', icon: 'target', reward: 100, check: (u) => u.stats.upgradesWon >= 10 },
  { id: 'best1000', title: 'Приз на 1 000 ⭐', icon: 'gem', reward: 100, check: (u) => u.stats.bestWin >= 1000 },
  { id: 'best10000', title: 'Приз на 10 000 ⭐', icon: 'crown', reward: 500, check: (u) => u.stats.bestWin >= 10000 },
  { id: 'wager10000', title: 'Оборот 10 000 ⭐', icon: 'chart', reward: 300, check: (u) => u.stats.wagered >= 10000 },
  { id: 'wager100000', title: 'Оборот 100 000 ⭐', icon: 'rocket', reward: 1000, check: (u) => u.stats.wagered >= 100000 },
  { id: 'ref1', title: 'Первый друг', icon: 'users', reward: 20, check: (u) => (u.ref?.raw || 0) >= 1 },
  { id: 'daily3', title: '3 дня подряд', icon: 'flame', reward: 50, check: (u) => (u.stats.dailyStreak || 0) >= 3 },
  { id: 'dep500', title: 'Пополнение на 500 ⭐', icon: 'card', reward: 100, check: (u) => (u.stats.deposited || 0) >= 500 },
  { id: 'inv10', title: '10 подарков в инвентаре', icon: 'bag', reward: 50, check: (u) => (u.inventory || []).length >= 10 },
  { id: 'inv50', title: 'Коллекционер: 50 подарков', icon: 'museum', reward: 300, check: (u) => (u.inventory || []).length >= 50 }
];

export function achievementsInfo(user) {
  const claimed = user.ach || [];
  return ACHIEVEMENTS.map((a) => ({
    id: a.id,
    title: a.title,
    icon: a.icon,
    reward: a.reward,
    done: !!a.check(user),
    claimed: claimed.includes(a.id)
  }));
}

export function claimAchievement(user, id) {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return { ok: false, error: 'Достижение не найдено' };
  user.ach = user.ach || [];
  if (user.ach.includes(id)) return { ok: false, error: 'Уже получено' };
  if (!def.check(user)) return { ok: false, error: 'Ещё не открыто' };
  user.ach.push(id);
  user.balance += def.reward;
  save();
  return { ok: true, amount: def.reward, balance: user.balance, title: def.title };
}

/* ---------------- кэшбэк ---------------- */
const CASHBACK_RATE = 0.03;
const CASHBACK_MIN = 10;

export function addCashback(user, price, value) {
  if (value >= price) return 0;
  user.cashback = user.cashback || { pool: 0, last: 0 };
  const add = (price - value) * CASHBACK_RATE;
  user.cashback.pool = Math.round((user.cashback.pool + add) * 100) / 100;
  return add;
}

export function cashbackInfo(user) {
  const c = user.cashback || { pool: 0, last: 0 };
  const ready = Date.now() - (c.last || 0) >= 24 * 3600 * 1000;
  const pool = Math.floor(c.pool || 0);
  return { ready, pool, min: CASHBACK_MIN, canClaim: ready && pool >= CASHBACK_MIN, last: c.last || 0 };
}

export function claimCashback(user) {
  const info = cashbackInfo(user);
  if (!info.ready) return { ok: false, error: 'Кэшбэк уже получен сегодня' };
  if (info.pool < CASHBACK_MIN) return { ok: false, error: `Нужно минимум ${CASHBACK_MIN} ⭐ кэшбэка` };
  user.cashback = { pool: 0, last: Date.now() };
  user.balance += info.pool;
  save();
  return { ok: true, amount: info.pool, balance: user.balance };
}

/* ---------------- колесо фортуны ---------------- */
export const WHEEL = [
  { id: 'w5', type: 'stars', value: 5, label: '5', color: '#20242d', weight: 130 },
  { id: 'w10', type: 'stars', value: 10, label: '10', color: '#252b36', weight: 150 },
  { id: 'w25', type: 'stars', value: 25, label: '25', color: '#20242d', weight: 200 },
  { id: 'wempty', type: 'stars', value: 0, label: 'Пусто', color: '#181b22', weight: 90 },
  { id: 'w50', type: 'stars', value: 50, label: '50', color: '#2b2419', weight: 160 },
  { id: 'wcase1', type: 'stars', value: 25, label: 'Кейс 25', color: '#252b36', weight: 90 },
  { id: 'w100', type: 'stars', value: 100, label: '100', color: '#2b2419', weight: 90 },
  { id: 'wcase2', type: 'stars', value: 100, label: 'Кейс 100', color: '#20242d', weight: 35 },
  { id: 'w250', type: 'stars', value: 250, label: '250', color: '#2b2419', weight: 26 },
  { id: 'w500', type: 'stars', value: 500, label: '500', color: '#2f2a1c', weight: 10 },
  { id: 'w1000', type: 'stars', value: 1000, label: '1000', color: '#3a2f16', weight: 3 },
  { id: 'wempty2', type: 'stars', value: 0, label: 'Пусто', color: '#181b22', weight: 16 }
];

export const WHEEL_COST = 50;

export function pickWheel(paid) {
  // на платной прокрутке чуть режем дорогие сектора
  const list = WHEEL.map((w) => ({
    ...w,
    weight: paid && w.value >= 100 ? w.weight * 0.55 : w.weight
  }));
  const total = list.reduce((a, w) => a + w.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= list[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

export function wheelInfo(user) {
  const last = user.wheel?.freeLast || 0;
  const nextAt = last + 24 * 3600 * 1000;
  return {
    free: Date.now() >= nextAt,
    nextAt,
    cost: WHEEL_COST,
    prizes: WHEEL.map((w) => ({ label: w.label, color: w.color, value: w.value }))
  };
}

/* ---------------- состояние клиента ---------------- */
export function extraState(user) {
  return {
    rank: rankInfo(user),
    quests: questsInfo(user),
    achievements: achievementsInfo(user),
    cashback: cashbackInfo(user),
    wheel: wheelInfo(user)
  };
}

export function grantWheelPrize(user, index) {
  const prize = WHEEL[index];
  user.balance += prize.value;
  save();
  return { index, prize: { label: prize.label, value: prize.value } };
}

export function markFreeSpin(user) {
  user.wheel = user.wheel || { freeLast: 0, last: 0 };
  user.wheel.freeLast = Date.now();
  user.wheel.last = Date.now();
}

export function dailyWheelAvailable(user) {
  return wheelInfo(user).free;
}
