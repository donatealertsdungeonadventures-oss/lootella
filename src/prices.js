/**
 * Реальные цены подарков Telegram:
 *  • обычные подарки — официальная цена в звёздах из Bot API (getAvailableGifts);
 *  • коллекционные подарки (NFT) — floor-цена Fragment из открытого датасета
 *    «Telegram gifts floor prices» (Baltic Assets, CC BY 4.0):
 *    https://atlannn.github.io/telegram-gifts-floor-price/ · https://balticassets.eu
 *
 * Результат — data/real_prices.json. Его читает src/cases.js (при старте и по reloadPrices).
 * Сервер сам обновляет цены при запуске и каждые 6 часов; вручную — `npm run prices`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config, hasRealToken, ROOT } from './env.js';

export const PRICES_FILE = path.join(ROOT, 'data', 'real_prices.json');
export const STAR_USD = 0.015;
const FLOORS_URL = 'https://atlannn.github.io/telegram-gifts-floor-price/api/v1/latest.json';

const EMOJI_TO_KEY = {
  '💝': 'heart',
  '🧸': 'bear',
  '🎁': 'gift',
  '🌹': 'rose',
  '🎂': 'cake',
  '💐': 'bouquet',
  '🚀': 'rocket',
  '🏆': 'trophy',
  '💍': 'ring',
  '💎': 'gem',
  '🍾': 'champagne'
};

// Ключи ART, которые являются коллекционными подарками (картинки /assets/nft/).
export const COLLECTIBLE_KEYS = [
  'tophat', 'easteregg', 'toybear', 'swisswatch', 'iongem', 'jesterhat',
  'nailbracelet', 'scaredcat', 'magicpotion', 'signetring', 'plushpepe',
  'skullflower', 'lightsword', 'preciouspeach', 'durovscap', 'vintagecigar',
  'recordplayer', 'moneypot', 'nekohelmet', 'snoopdogg', 'valentinebox',
  'gingercookie', 'lunarsnake', 'astralshard', 'tamagadget', 'partysparkler',
  'moodpack', 'heartlocket'
];

// Запасной вариант, если Telegram Bot API недоступен и сохранённого снимка нет.
const REGULAR_FALLBACK = {
  heart: 15, bear: 15, gift: 25, rose: 25, cake: 50, bouquet: 50,
  rocket: 50, champagne: 50, trophy: 100, ring: 100, gem: 100
};

async function fetchRegular() {
  if (!hasRealToken) return { ...REGULAR_FALLBACK };
  const r = await fetch(`https://api.telegram.org/bot${config.botToken}/getAvailableGifts`, {
    signal: AbortSignal.timeout(15000)
  });
  const j = await r.json();
  if (!j?.ok) throw new Error(j?.description || 'getAvailableGifts failed');
  const out = {};
  for (const g of j.result.gifts || []) {
    const key = EMOJI_TO_KEY[g.sticker?.emoji];
    const stars = Number(g.star_count);
    if (key && stars > 0) out[key] = stars;
  }
  for (const [k, v] of Object.entries(REGULAR_FALLBACK)) if (!out[k]) out[k] = v;
  return out;
}

async function fetchCollectibles() {
  const r = await fetch(FLOORS_URL, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`floors HTTP ${r.status}`);
  const j = await r.json();
  const rate = Number(j.rate?.usd) || 0;
  const out = {};
  for (const key of COLLECTIBLE_KEYS) {
    const f = j.floors?.[key];
    if (!f) continue;
    const gram = Number(f.floor_gram) || 0;
    const usd = Number(f.floor_usd) || (rate ? gram * rate : 0);
    if (gram > 0 && usd > 0) out[key] = { gram, usd: +usd.toFixed(2) };
  }
  if (!Object.keys(out).length) throw new Error('floors dataset is empty');
  return { collectibles: out, date: j.date || null };
}

function readPrev() {
  try {
    return JSON.parse(fs.readFileSync(PRICES_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function samePrices(a, b) {
  if (!a || !b) return false;
  return (
    a.date === b.date &&
    Number(a.starUsd) === Number(b.starUsd) &&
    JSON.stringify(a.regular || {}) === JSON.stringify(b.regular || {}) &&
    JSON.stringify(a.collectibles || {}) === JSON.stringify(b.collectibles || {})
  );
}

let inflight = null;

/**
 * Тянет свежие цены из Telegram Bot API и датасета Fragment, обновляет data/real_prices.json.
 * Если источник недоступен — остаётся прошлое значение из снимка.
 * Возвращает { data, changed, written, errors }.
 */
export function refreshPrices() {
  if (inflight) return inflight;
  inflight = (async () => {
    const prev = readPrev();
    const [regularRes, collRes] = await Promise.allSettled([fetchRegular(), fetchCollectibles()]);
    const errors = [];
    if (regularRes.status === 'rejected') errors.push(`Telegram: ${regularRes.reason?.message || regularRes.reason}`);
    if (collRes.status === 'rejected') errors.push(`Fragment: ${collRes.reason?.message || collRes.reason}`);

    const anyFetched = regularRes.status === 'fulfilled' || collRes.status === 'fulfilled';
    if (!anyFetched && prev) {
      return { data: prev, changed: false, written: false, errors };
    }

    const regular = regularRes.status === 'fulfilled' ? regularRes.value : prev?.regular || REGULAR_FALLBACK;
    const collectibles =
      collRes.status === 'fulfilled' ? collRes.value.collectibles : prev?.collectibles || {};
    const data = {
      updatedAt: new Date().toISOString(),
      date: (collRes.status === 'fulfilled' && collRes.value.date) || prev?.date || null,
      starUsd: STAR_USD,
      sources: {
        regular: 'Telegram Bot API getAvailableGifts (официальная цена в Stars)',
        collectibles: 'Telegram gifts floor prices, Baltic Assets (CC BY 4.0) — floor-цены Fragment',
        collectiblesUrl: 'https://atlannn.github.io/telegram-gifts-floor-price/',
        creditUrl: 'https://balticassets.eu'
      },
      regular,
      collectibles
    };

    if (samePrices(prev, data)) {
      return { data: prev, changed: false, written: false, errors };
    }

    const tmp = `${PRICES_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, PRICES_FILE);
    return { data, changed: true, written: true, errors };
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
