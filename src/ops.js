import { getDb, save, getUser, log, displayName, findUserByPassword } from './store.js';
import { sendMessage } from './tg.js';
import { dailyInfo } from './game.js';
import { bumpQuest } from './extra.js';

export const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function attachReferral(user, password) {
  const d = getDb();
  if (user.ref?.by) return;
  const inviter = findUserByPassword(password);
  if (!inviter || inviter.id === user.id) return;
  user.ref = user.ref || { raw: 0, by: null };
  user.ref.by = inviter.id;
  inviter.ref = inviter.ref || { raw: 0, credited: 0, by: null };
  inviter.ref.raw = (inviter.ref.raw || 0) + 1;
  inviter.ref.friends = inviter.ref.friends || [];
  inviter.ref.friends.push({
    id: user.id,
    name: displayName(user),
    ts: Date.now(),
    counted: inviter.ref.raw % 2 === 1
  });
  const credited = Math.min(d.settings.refCap || 4, Math.ceil(inviter.ref.raw / 2));
  if (credited > (inviter.ref.credited || 0)) {
    const reward = d.settings.refReward || 5;
    inviter.ref.credited = credited;
    inviter.balance += reward;
    log(`Реферал: ${displayName(inviter)} +${reward}⭐ (${credited}/${d.settings.refRequired})`);
    sendMessage(
      inviter.id,
      `👥 <b>По твоей ссылке зашёл друг!</b>\n\n` +
        `Бонус: <b>+${reward} ⭐</b>\n` +
        `Прогресс бесплатного подарка: <b>${credited}/${d.settings.refRequired}</b>`
    ).catch(() => {});
  }
  save();
}

export function findDeposit(id) {
  return getDb().deposits.find((d) => String(d.id) === String(id)) || null;
}
export function findWithdrawal(id) {
  return getDb().withdrawals.find((w) => String(w.id) === String(id)) || null;
}

export function approveDeposit(id, adminId) {
  const d = getDb();
  const dep = findDeposit(id);
  if (!dep || dep.status !== 'pending') return null;
  const user = getUser(dep.userId);
  if (!user) return null;

  dep.status = 'approved';
  dep.approvedAt = Date.now();
  dep.adminId = String(adminId || '');

  const credit = dep.amount + (dep.bonus || 0);
  user.balance += credit;
  user.stats.deposits += 1;
  user.stats.deposited += dep.amount;
  bumpQuest(user, 'deposit', dep.amount);
  if (dep.tierKey && !user.depositTiers.includes(dep.tierKey)) user.depositTiers.push(dep.tierKey);

  log(`Пополнение #${dep.id}: ${displayName(user)} +${fmt(credit)}⭐`);
  save();

  sendMessage(
    user.id,
    `✅ <b>Пополнение зачислено</b>\n\n` +
      `Сумма: <b>${fmt(dep.amount)} ⭐</b>\n` +
      (dep.bonus ? `Бонус: <b>+${fmt(dep.bonus)} ⭐</b>\n` : '') +
      `Итого на балансе: <b>${fmt(credit)} ⭐</b>\n\n` +
      `Баланс: <b>${fmt(user.balance)} ⭐</b>\nОткрывай кейсы — удача уже рядом 🍀`
  ).catch(() => {});

  return { dep, user, credit };
}

export function rejectDeposit(id, adminId, reason = '') {
  const dep = findDeposit(id);
  if (!dep || dep.status !== 'pending') return null;
  const user = getUser(dep.userId);
  dep.status = 'rejected';
  dep.rejectedAt = Date.now();
  dep.adminId = String(adminId || '');
  dep.reason = reason;
  log(`Пополнение #${dep.id} отклонено`);
  save();
  if (user) {
    sendMessage(
      user.id,
      `⚠️ <b>Пополнение #${dep.id} не подтверждено</b>\n\n` +
        `Сумма: <b>${fmt(dep.amount)} ⭐</b>\n` +
        (reason ? `Причина: ${esc(reason)}\n` : '') +
        `Напиши в поддержку или создай заявку заново.`
    ).catch(() => {});
  }
  return dep;
}

export function approveWithdrawal(id, adminId) {
  const d = getDb();
  const wd = findWithdrawal(id);
  if (!wd || wd.status !== 'pending') return null;
  const user = getUser(wd.userId);
  wd.status = 'paid';
  wd.paidAt = Date.now();
  wd.adminId = String(adminId || '');
  if (user) {
    user.stats.withdrawn += wd.amount || 0;
    sendMessage(
      user.id,
      `💸 <b>Вывод #${wd.id} отправлен</b>\n\n` +
        `Сумма: <b>${fmt(wd.amount)} ⭐</b>\nСпособ: <b>${esc(wd.method)}</b>\n` +
        `Зачисление — до 24 часов.`
    ).catch(() => {});
  }
  log(`Вывод #${wd.id}: выплачен ${fmt(wd.amount)}⭐`);
  save();
  return wd;
}

export function rejectWithdrawal(id, adminId, reason = '') {
  const wd = findWithdrawal(id);
  if (!wd || wd.status !== 'pending') return null;
  const user = getUser(wd.userId);
  wd.status = 'rejected';
  wd.rejectedAt = Date.now();
  wd.adminId = String(adminId || '');
  wd.reason = reason;
  if (user) {
    user.balance += wd.amount || 0;
    sendMessage(
      user.id,
      `⚠️ <b>Вывод #${wd.id} отклонён</b>\n\n` +
        `Сумма <b>${fmt(wd.amount)} ⭐</b> возвращена на баланс.\n` +
        (reason ? `Причина: ${esc(reason)}` : '')
    ).catch(() => {});
  }
  log(`Вывод #${wd.id} отклонён`);
  save();
  return wd;
}

/** Активация промокода — общая для бота и мини-аппа. */
export function activatePromo(user, rawCode) {
  const d = getDb();
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { ok: false, error: 'Введи промокод' };
  const promo = Object.hasOwn(d.promos, code) ? d.promos[code] : null;
  if (!promo) return { ok: false, error: 'Промокод не найден' };
  if (promo.expires && Date.now() > promo.expires) return { ok: false, error: 'Промокод истёк' };
  if (promo.usesLeft <= 0) return { ok: false, error: 'Промокод закончился' };
  const key = `${code}:${user.id}`;
  if (Object.hasOwn(d.promoUses, key)) return { ok: false, error: 'Ты уже активировал этот промокод' };
  if (promo.minDeposit && user.stats.deposited < promo.minDeposit) {
    return { ok: false, error: `Промокод для пополнений от ${promo.minDeposit} ⭐` };
  }
  promo.usesLeft -= 1;
  d.promoUses[key] = Date.now();
  user.balance += promo.amount;
  user.stats.promoUsed += 1;
  log(`Промокод ${code}: ${displayName(user)} +${promo.amount}⭐`);
  save();
  return { ok: true, amount: promo.amount, balance: user.balance };
}

/** Ежедневный бонус — общий для бота и мини-аппа. */
export function claimDaily(user) {
  const d = getDb();
  const info = dailyInfo(user, d.settings);
  if (!info.ready) return { ok: false, error: 'Бонус ещё не готов', nextAt: info.nextAt };
  user.balance += info.amount;
  user.stats.dailyStreak = info.streak + 1;
  user.stats.dailyLast = Date.now();
  save();
  return { ok: true, amount: info.amount, balance: user.balance, streak: user.stats.dailyStreak };
}
