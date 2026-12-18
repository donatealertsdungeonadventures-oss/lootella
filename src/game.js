import { config } from './env.js';
import { getDb, save, nextId, displayName, isHiddenUser } from './store.js';
import { getCase, CASES_BUILT, RARITY, ART } from './cases.js';

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const rnd = Math.random;

/** Взвешенный выбор: [{weight, ...}] */
export function weightedPick(list) {
  const total = list.reduce((s, i) => s + i.weight, 0);
  let r = rnd() * total;
  for (const item of list) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return list[list.length - 1];
}

/**
 * Главная «умная» настройка: вероятность того, что приз будет >= цены кейса.
 * Держим её всегда < 50%, режем тем, кто в плюсе, и подкармливаем тем, кто в минусе.
 */
export function winChance(user, s) {
  const st = user.stats;
  const wagered = Math.max(st.wagered, 1);
  const ratio = (st.won - st.wagered) / Math.max(wagered, 300);

  let p = s.winRate;

  // В плюсе — режем. Чем больше наиграл в плюс, тем жёстче.
  if (ratio > 0.01) p -= Math.min(0.3, ratio * 1.8);
  // Глубоко в минусе — слегка подкармливаем, чтобы не ушёл.
  if (ratio < -0.2) p += Math.min(0.1, (-ratio - 0.2) * 0.45);
  // Первые спины новичка — «вау-эффект».
  if (st.cases + st.upgrades < 8) p += s.newbieBoost;
  // Серия проигрышей — готовим pity-победу.
  if (user.lossStreak >= s.pity - 1) p += 0.18;

  p *= 1 + (s.rigging - 1) * 0.5;
  return clamp(p, 0.1, 0.49);
}

function pityWin(user, s) {
  return user.lossStreak >= s.pity;
}

/** Открытие кейса. Возвращает реальный предмет (value уже посчитан). */
export function rollCase(user, kase, s) {
  // Все призы (включая коллекционные NFT) лежат в kase.items и реально выпадают
  // согласно тирам: 0–2 — луз, 3–5 — победа, 6–8 — джекпот (см. buildCase).
  const pity = pityWin(user, s);
  const pJack = clamp(s.jackpotChance + (user.lossStreak >= 12 ? 0.012 : 0), 0, 0.05);
  const pWin = pity ? 1 : winChance(user, s);
  const r = rnd();

  // Тиры 6–8 (самые дорогие призы) — джекпот, выпадает редко.
  const jackpotTiers = [
    { idx: 6, weight: 64 },
    { idx: 7, weight: 28 },
    { idx: 8, weight: 8 }
  ];
  // «Победа»: приз от цены кейса и выше (тиры 3–5).
  const winTiers = [
    { idx: 3, weight: 58 },
    { idx: 4, weight: 31 },
    { idx: 5, weight: 11 }
  ];
  // Pity-победа: всегда реальный плюс, чтобы серия лузов гарантированно рвалась.
  const pityTiers = [
    { idx: 4, weight: 68 },
    { idx: 5, weight: 32 }
  ];
  // Луз: предмет дешевле кейса. Именно тут сидит наш интерес.
  const lossTiers = [
    { idx: 0, weight: 40 },
    { idx: 1, weight: 34 },
    { idx: 2, weight: 26 }
  ];

  let pick;
  if (pity) pick = weightedPick(pityTiers);
  else if (r < pJack) pick = weightedPick(jackpotTiers);
  else if (r < pJack + pWin) pick = weightedPick(winTiers);
  else pick = weightedPick(lossTiers);

  return { ...kase.items[pick.idx] };
}

/** Апгрейдер: шанс = 1/mult минус комиссия. Тоже всегда < 50%. */
export function upgradeChance(mult, s) {
  return clamp((1 / mult) * 0.92, 0.006, 0.49);
}

export function rollUpgrade(user, bet, mult, s) {
  const base = upgradeChance(mult, s);
  let p = base;
  const st = user.stats;
  const ratio = (st.won - st.wagered) / Math.max(st.wagered, 300);
  if (ratio > 0.01) p *= 0.55;
  if (ratio < -0.2) p *= 1.12;
  if (!user.flags?.firstUpgrade) p = Math.max(p, 0.45);
  p = clamp(p, 0.02, 0.49);

  const pity = user.lossStreak >= s.pity && mult <= 3;
  const win = pity || rnd() < p;
  return {
    win,
    chance: +base.toFixed(4),
    price: bet,
    value: win ? Math.round(bet * mult) : 0,
    mult
  };
}

/** Бонус к пополнению: 5% базово + одноразовые бонусы за тиры + 20% за первое. */
export const DEPOSIT_TIERS = [
  { key: 't5000', min: 5000, rate: 0.25 },
  { key: 't2000', min: 2000, rate: 0.18 },
  { key: 't500', min: 500, rate: 0.12 },
  { key: 't100', min: 100, rate: 0.08 }
];

