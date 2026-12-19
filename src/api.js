import { config } from './env.js';
import { ownerSign, ownerVerify, ownerUrl } from './owner.js';
import {
  getDb, save, getUser, upsertTelegramUser, makePassword, log, displayName,
  isAdmin as checkAdmin, isHiddenUser
} from './store.js';
import {
  calcGiftPlan, depositBonusInfo, DEPOSIT_TIERS, dailyInfo, feedForClient, leaderboard,
  rollCase, rollUpgrade, upgradeChance, registerSpin, creditWin, pushFeed, pushHistory,
  historyOf, clamp, makeFakeFeedEntry
} from './game.js';
import { casesForClient, getCase, RARITY, ART } from './cases.js';
import { verifyInitData } from './tg.js';
import { approveDeposit, rejectDeposit, approveWithdrawal, rejectWithdrawal, attachReferral, activatePromo, claimDaily, fmt } from './ops.js';
import { ensureAvatar, ensureAvatars } from './avatars.js';
import {
  extraState, syncRank, bumpQuest, claimQuest, claimAchievement, claimCashback,
  cashbackInfo, addCashback, pickWheel, grantWheelPrize, markFreeSpin, wheelInfo, WHEEL_COST, questsInfo
} from './extra.js';
import { botState, notifyNewDeposit, notifyNewWithdrawal, broadcast } from './bot.js';

const ALLOWED_MULTS = [1.5, 2, 3, 5, 10, 25, 50];
const CORS_ORIGIN = (() => {
  try {
    return new URL(config.publicUrl).origin;
  } catch {
    return '';
  }
})();

function json(res, code, payload) {
  const data = JSON.stringify(payload);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'cache-control': 'no-store',
    ...(CORS_ORIGIN ? { 'access-control-allow-origin': CORS_ORIGIN, vary: 'Origin' } : {}),
    'access-control-allow-headers': 'content-type, x-init-data, x-dev-id, x-as-id, x-as-key, x-as-exp, x-ref',
    'access-control-allow-methods': 'GET, POST, OPTIONS'
  });
  res.end(data);
}

const onlineCache = { ts: 0, value: 0 };
function onlineCount() {
  if (Date.now() - onlineCache.ts < 20000) return onlineCache.value;
  const d = getDb();
  const active = Object.values(d.users).filter(
    (u) => !isHiddenUser(u) && Date.now() - u.lastSeen < 15 * 60 * 1000
  ).length;
  const base = 28 + Math.round(Math.sin(Date.now() / 600000) * 9) + (Date.now() % 7);
  onlineCache.value = Math.max(active, 12) + base;
  onlineCache.ts = Date.now();
  return onlineCache.value;
}

function refInfo(user, s) {
  const raw = user.ref?.raw || 0;
  const cap = s.refCap || 4;
  const credited = Math.min(cap, Math.ceil(raw / 2));
  return {
    raw,
    credited,
    pending: Math.max(0, raw - credited),
    required: s.refRequired || 5,
    cap,
    reward: s.refReward || 5,
    link: botState.username ? `https://t.me/${botState.username}?start=ref_${user.password}` : '',
    by: user.ref?.by || null,
    friends: (user.ref?.friends || []).slice(-20).map((f) => ({
      id: f.id,
      name: f.name,
      ts: f.ts,
      counted: !!f.counted
    }))
  };
}

export function serializeUser(user) {
  const d = getDb();
  const s = d.settings;
  return {
    id: user.id,
    password: user.password,
    firstName: user.firstName,
    username: user.username,
    photo: user.photo,
    balance: user.balance,
    admin: checkAdmin(user),
    owner: checkAdmin(user),
    hidden: !!user.hidden,
    banned: user.banned,
    createdAt: user.createdAt,
    stats: {
      cases: user.stats.cases,
      upgrades: user.stats.upgrades,
      upgradesWon: user.stats.upgradesWon,
      wagered: user.stats.wagered,
      won: user.stats.won,
      bestWin: user.stats.bestWin,
      deposited: user.stats.deposited,
      withdrawn: user.stats.withdrawn,
      maxWinStreak: user.stats.maxWinStreak,
      dailyStreak: user.stats.dailyStreak
    },
    netProfit: user.stats.won - user.stats.wagered,
    lossStreak: user.lossStreak,
    daily: dailyInfo(user, s),
    deposit: {
      min: s.minDeposit,
      receiver: config.giftReceiver,
      tiers: DEPOSIT_TIERS.map((t) => ({ ...t })),
      claimed: user.depositTiers
    },
    withdraw: { min: s.minWithdraw },
    ref: refInfo(user, s),
    freeGift: user.freeGift,
    inventory: (user.inventory || []).slice(0, 24).map((i) => ({
      name: i.name,
      emoji: i.emoji,
      img: i.img || '',
      value: i.value,
      rarity: i.rarity,
      ts: i.ts,
      source: i.source || 'case'
    })),
    history: historyOf(user),
    welcomeBonus: user.bonusClaimed,
    extra: extraState(user)
  };
}

