/**
 * Каталог кейсов.
 *
 * Арт — настоящие подарки Telegram:
 *  • обычные подарки отрендерены из официальных TGS-стикеров бота (512 → 256 px);
 *  • коллекционные подарки / NFT — реальные фото с Fragment (nft.fragment.com).
 *
 * Цены — настоящие:
 *  • обычные подарки: официальная цена Telegram в Stars (Bot API getAvailableGifts);
 *  • NFT: floor-цена Fragment в USD, пересчитанная в звёзды по STAR_USD.
 * Данные лежат в data/real_prices.json: сервер обновляет их сам (при старте и раз в 6 ч),
 * вручную — `npm run prices`.
 *
 * В каждом кейсе 9 уровней (tiers), по возрастанию реальной цены:
 *   0–2 — проигрышные (< цены кейса), 3–5 — выигрышные (>= цены кейса), 6–8 — джекпоты.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PRICES_FILE = path.join(HERE, '..', 'data', 'real_prices.json');

export const RARITY = {
  common: { label: 'Обычный', color: '#98a0b3' },
  uncommon: { label: 'Необычный', color: '#5fd6a0' },
  rare: { label: 'Редкий', color: '#7aa8ff' },
  epic: { label: 'Эпический', color: '#a98bff' },
  legendary: { label: 'Легендарный', color: '#e7c27d' },
  mythic: { label: 'Мифический', color: '#ff7aa2' },
  nft: { label: 'NFT', color: '#ff5cf0' }
};

// Базовые шансы для витрины (при базовом winRate 33%, джекпоте 0.4%).
// Реальные шансы подкручиваются в rollCase (см. src/game.js).
const GROUP_PROBS = {
  loss: 1 - 0.33 - 0.004,
  win: 0.33,
  jackpot: 0.004
};
const LOSS_W = [0.4, 0.34, 0.26];
const WIN_W = [0.58, 0.31, 0.11];
const JACKPOT_W = [0.64, 0.28, 0.08];

const CHANCES = [
  GROUP_PROBS.loss * LOSS_W[0] * 100,
  GROUP_PROBS.loss * LOSS_W[1] * 100,
  GROUP_PROBS.loss * LOSS_W[2] * 100,
  GROUP_PROBS.win * WIN_W[0] * 100,
  GROUP_PROBS.win * WIN_W[1] * 100,
  GROUP_PROBS.win * WIN_W[2] * 100,
  GROUP_PROBS.jackpot * JACKPOT_W[0] * 100,
  GROUP_PROBS.jackpot * JACKPOT_W[1] * 100,
  GROUP_PROBS.jackpot * JACKPOT_W[2] * 100
].map((v) => +v.toFixed(3));

const G = (n) => `/assets/gifts/${n}.png`;
const N = (n) => `/assets/nft/${n}.png`;

export const ART = {
  heart: { name: 'Heart', emoji: '💝', img: G('heart') },
  bear: { name: 'Bear', emoji: '🧸', img: G('bear') },
  gift: { name: 'Gift', emoji: '🎁', img: G('gift') },
  rose: { name: 'Rose', emoji: '🌹', img: G('rose') },
  cake: { name: 'Cake', emoji: '🎂', img: G('cake') },
  bouquet: { name: 'Bouquet', emoji: '💐', img: G('bouquet') },
  rocket: { name: 'Rocket', emoji: '🚀', img: G('rocket') },
  trophy: { name: 'Trophy', emoji: '🏆', img: G('trophy') },
  ring: { name: 'Diamond Ring', emoji: '💍', img: G('ring') },
  gem: { name: 'Gem', emoji: '💎', img: G('gem') },
  champagne: { name: 'Champagne', emoji: '🍾', img: G('champagne') },

  tophat: { name: 'Top Hat', emoji: '🎩', img: N('tophat') },
  easteregg: { name: 'Easter Egg', emoji: '🥚', img: N('easteregg') },
  toybear: { name: 'Toy Bear', emoji: '🧸', img: N('toybear') },
  swisswatch: { name: 'Swiss Watch', emoji: '⌚', img: N('swisswatch') },
  iongem: { name: 'Ion Gem', emoji: '💠', img: N('iongem') },
  jesterhat: { name: 'Jester Hat', emoji: '🃏', img: N('jesterhat') },
  nailbracelet: { name: 'Nail Bracelet', emoji: '💅', img: N('nailbracelet') },
  diamondring: { name: 'Diamond Ring', emoji: '💍', img: G('ring') },
  scaredcat: { name: 'Scared Cat', emoji: '🐱', img: N('scaredcat') },
  magicpotion: { name: 'Magic Potion', emoji: '🧪', img: N('magicpotion') },
  signetring: { name: 'Signet Ring', emoji: '💍', img: N('signetring') },
  plushpepe: { name: 'Plush Pepe', emoji: '🐸', img: N('plushpepe') },
  skullflower: { name: 'Skull Flower', emoji: '💀', img: N('skullflower') },
  lightsword: { name: 'Light Sword', emoji: '⚔️', img: N('lightsword') },
  preciouspeach: { name: 'Precious Peach', emoji: '🍑', img: N('preciouspeach') },
  durovscap: { name: "Durov's Cap", emoji: '🧢', img: N('durovscap') },
  vintagecigar: { name: 'Vintage Cigar', emoji: '🚬', img: N('vintagecigar') },
  recordplayer: { name: 'Record Player', emoji: '🎵', img: N('recordplayer') },
  moneypot: { name: 'Money Pot', emoji: '💰', img: N('moneypot') },
  nekohelmet: { name: 'Neko Helmet', emoji: '🐱', img: N('nekohelmet') },
  snoopdogg: { name: 'Snoop Dogg', emoji: '🐶', img: N('snoopdogg') },
  valentinebox: { name: 'Valentine Box', emoji: '💝', img: N('valentinebox') },
  gingercookie: { name: 'Ginger Cookie', emoji: '🍪', img: N('gingercookie') },
  lunarsnake: { name: 'Lunar Snake', emoji: '🐍', img: N('lunarsnake') },
  astralshard: { name: 'Astral Shard', emoji: '🌠', img: N('astralshard') },
  tamagadget: { name: 'Tama Gadget', emoji: '📟', img: N('tamagadget') },
  partysparkler: { name: 'Party Sparkler', emoji: '🎇', img: N('partysparkler') },
  moodpack: { name: 'Mood Pack', emoji: '😀', img: N('moodpack') },
  heartlocket: { name: 'Heart Locket', emoji: '💌', img: N('heartlocket') }
};

for (const v of Object.values(ART)) v.holo = v.img.includes('/nft/');

export function rarityOf(mult) {
  if (mult <= 0.45) return 'common';
  if (mult <= 0.7) return 'uncommon';
  if (mult <= 1.0) return 'rare';
  if (mult <= 1.5) return 'epic';
  if (mult <= 3) return 'legendary';
  if (mult <= 12) return 'mythic';
  return 'nft';
}

// Запасные реальные цены (если data/real_prices.json ещё не создан).
const REGULAR_FALLBACK = {
  heart: 15, bear: 15, gift: 25, rose: 25, cake: 50, bouquet: 50,
  rocket: 50, champagne: 50, trophy: 100, ring: 100, gem: 100, diamondring: 100
};
const COLLECTIBLE_FALLBACK = {
  tophat: [17, 12.57], easteregg: [8, 5.91], toybear: [50, 36.96], swisswatch: [88, 65.06],
  iongem: [129, 95.37], jesterhat: [9, 6.65], nailbracelet: [190, 140.47], scaredcat: [337, 249.14],
  magicpotion: [90, 66.54], signetring: [60, 44.36], plushpepe: [9999, 7392.26],
  skullflower: [19, 14.05], lightsword: [12, 8.87], preciouspeach: [400, 295.72],
  durovscap: [644, 476.11], vintagecigar: [70, 51.75], recordplayer: [22, 16.26],
  moneypot: [9, 6.65], nekohelmet: [60, 44.36], snoopdogg: [11, 8.13],
  valentinebox: [22, 16.26], gingercookie: [9, 6.65], lunarsnake: [8, 5.91],
  astralshard: [198, 146.38], tamagadget: [9, 6.65], partysparkler: [9, 6.65],
  moodpack: [9, 6.65], heartlocket: [1778, 1314.48]
};

let PRICES = {};
let STAR_USD = 0.015;
let PRICE_DATE = '2026-12-18';
let REGULAR = {};
let COLLECTIBLES = {};

function loadPriceState() {
  PRICES = {};
  try {
    PRICES = JSON.parse(fs.readFileSync(PRICES_FILE, 'utf8'));
  } catch {}
  STAR_USD = Number(PRICES.starUsd) || 0.015;
  PRICE_DATE = PRICES.date || '2026-12-18';
  REGULAR = { ...REGULAR_FALLBACK, ...(PRICES.regular || {}) };
  COLLECTIBLES = { ...COLLECTIBLE_FALLBACK, ...(PRICES.collectibles || {}) };
}
loadPriceState();

function priceOf(key) {
  const art = ART[key];
  if (!art) throw new Error(`Unknown art key: ${key}`);
  if (art.holo) {
    const raw = COLLECTIBLES[key];
    const gram = Array.isArray(raw) ? raw[0] : Number(raw?.gram) || 0;
    const usd = Array.isArray(raw) ? raw[1] : Number(raw?.usd) || 0;
    const value = Math.max(1, Math.round(usd / STAR_USD));
    return {
      value,
      kind: 'collectible',
      nft: true,
      real: { source: 'fragment', gram, usd, date: PRICE_DATE }
    };
  }
  const stars = Number(REGULAR[key]) || 1;
  return {
    value: stars,
    kind: 'regular',
    nft: false,
    real: { source: 'telegram', stars, date: PRICE_DATE }
  };
}

const CASES = [
  {
    id: 'start',
    name: 'Старт',
    tag: 'Разминка',
    price: 25,
    emoji: '🎈',
    accent: '#8f7bd6',
    tiers: ['heart', 'bear', 'heart', 'gift', 'rose', 'cake', 'bouquet', 'trophy', 'easteregg']
  },
  {
    id: 'spark',
    name: 'Искра',
    tag: 'Хороший старт',
    price: 100,
    emoji: '✨',
    accent: '#6f9fe8',
    tiers: ['gift', 'cake', 'rocket', 'trophy', 'ring', 'lunarsnake', 'tamagadget', 'skullflower', 'nailbracelet']
  },
  {
    id: 'comet',
    name: 'Комета',
    tag: 'Сочный дроп',
    price: 250,
    emoji: '☄️',
    accent: '#d9995b',
    tiers: ['cake', 'trophy', 'gem', 'easteregg', 'lunarsnake', 'jesterhat', 'skullflower', 'valentinebox', 'nekohelmet']
  },
  {
    id: 'nebula',
    name: 'Небула',
    tag: 'Для своих',
    price: 500,
    emoji: '🌌',
    accent: '#9a7bd6',
    cover: 'iongem',
    tiers: ['trophy', 'easteregg', 'lunarsnake', 'snoopdogg', 'lightsword', 'tophat', 'valentinebox', 'signetring', 'iongem']
  },
  {
    id: 'galaxy',
    name: 'Галактика',
    tag: 'Олды оценят',
    price: 1000,
    emoji: '🪐',
    accent: '#6f9fe8',
    cover: 'durovscap',
    tiers: ['easteregg', 'snoopdogg', 'lightsword', 'recordplayer', 'valentinebox', 'toybear', 'vintagecigar', 'iongem', 'durovscap']
  },
  {
    id: 'hyper',
    name: 'Гипер',
    tag: 'Хайроллер',
    price: 2500,
    emoji: '🚀',
    accent: '#e07a8c',
    cover: 'heartlocket',
    tiers: ['partysparkler', 'recordplayer', 'toybear', 'signetring', 'vintagecigar', 'swisswatch', 'astralshard', 'scaredcat', 'heartlocket']
  },
  {
    id: 'cosmos',
    name: 'Космос',
    tag: 'Топ-уровень',
    price: 5000,
    emoji: '👑',
    accent: '#e7c27d',
    cover: 'plushpepe',
    tiers: ['moneypot', 'toybear', 'signetring', 'iongem', 'nailbracelet', 'astralshard', 'scaredcat', 'durovscap', 'plushpepe']
  }
];

function buildCase(spec) {
  const items = spec.tiers.map((key, i) => {
    const art = ART[key];
    const p = priceOf(key);
    const mult = +(p.value / spec.price).toFixed(2);
    return {
      id: `${spec.id}-${i}`,
      key,
      name: art.name,
      emoji: art.emoji,
      img: art.img,
      holo: art.holo,
      value: p.value,
      mult,
      rarity: p.nft ? 'nft' : rarityOf(mult),
      chance: CHANCES[i],
      real: p.real,
      nft: p.nft,
      fake: false
    };
  });

  const maxWin = Math.max(...items.map((i) => i.value));
  const nftItems = items.filter((i) => i.nft);
  return {
    id: spec.id,
    name: spec.name,
    tag: spec.tag,
    price: spec.price,
    emoji: spec.emoji,
    accent: spec.accent,
    items,
    fakes: [], // все лоты теперь в items; поле оставлено для совместимости с клиентом
    cover: spec.cover ? ART[spec.cover].img : items[7].img,
    coverName: spec.cover ? ART[spec.cover].name : items[7].name,
    ev: +(items.reduce((sum, it) => sum + it.value * it.chance, 0) / 100 / spec.price).toFixed(3),
    maxWin,
    nftValue: nftItems.length ? Math.max(...nftItems.map((i) => i.value)) : 0
  };
}

export const CASES_BUILT = CASES.map(buildCase);

const REAL_BY_KEY = {};
const REAL_BY_IMG = {};
const CASE_BY_ID = new Map();
const CASE_BY_NAME = new Map();

function rebuildCatalog() {
  for (const key of Object.keys(ART)) REAL_BY_KEY[key] = priceOf(key);
  for (const key of Object.keys(REAL_BY_IMG)) delete REAL_BY_IMG[key];
  for (const [key, p] of Object.entries(REAL_BY_KEY)) {
    const img = ART[key].img;
    if (!REAL_BY_IMG[img]) REAL_BY_IMG[img] = key;
  }
  CASE_BY_ID.clear();
  CASE_BY_NAME.clear();
  for (const c of CASES_BUILT) {
    CASE_BY_ID.set(c.id, c);
    CASE_BY_NAME.set(c.name, c);
  }
}
rebuildCatalog();

/**
 * Перечитывает data/real_prices.json и пересобирает кейсы на лету.
 * Вызывается сервером после автообновления цен.
 */