export function depositBonusInfo(user, amount, s) {
  let rate = 0.05;
  let tierKey = null;
  for (const t of DEPOSIT_TIERS) {
    if (amount >= t.min && !user.depositTiers.includes(t.key)) {
      rate = Math.max(rate, t.rate);
      tierKey = t.key;
      break;
    }
  }
  const first = user.stats.deposited === 0;
  if (first) rate = Math.max(rate, 0.2);
  if (!s.depositBonus) rate = 0;
  const bonus = Math.round(amount * rate);
  return { rate, bonus, tierKey, first };
}

const GIFT_PRICES = [5000, 2500, 1000, 500, 250, 150, 100, 50, 25, 15];

/** Названия подарков по номиналам — чтобы подсказка выглядела по-человечески. */
export const GIFT_DENOMS = {
  5000: { name: 'Durov\u2019s Cap', emoji: '🧢', img: '/assets/nft/durovscap.png' },
  2500: { name: 'Plush Pepe', emoji: '🐸', img: '/assets/nft/plushpepe.png' },
  1000: { name: 'Gem', emoji: '💎', img: '/assets/gifts/gem.png' },
  500: { name: 'Diamond Ring', emoji: '💍', img: '/assets/gifts/ring.png' },
  250: { name: 'Trophy', emoji: '🏆', img: '/assets/gifts/trophy.png' },
  150: { name: 'Bouquet', emoji: '💐', img: '/assets/gifts/bouquet.png' },
  100: { name: 'Rocket', emoji: '🚀', img: '/assets/gifts/rocket.png' },
  50: { name: 'Cake', emoji: '🎂', img: '/assets/gifts/cake.png' },
  25: { name: 'Bear', emoji: '🧸', img: '/assets/gifts/bear.png' },
  15: { name: 'Heart', emoji: '💝', img: '/assets/gifts/heart.png' }
};

/**
 * Умный подсчёт: сколько и каких подарков перекинуть, чтобы получить
 * ровно нужную сумму с нашей комиссией и минимальной переплатой.
 */
export function calcGiftPlan(amount, s) {
  const min = s.minDeposit || 25;
  const sum = Math.max(min, Math.round(amount));
  const rate = sum < 100 ? 0.08 : sum < 1000 ? 0.06 : 0.04;
  const need = Math.ceil((sum * (1 + rate)) / 5) * 5;

  const maxV = need + 5000;
  const dp = new Array(maxV + 1).fill(Infinity);
  const from = new Array(maxV + 1).fill(0);
  dp[0] = 0;
  for (let v = 1; v <= maxV; v++) {
    for (const p of GIFT_PRICES) {
      if (v >= p && dp[v - p] + 1 < dp[v]) {
        dp[v] = dp[v - p] + 1;
        from[v] = p;
      }
    }
  }
  let total = need;
  const scanTo = Math.min(maxV, need + Math.max(10, Math.round(need * 0.05)));
  let best = null;
  for (let v = need; v <= scanTo; v++) {
    if (!Number.isFinite(dp[v])) continue;
    // Меньше подарков важнее пары лишних звёзд: юзеру проще отправить 1–2 подарка.
    const score = dp[v] * 12 + (v - need);
    if (!best || score < best.score) best = { v, score };
  }
  if (best) total = best.v;

  const counts = new Map();
  for (let v = total; v > 0 && from[v]; v -= from[v]) {
    counts.set(from[v], (counts.get(from[v]) || 0) + 1);
  }
  const items = [...counts.entries()]
    .map(([price, count]) => ({
      price,
      count,
      name: GIFT_DENOMS[price]?.name || 'Gift',
      emoji: GIFT_DENOMS[price]?.emoji || '🎁',
      img: GIFT_DENOMS[price]?.img || ''
    }))
    .sort((a, b) => b.price - a.price);

  return {
    amount: sum,
    need,
    rate,
    total,
    overpay: Math.max(0, total - need),
    commission: Math.max(0, total - sum),
    items,
    receiver: config.giftReceiver
  };
}

const FAKE_NAMES = [
  'Артём', 'sanya', 'Kira', 'danya', 'Milana', 'nikita_stars', 'Паша', 'Lex',
  'sofia', 'Тимур', 'vlad', 'Alina', 'Марк', 'dima', 'Ева', 'kostya',
  'Лиза', 'maks', 'Рома', 'anya'
];
const FAKE_ART = [
  'heart', 'bear', 'gift', 'rose', 'cake', 'bouquet', 'rocket', 'trophy', 'ring', 'gem',
  'tophat', 'easteregg', 'toybear', 'swisswatch', 'iongem', 'jesterhat', 'scaredcat',
  'magicpotion', 'signetring', 'skullflower', 'lightsword', 'preciouspeach',
  'vintagecigar', 'recordplayer', 'moneypot', 'nekohelmet', 'valentinebox',
  'gingercookie', 'lunarsnake', 'tamagadget', 'partysparkler', 'moodpack'
];

const FEED_VERBS = ['открыл', 'выбил', 'забрал', 'поймал', 'сорвал', 'вытащил', 'разнёс'];