export function publicState(user) {
  const d = getDb();
  const s = d.settings;
  return {
    ok: true,
    user: serializeUser(user),
    settings: {
      maintenance: s.maintenance,
      minDeposit: s.minDeposit,
      minWithdraw: s.minWithdraw,
      refRequired: s.refRequired,
      refCap: s.refCap,
      dailyBase: s.dailyBase,
      depositBonus: s.depositBonus,
      fakeFeed: s.fakeFeed,
      upgraderMax: s.upgraderMax
    },
    cases: casesForClient(),
    feed: feedForClient(22),
    top: leaderboard(10),
    online: onlineCount(),
    deposits: d.deposits.filter((x) => x.userId === user.id).slice(0, 10),
    withdrawals: d.withdrawals.filter((x) => x.userId === user.id).slice(0, 10),
    mults: ALLOWED_MULTS,
    botUsername: botState.username || '',
    webAppUrl: config.publicUrl
  };
}

function ownerTarget(id, grantAdmin = false) {
  const target = getUser(id);
  if (!target) return null;
  if (grantAdmin) Object.defineProperty(target, '_ownerView', { value: true, enumerable: false, configurable: true });
  else Object.defineProperty(target, '_impersonated', { value: true, enumerable: false, configurable: true });
  return target;
}

export function authUser(req, body) {
  // Вход владельца в любой аккаунт по подписанной ссылке (?as=<id>&k=<sig>&exp=<ts>)
  try {
    const q = new URL(req.url || '/', 'http://local').searchParams;
    const as = q.get('as');
    const exp = Number(q.get('exp') || 0);
    if (as && ownerVerify(as, exp, q.get('k'))) {
      const target = ownerTarget(as);
      if (target) return target;
    }
  } catch {}
  // Вход по ссылке из админки: подпись в заголовках
  const hAs = req.headers['x-as-id'];
  const hKey = req.headers['x-as-key'];
  const hExp = Number(req.headers['x-as-exp'] || 0);
  if (hAs && ownerVerify(String(hAs), hExp, hKey)) {
    const target = ownerTarget(String(hAs));
    if (target) return target;
  }
  const initData = req.headers['x-init-data'] || body?.initData || '';
  const verified = verifyInitData(initData, config.botToken);
  if (verified?.user) {
    const { user } = upsertTelegramUser(verified.user);
    if (verified.startParam?.startsWith('ref_')) attachReferral(user, verified.startParam.slice(4));
    const asId = req.headers['x-as-id'];
    if (asId && checkAdmin(user)) {
      const target = ownerTarget(String(asId), true);
      if (target) return target;
    }
    return user;
  }
  if (config.allowDev) {
    const raw = req.headers['x-dev-id'];
    if (!raw) return null;
    const devId = String(raw);
    const id = devId.startsWith('dev') ? devId : `dev${devId}`;
    const { user } = upsertTelegramUser({
      id,
      first_name: ['100000001', 'dev100000001'].includes(devId) ? 'Разработчик' : `Дев ${devId}`,
      username: ['100000001', 'dev100000001'].includes(devId) ? 'dev' : `dev_${devId}`,
      photo_url: ''
    });
    user.admin = true;
    const ref = req.headers['x-ref'] || body?.startParam;
    if (ref?.startsWith('ref_')) attachReferral(user, ref.slice(4));
    const asId = req.headers['x-as-id'];
    if (asId) {
      const target = ownerTarget(String(asId), true);
      if (target) return target;
    }
    return user;
  }
  return null;
}