export function reloadPrices() {
  loadPriceState();
  CASES_BUILT.splice(0, CASES_BUILT.length, ...CASES.map(buildCase));
  rebuildCatalog();
  return { date: PRICE_DATE, cases: CASES_BUILT.length };
}

/**
 * Приводит сохранённые призы (инвентарь и ленту) к актуальным реальным ценам.
 * Вызывается при старте сервера; возвращает число изменённых записей.
 */
export function syncStoredPrices(data) {
  let changed = 0;

  for (const user of Object.values(data.users || {})) {
    for (const item of user.inventory || []) {
      const p = item.key && REAL_BY_KEY[item.key];
      if (!p) continue;
      const kase = CASE_BY_ID.get(String(item.id || '').split('-')[0]);
      const mult = kase ? +(p.value / kase.price).toFixed(2) : item.mult;
      const rarity = p.nft ? 'nft' : kase ? rarityOf(mult) : item.rarity;
      const patch = {
        value: p.value,
        mult,
        rarity,
        nft: p.nft,
        fake: false,
        real: p.real
      };
      let touched = false;
      for (const [k, v] of Object.entries(patch)) {
        if (JSON.stringify(item[k]) !== JSON.stringify(v)) {
          item[k] = v;
          touched = true;
        }
      }
      if (touched) changed++;
    }
  }

  for (const entry of data.feed || []) {
    const it = entry.item;
    if (!it) continue;
    const p = REAL_BY_IMG[it.img] && REAL_BY_KEY[REAL_BY_IMG[it.img]];
    if (!p) continue;
    const kase = CASE_BY_NAME.get(entry.caseName);
    const mult = kase ? +(p.value / kase.price).toFixed(2) : null;
    const rarity = p.nft ? 'nft' : kase ? rarityOf(mult) : it.rarity;
    let touched = false;
    if (it.value !== p.value) {
      it.value = p.value;
      touched = true;
    }
    if (it.rarity !== rarity) {
      it.rarity = rarity;
      touched = true;
    }
    if (touched) changed++;
  }

  return changed;
}

export function getCase(id) {
  return CASES_BUILT.find((c) => c.id === id) || null;
}

export function casesForClient() {
  return CASES_BUILT.map((c) => ({
    id: c.id,
    name: c.name,
    tag: c.tag,
    price: c.price,
    emoji: c.emoji,
    accent: c.accent,
    cover: c.cover,
    coverName: c.coverName,
    maxWin: c.maxWin,
    nftValue: c.nftValue,
    items: c.items.map((i) => ({ ...i })),
    fakes: c.fakes.map((i) => ({ ...i }))
  }));
}