function feedAction(caseName, itemName) {
  const v = FEED_VERBS[Math.floor(rnd() * FEED_VERBS.length)];
  if (!caseName) return `забрал «${itemName}»`;
  const variants = [
    `${v} кейс «${caseName}»`,
    `${v} «${itemName}» из кейса «${caseName}»`,
    `${v} кейс «${caseName}» и забрал «${itemName}»`,
    `забрал «${itemName}» из кейса «${caseName}»`
  ];
  return variants[Math.floor(rnd() * variants.length)];
}

/** Лента «онлайн-выигрышей». Реальные + фоновые, чтобы жизнь кипела. */
export function pushFeed({ user, item, caseName }) {
  const d = getDb();
  const entry = {
    id: nextId('feed'),
    ts: Date.now(),
    userId: user?.id || null,
    name: user ? displayName(user) : 'Игрок',
    photo: user?.photo || '',
    action: feedAction(caseName, item.name),
    item: { name: item.name, emoji: item.emoji, img: item.img, rarity: item.rarity, value: item.value },
    caseName: caseName || '',
    fake: false
  };
  d.feed.unshift(entry);
  if (d.feed.length > 60) d.feed.length = 60;
  save();
  return entry;
}

export function makeFakeFeedEntry() {
  const d = getDb();
  const real = Object.values(d.users).filter(
    (u) => !u.banned && u.id && String(u.id).length > 3 && !isHiddenUser(u)
  );
  const u = real.length && rnd() < 0.85 ? real[Math.floor(rnd() * real.length)] : null;
  const kase = CASES_BUILT[Math.floor(rnd() * CASES_BUILT.length)];
  const it = kase.items[Math.floor(rnd() * kase.items.length)];
  const art = { name: it.name, emoji: it.emoji, img: it.img };
  const value = it.value;
  const rarity = it.rarity;
  const name = u ? displayName(u) : FAKE_NAMES[Math.floor(rnd() * FAKE_NAMES.length)];
  return {
    id: nextId('feed'),
    ts: Date.now(),
    userId: u?.id || null,
    name,
    photo: u?.photo || '',
    action: feedAction(kase.name, art.name),
    item: { name: art.name, emoji: art.emoji, img: art.img, rarity, value },
    caseName: kase.name,
    fake: true
  };
}

export function feedForClient(limit = 25) {
  const d = getDb();
  const hidden = new Set(Object.values(d.users).filter((u) => isHiddenUser(u)).map((u) => String(u.id)));
  return d.feed
    .filter((e) => !e.userId || !hidden.has(String(e.userId)))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      name: e.name,
      photo: e.photo,
      action: e.action || (e.caseName ? `открыл кейс «${e.caseName}»` : `забрал «${e.item.name}»`),
      emoji: e.item.emoji,
      img: e.item.img || '',
      itemName: e.item.name || '',
      value: e.item.value,
      rarity: e.item.rarity,
      rarityLabel: RARITY[e.item.rarity]?.label || 'Подарок',
      ts: e.ts
    }));
}

export function leaderboard(limit = 20, by = 'won') {
  const d = getDb();
  const byCases = by === 'cases';
  return Object.values(d.users)
    .filter((u) => !u.banned && !isHiddenUser(u))
    .sort((a, b) => (byCases ? b.stats.cases - a.stats.cases : b.stats.won - a.stats.won))
    .slice(0, limit)
    .map((u, i) => ({
      place: i + 1,
      id: u.id,
      name: displayName(u),
      photo: u.photo,
      won: u.stats.won,
      cases: u.stats.cases
    }));
}

export function historyOf(user) {
  return (user.history || []).slice(0, 30);
}

export function pushHistory(user, entry) {
  user.history = user.history || [];
  user.history.unshift({ ...entry, ts: Date.now() });
  if (user.history.length > 40) user.history.length = 40;
}

export function creditWin(user, value) {
  user.balance += value;
  user.stats.won += value;
  if (value > user.stats.bestWin) user.stats.bestWin = value;
}

export function registerSpin(user, { price, value, kind }) {
  user.stats.wagered += price;
  user.netProfit = user.stats.won - user.stats.wagered;
  if (kind === 'case') user.stats.cases += 1;
  if (kind === 'upgrade') user.stats.upgrades += 1;
  if (value >= price) {
    user.winStreak = (user.winStreak || 0) + 1;
    user.stats.maxWinStreak = Math.max(user.stats.maxWinStreak || 0, user.winStreak);
    user.lossStreak = 0;
    if (kind === 'upgrade') user.stats.upgradesWon += 1;
  } else {
    user.lossStreak = (user.lossStreak || 0) + 1;
    user.winStreak = 0;
  }
}

export function checkCaseId(id) {
  return getCase(id);
}

export function dailyInfo(user, s) {
  const now = Date.now();
  const last = user.stats.dailyLast || 0;
  const day = 24 * 3600 * 1000;
  const ready = now - last >= day;
  const streak = ready ? (now - last < 2 * day ? user.stats.dailyStreak || 0 : 0) : user.stats.dailyStreak || 0;
  const amount = Math.round((s.dailyBase || 5) * (1 + Math.min(streak, 6) * 0.35));
  return {
    ready,
    nextAt: last + day,
    streak,
    amount,
    bonusDay: (streak + 1) % 7 === 0
  };
}