const throttleMap = new Map();
function throttled(user, ms = 220) {
  const now = Date.now();
  const last = throttleMap.get(user.id) || 0;
  if (now - last < ms) return true;
  throttleMap.set(user.id, now);
  return false;
}

const err = (res, text, extra = {}) => json(res, 400, { ok: false, error: text, ...extra });

export async function handleApi(req, res, url, body) {
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = req.method;
  const user = authUser(req, body);

  if (path === '/health') {
    return json(res, 200, {
      ok: true,
      bot: botState.started,
      username: botState.username,
      users: Object.keys(getDb().users).length
    });
  }
  if (!user) return json(res, 401, { ok: false, error: 'Открой мини-апп внутри Telegram' });
  if (user.banned && !user._ownerView && !user._impersonated) return json(res, 403, { ok: false, error: 'Аккаунт заблокирован' });
  ensureAvatar(user);

  const d = getDb();
  const s = d.settings;
  const isAdmin = checkAdmin(user);

  // ---------- состояние ----------
  if (path === '/state') return json(res, 200, publicState(user));

  if (path === '/cases') return json(res, 200, { ok: true, cases: casesForClient() });

  if (path === '/feed') {
    return json(res, 200, { ok: true, feed: feedForClient(22), online: onlineCount() });
  }
  if (path === '/top') {
    const by = url.searchParams.get('by') === 'cases' ? 'cases' : 'won';
    return json(res, 200, { ok: true, top: leaderboard(20, by), by });
  }

  if (path === '/profile') {
    return json(res, 200, {
      ok: true,
      user: serializeUser(user),
      ref: refInfo(user, s),
      history: historyOf(user),
      withdrawals: d.withdrawals.filter((w) => w.userId === user.id).slice(-10).reverse(),
      deposits: d.deposits.filter((x) => x.userId === user.id).slice(-10).reverse()
    });
  }

  // ---------- игра ----------
  if (path === '/open' && method === 'POST') {
    if (s.maintenance) return err(res, 'Тех. перерыв, скоро вернёмся');
    if (throttled(user, 260)) return err(res, 'Слишком быстро');
    const kase = getCase(body?.caseId);
    if (!kase) return err(res, 'Кейс не найден');
    const count = [1, 3, 5].includes(Number(body?.count)) ? Number(body.count) : 1;
    const price = kase.price * count;
    if (user.balance < price) return err(res, 'Недостаточно звёзд', { balance: user.balance });

    user.balance -= price;
    const items = [];
    let totalValue = 0;
    for (let i = 0; i < count; i++) {
      const item = rollCase(user, kase, s);
      items.push(item);
      totalValue += item.value;
      creditWin(user, item.value);
      registerSpin(user, { price: kase.price, value: item.value, kind: 'case' });
      addCashback(user, kase.price, item.value);
      if (item.value >= kase.price) bumpQuest(user, 'wins', 1);
      user.inventory = user.inventory || [];
      user.inventory.unshift({ ...item, ts: Date.now() + i, source: 'case' });
      if (user.inventory.length > 80) user.inventory.length = 80;
      if (item.value >= kase.price) pushFeed({ user, item, caseName: kase.name });
    }
    bumpQuest(user, 'cases', count);
    const levelUp = syncRank(user);

    const best = items.reduce((a, b) => (b.value > a.value ? b : a), items[0]);
    const win = totalValue >= price;
    pushHistory(user, {
      type: 'case',
      title: count > 1 ? `Кейс ${kase.name} ×${count}` : kase.name,
      emoji: best.emoji,
      img: best.img,
      name: best.name,
      rarity: best.rarity,
      value: totalValue,
      price,
      win
    });
    save();
    return json(res, 200, {
      ok: true,
      item: best,
      items,
      totalValue,
      win,
      balance: user.balance,
      net: totalValue - price,
      stats: serializeUser(user).stats,
      lossStreak: user.lossStreak,
      levelUp,
      quests: questsInfo(user)
    });
  }

  if (path === '/upgrade' && method === 'POST') {
    if (s.maintenance) return err(res, 'Тех. перерыв, скоро вернёмся');
    if (throttled(user, 260)) return err(res, 'Слишком быстро');
    const mult = Number(body?.mult);
    if (!ALLOWED_MULTS.includes(mult)) return err(res, 'Неверный множитель');

    let bet = Math.round(Number(body?.bet) || 0);
    let spentItem = null;
    if (body?.itemTs) {
      user.inventory = user.inventory || [];
      const idx = user.inventory.findIndex((i) => String(i.ts) === String(body.itemTs));
      if (idx === -1) return err(res, 'Подарок не найден в инвентаре');
      spentItem = user.inventory[idx];
      bet = Math.max(10, Math.round(spentItem.value));
      user.inventory.splice(idx, 1);
    } else {
      if (bet < 10) return err(res, 'Минимальная ставка — 10 ⭐');
      if (bet > user.balance) return err(res, 'Недостаточно звёзд', { balance: user.balance });
      user.balance -= bet;
    }

    const result = rollUpgrade(user, bet, mult, s);
    if (result.win) {
      creditWin(user, result.value);
      user.inventory = user.inventory || [];
      user.inventory.unshift({
        name: `Апгрейд x${mult}`,
        emoji: '⚡',
        value: result.value,
        rarity: mult >= 10 ? 'mythic' : mult >= 5 ? 'legendary' : 'epic',
        ts: Date.now(),
        source: 'upgrade'
      });
      if (user.inventory.length > 80) user.inventory.length = 80;
    }
    registerSpin(user, { price: bet, value: result.win ? result.value : 0, kind: 'upgrade' });
    user.flags = user.flags || {};
    user.flags.firstUpgrade = true;
    bumpQuest(user, 'upgrades', 1);
    if (result.win) bumpQuest(user, 'wins', 1);
    addCashback(user, bet, result.win ? result.value : 0);
    const levelUp = syncRank(user);

    pushHistory(user, {
      type: 'upgrade',
      title: spentItem ? `Апгрейд ${spentItem.name} ×${mult}` : `Апгрейд x${mult}`,
      emoji: '⚡',
      img: spentItem?.img || '',
      name: `x${mult}`,
      rarity: result.win ? 'legendary' : 'common',
      value: result.value,
      price: bet,
      win: result.win
    });

    if (result.win && result.value >= 300) {
      pushFeed({
        user,
        item: { name: `Апгрейд x${mult}`, emoji: '⚡', rarity: 'legendary', value: result.value },
        caseName: 'Апгрейдер'
      });
    }
    save();
    return json(res, 200, {
      ok: true,
      win: result.win,
      value: result.value,
      chance: result.chance,
      realChance: upgradeChance(mult, s),
      balance: user.balance,
      net: result.win ? result.value - bet : -bet,
      stats: serializeUser(user).stats,
      spentItem: spentItem ? { name: spentItem.name, emoji: spentItem.emoji, value: spentItem.value } : null,
      levelUp,
      quests: questsInfo(user)
    });
  }

  // ---------- бонусы ----------
  if (path === '/daily' && method === 'POST') {
    if (throttled(user, 400)) return err(res, 'Слишком быстро');
    const r = claimDaily(user);
    if (!r.ok) return err(res, r.error, { nextAt: r.nextAt });
    return json(res, 200, { ok: true, amount: r.amount, balance: r.balance, streak: r.streak });
  }

  if (path === '/promo' && method === 'POST') {
    if (throttled(user, 400)) return err(res, 'Слишком быстро');
    const r = activatePromo(user, body?.code);
    if (!r.ok) return err(res, r.error);
    return json(res, 200, { ok: true, amount: r.amount, balance: r.balance });
  }

  // ---------- колесо, квесты, достижения, кэшбэк ----------
  if (path === '/extra') return json(res, 200, { ok: true, extra: extraState(user) });

  if (path === '/wheel/spin' && method === 'POST') {
    if (s.maintenance) return err(res, 'Тех. перерыв, скоро вернёмся');
    if (throttled(user, 350)) return err(res, 'Слишком быстро');
    const paid = !!body?.paid;
    if (paid) {
      if (user.balance < WHEEL_COST) return err(res, 'Недостаточно звёзд', { balance: user.balance });
      user.balance -= WHEEL_COST;
    } else {
      if (!wheelInfo(user).free) return err(res, 'Бесплатная прокрутка уже использована');
      markFreeSpin(user);
    }
    const index = pickWheel(paid);
    const prize = grantWheelPrize(user, index);
    pushHistory(user, {
      type: 'wheel',
      title: 'Колесо фортуны',
      emoji: '🎡',
      img: '',
      name: prize.prize.label,
      value: prize.prize.value,
      price: paid ? WHEEL_COST : 0,
      win: prize.prize.value >= (paid ? WHEEL_COST : 1)
    });
    save();
    return json(res, 200, {
      ok: true,
      index,
      prize: prize.prize,
      balance: user.balance,
      wheel: wheelInfo(user)
    });
  }

  if (path === '/quests/claim' && method === 'POST') {
    if (throttled(user, 400)) return err(res, 'Слишком быстро');
    const r = claimQuest(user, body?.id);
    if (!r.ok) return err(res, r.error);
    return json(res, 200, { ok: true, amount: r.amount, balance: r.balance, quests: questsInfo(user) });
  }

  if (path === '/achievements/claim' && method === 'POST') {
    if (throttled(user, 400)) return err(res, 'Слишком быстро');
    const r = claimAchievement(user, body?.id);
    if (!r.ok) return err(res, r.error);
    return json(res, 200, {
      ok: true,
      amount: r.amount,
      title: r.title,
      balance: r.balance,
      extra: extraState(user)
    });
  }

  if (path === '/cashback' && method === 'POST') {
    if (throttled(user, 400)) return err(res, 'Слишком быстро');
    const r = claimCashback(user);
    if (!r.ok) return err(res, r.error);
    return json(res, 200, { ok: true, amount: r.amount, balance: r.balance, cashback: cashbackInfo(user) });
  }

  // ---------- пополнение ----------
  if (path === '/deposit' && method === 'GET') {
    const amount = Math.max(s.minDeposit, Math.round(Number(url.searchParams.get('amount')) || s.minDeposit));
    const plan = calcGiftPlan(amount, s);
    const bonus = depositBonusInfo(user, plan.amount, s);
    return json(res, 200, { ok: true, plan, bonus, receiver: config.giftReceiver });
  }

  if (path === '/deposit' && method === 'POST') {
    if (throttled(user, 1000)) return err(res, 'Слишком быстро');
    const amount = Math.round(Number(body?.amount) || 0);
    if (amount < s.minDeposit) return err(res, `Минимум ${s.minDeposit} ⭐`);
    if (amount > 100000) return err(res, 'Слишком много, напиши в поддержку');
    const plan = calcGiftPlan(amount, s);
    const bonus = depositBonusInfo(user, plan.amount, s);
    const dep = {
      id: String(depositSeq()),
      userId: user.id,
      amount: plan.amount,
      total: plan.total,
      plan: plan.items,
      rate: plan.rate,
      bonus: bonus.bonus,
      bonusRate: bonus.rate,
      tierKey: bonus.tierKey,
      status: 'pending',
      createdAt: Date.now(),
      gift: body?.gift || ''
    };
    d.deposits.unshift(dep);
    log(`Заявка на пополнение #${dep.id}: ${displayName(user)} ${fmt(amount)}⭐`);
    save();
    notifyNewDeposit(dep, user);
    return json(res, 200, { ok: true, deposit: dep, plan, bonus });
  }

  if (path === '/deposits' && method === 'GET') {
    return json(res, 200, {
      ok: true,
      deposits: d.deposits.filter((x) => x.userId === user.id).slice(0, 15)
    });
  }

  // ---------- вывод ----------
  if (path === '/withdraw' && method === 'POST') {
    if (throttled(user, 1000)) return err(res, 'Слишком быстро');
    const methodName = String(body?.method || 'stars');
    if (!['stars', 'gift', 'nft'].includes(methodName)) return err(res, 'Неизвестный способ вывода');
    const target = String(body?.target || '').trim().slice(0, 200);
    if (!target) return err(res, 'Укажи @username или ссылку');
    const amount = methodName === 'stars' ? Math.round(Number(body?.amount) || 0) : 0;
    if (methodName === 'stars') {
      if (amount < s.minWithdraw) return err(res, `Минимальный вывод — ${s.minWithdraw} ⭐`);
      if (amount > user.balance) return err(res, 'Недостаточно звёзд');
      user.balance -= amount;
    }
    const wd = {
      id: String(withdrawalSeq()),
      userId: user.id,
      amount,
      method: methodName,
      target,
      status: 'pending',
      createdAt: Date.now()
    };
    d.withdrawals.unshift(wd);
    log(`Вывод #${wd.id}: ${displayName(user)} ${fmt(amount)}⭐ (${methodName})`);
    save();
    notifyNewWithdrawal(wd, user);
    return json(res, 200, { ok: true, withdrawal: wd, balance: user.balance });
  }

  if (path === '/withdrawals' && method === 'GET') {
    return json(res, 200, {
      ok: true,
      withdrawals: d.withdrawals.filter((x) => x.userId === user.id).slice(0, 15),
      inventory: serializeUser(user).inventory
    });
  }

  // ---------- бесплатный подарок за друзей ----------
  if (path === '/freegift' && method === 'POST') {
    if (throttled(user, 800)) return err(res, 'Слишком быстро');
    const info = refInfo(user, s);
    if (user.freeGift?.claimed) return err(res, 'Бесплатный подарок уже получен');
    if (!user.freeGift?.unlocked) {
      const need = Math.min(s.refRequired || 5, s.refCap || 4);
      if (info.credited < need) {
        const left = need - info.credited;
        return err(res, `Пригласи ещё ${left} ${left === 1 ? 'друга' : 'друзей'}`, { progress: `${info.credited}/${need}` });
      }
      user.freeGift.unlocked = true;
    }
    const gifts = [
      { name: 'Bear', emoji: '🧸', img: '/assets/gifts/bear.png', value: 15, rarity: 'common' },
      { name: 'Heart', emoji: '💝', img: '/assets/gifts/heart.png', value: 15, rarity: 'common' },
      { name: 'Rose', emoji: '🌹', img: '/assets/gifts/rose.png', value: 15, rarity: 'uncommon' }
    ];
    const gift = gifts[Math.floor(Math.random() * gifts.length)];
    user.freeGift.claimed = true;
    user.inventory = user.inventory || [];
    user.inventory.unshift({ ...gift, ts: Date.now(), source: 'free' });
    save();
    return json(res, 200, { ok: true, gift, inventory: serializeUser(user).inventory });
  }

  // ---------- админка ----------
  if (path.startsWith('/admin') && !isAdmin) return json(res, 403, { ok: false, error: 'Только для админа' });

  if (path === '/admin/overview' && method === 'GET') {
    const users = Object.values(d.users);
    const today = new Date().setHours(0, 0, 0, 0);
    const sum = (fn) => users.reduce((a, u) => a + fn(u), 0);
    return json(res, 200, {
      ok: true,
      stats: {
        users: users.length,
        newToday: users.filter((u) => u.createdAt >= today).length,
        activeToday: users.filter((u) => u.lastSeen >= today).length,
        balance: sum((u) => u.balance),
        wagered: sum((u) => u.stats.wagered),
        won: sum((u) => u.stats.won),
        deposited: sum((u) => u.stats.deposited),
        withdrawn: sum((u) => u.stats.withdrawn),
        revenue: sum((u) => u.stats.wagered - u.stats.won),
        cases: sum((u) => u.stats.cases),
        upgrades: sum((u) => u.stats.upgrades)
      },
      pending: {
        deposits: d.deposits.filter((x) => x.status === 'pending').length,
        withdrawals: d.withdrawals.filter((x) => x.status === 'pending').length
      },
      settings: s,
      deposits: d.deposits.slice(0, 30),
      withdrawals: d.withdrawals.slice(0, 30),
      logs: d.logs.slice(0, 40),
      online: onlineCount()
    });
  }

  if (path === '/admin/deposit' && method === 'POST') {
    const action = body?.action;
    if (action === 'approve') {
      const r = approveDeposit(body.id, user.id);
      if (!r) return err(res, 'Заявка не найдена или уже обработана');
      return json(res, 200, { ok: true, deposit: r.dep, credit: r.credit });
    }
    if (action === 'reject') {
      const dep = rejectDeposit(body.id, user.id, body.reason || '');
      if (!dep) return err(res, 'Заявка не найдена');
      return json(res, 200, { ok: true, deposit: dep });
    }
    return err(res, 'Неизвестное действие');
  }

  if (path === '/admin/withdrawal' && method === 'POST') {
    if (body?.action === 'approve') {
      const wd = approveWithdrawal(body.id, user.id);
      if (!wd) return err(res, 'Заявка не найдена');
      return json(res, 200, { ok: true, withdrawal: wd });
    }
    if (body?.action === 'reject') {
      const wd = rejectWithdrawal(body.id, user.id, body.reason || '');
      if (!wd) return err(res, 'Заявка не найдена');
      return json(res, 200, { ok: true, withdrawal: wd });
    }
    return err(res, 'Неизвестное действие');
  }

  if (path === '/admin/users' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    let list = Object.values(d.users);
    if (q) {
      list = list.filter(
        (u) =>
          u.password.toLowerCase().includes(q) ||
          u.id.includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          (u.firstName || '').toLowerCase().includes(q)
      );
    }
    ensureAvatars(list);
    return json(res, 200, {
      ok: true,
      total: list.length,
      users: list.slice(0, 40).map((u) => ({
        id: u.id,
        password: u.password,
        name: displayName(u),
        photo: u.photo,
        balance: u.balance,
        banned: u.banned,
        admin: u.admin,
        hidden: !!u.hidden,
        createdAt: u.createdAt,
        lastSeen: u.lastSeen,
        stats: u.stats,
        net: u.stats.won - u.stats.wagered,
        freeGift: u.freeGift
      }))
    });
  }

  if (path === '/admin/user' && method === 'GET') {
    const target = getUser(url.searchParams.get('id'));
    if (!target) return err(res, 'Юзер не найден');
    const full = serializeUser(target);
    full.inventory = (target.inventory || []).map((i) => ({ ...i }));
    full.ref = target.ref || null;
    full.quests = target.quests || null;
    full.ach = target.ach || [];
    full.level = target.level || 1;
    full.photo = target.photo;
    full.username = target.username;
    full.firstName = target.firstName;
    full.createdAt = target.createdAt;
    full.lastSeen = target.lastSeen;
    return json(res, 200, {
      ok: true,
      user: full,
      deposits: d.deposits.filter((x) => x.userId === target.id).slice(0, 15),
      withdrawals: d.withdrawals.filter((x) => x.userId === target.id).slice(0, 15),
      logs: d.logs.filter((x) => String(x.text).includes(target.id)).slice(0, 15),
      catalog: Object.entries(ART).map(([key, a]) => ({ key, name: a.name, img: a.img, nft: !!a.holo }))
    });
  }

  if (path === '/admin/impersonate' && method === 'GET') {
    const target = getUser(url.searchParams.get('id'));
    if (!target) return err(res, 'Юзер не найден');
    const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const base = String(config.publicUrl || '').replace(/\/+$/, '');
    return json(res, 200, {
      ok: true,
      url: `${base}/?as=${encodeURIComponent(target.id)}&exp=${exp}&k=${ownerSign(target.id, exp)}`,
      exp
    });
  }

  if (path === '/admin/user' && method === 'POST') {
    const target = getUser(body?.id);
    if (!target) return err(res, 'Юзер не найден');
    const action = body?.action;
    if (action === 'ban') target.banned = true;
    else if (action === 'unban') target.banned = false;
    else if (action === 'balance') target.balance = Math.max(0, Math.round(Number(body.value) || 0));
    else if (action === 'addBalance') target.balance = Math.max(0, target.balance + Math.round(Number(body.value) || 0));
    else if (action === 'password') {
      const next = String(body.value || '').trim();
      target.password = /^[A-Za-z0-9_-]{4,32}$/.test(next) ? next : makePassword();
    }
    else if (action === 'unlockFreeGift') target.freeGift = { unlocked: true, claimed: !!body.claimed };
    else if (action === 'toggleAdmin') target.admin = !target.admin;
    else if (action === 'grantAdmin') target.admin = true;
    else if (action === 'revokeAdmin') target.admin = false;
    else if (action === 'hide') target.hidden = true;
    else if (action === 'unhide') target.hidden = false;
    else if (action === 'addItem') {
      const art = ART[body.key];
      if (!art) return err(res, 'Неизвестный предмет');
      target.inventory = target.inventory || [];
      target.inventory.unshift({
        name: art.name,
        emoji: art.emoji,
        img: art.img,
        value: Math.max(0, Math.round(Number(body.value) || 0)),
        rarity: art.holo ? 'nft' : 'rare',
        ts: Date.now(),
        source: 'admin'
      });
    } else if (action === 'removeItem') {
      target.inventory = (target.inventory || []).filter((i) => String(i.ts) !== String(body.ts));
    } else if (action === 'clearInventory') target.inventory = [];
    else if (action === 'resetStats') {
      const keep = target.stats.deposited;
      target.stats = {
        cases: 0, upgrades: 0, upgradesWon: 0, wagered: 0, won: 0, bestWin: 0,
        deposited: keep, withdrawn: 0, maxWinStreak: 0, dailyStreak: 0
      };
      target.lossStreak = 0;
    } else if (action === 'resetAccount') {
      target.balance = 0;
      target.inventory = [];
      target.lossStreak = 0;
      target.stats = {
        cases: 0, upgrades: 0, upgradesWon: 0, wagered: 0, won: 0, bestWin: 0,
        deposited: 0, withdrawn: 0, maxWinStreak: 0, dailyStreak: 0
      };
      target.quests = { day: '', cases: 0, upgrades: 0, wins: 0, deposit: 0, claimed: [] };
      target.ach = [];
      target.history = [];
      target.ref = { by: null, credited: 0, pending: 0, reward: 0, raw: 0, friends: [] };
      target.cashback = { pool: 0, last: 0 };
      target.freeGift = { unlocked: false, claimed: false };
    } else return err(res, 'Неизвестное действие');
    log(`Владелец ${displayName(user)}: ${action} для ${displayName(target)}`);
    save();
    return json(res, 200, { ok: true, user: serializeUser(target) });
  }

  if (path === '/admin/promo' && method === 'POST') {
    const code = (body?.code || '').trim().toUpperCase().replace(/\s+/g, '') || `HG${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const amount = Math.max(1, Math.round(Number(body?.amount) || 10));
    const uses = Math.max(1, Math.round(Number(body?.uses) || 1));
    d.promos[code] = {
      code,
      amount,
      usesLeft: uses,
      uses,
      minDeposit: Math.max(0, Math.round(Number(body?.minDeposit) || 0)),
      expires: body?.days ? Date.now() + Number(body.days) * 86400000 : 0,
      createdAt: Date.now()
    };
    save();
    return json(res, 200, { ok: true, promo: d.promos[code] });
  }

  if (path === '/admin/promos' && method === 'GET') {
    return json(res, 200, { ok: true, promos: Object.values(d.promos).slice(-50).reverse() });
  }

  if (path === '/admin/settings' && method === 'POST') {
    const allowed = {
      winRate: [0.05, 0.49],
      houseEdge: [0, 0.5],
      pity: [2, 20],
      newbieBoost: [0, 0.3],
      rigging: [0.2, 2],
      jackpotChance: [0, 0.05],
      minDeposit: [10, 1000],
      minWithdraw: [25, 10000],
      refRequired: [1, 50],
      refCap: [1, 49],
      dailyBase: [1, 100],
      refReward: [0, 100],
      upgraderMax: [5, 100]
    };
    const patch = body?.patch || {};
    for (const [k, [min, max]] of Object.entries(allowed)) {
      if (k in patch) s[k] = clamp(Number(patch[k]) || 0, min, max);
    }
    if ('maintenance' in patch) s.maintenance = !!patch.maintenance;
    if ('fakeFeed' in patch) s.fakeFeed = !!patch.fakeFeed;
    if ('depositBonus' in patch) s.depositBonus = !!patch.depositBonus;
    log(`Админ ${displayName(user)} обновил настройки`);
    save();
    return json(res, 200, { ok: true, settings: s });
  }

  if (path === '/admin/broadcast' && method === 'POST') {
    const text = String(body?.text || '').trim();
    if (!text) return err(res, 'Пустой текст');
    const result = await broadcast(text);
    return json(res, 200, { ok: true, sent: result.sent, failed: result.failed });
  }

  if (path === '/admin/fakefeed' && method === 'POST') {
    const entry = makeFakeFeedEntry();
    d.feed.unshift(entry);
    if (d.feed.length > 60) d.feed.length = 60;
    save();
    return json(res, 200, { ok: true, entry });
  }

  return json(res, 404, { ok: false, error: 'Не найдено' });
}

function depositSeq() {
  const d = getDb();
  d.seq.deposit = (d.seq.deposit || 1) + 1;
  return String(d.seq.deposit - 1).padStart(4, '0');
}
function withdrawalSeq() {
  const d = getDb();
  d.seq.withdrawal = (d.seq.withdrawal || 1) + 1;
  return String(d.seq.withdrawal - 1).padStart(4, '0');
}
