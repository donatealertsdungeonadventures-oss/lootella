import { config, hasRealToken } from './env.js';
import {
  getDb, save, getUser, upsertTelegramUser, findUserByPassword, log, displayName, makePassword,
  isAdmin, isHiddenUser
} from './store.js';
import {
  tg, sendMessage, editMessage, answerCb, getMe, setMyCommands, webAppButton, sleep
} from './tg.js';
import {
  approveDeposit, rejectDeposit, approveWithdrawal, rejectWithdrawal, activatePromo,
  claimDaily, findDeposit, findWithdrawal, attachReferral, fmt
} from './ops.js';
import { ensureAvatar } from './avatars.js';
import { ownerUrl } from './owner.js';

export const botState = { started: false, username: '', me: null, offset: 0 };

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const isAdminUser = (user) => isAdmin(user);

function adminTargets() {
  const ids = new Set(config.adminIds.map(String));
  for (const u of Object.values(getDb().users)) {
    if (isAdmin(u) && /^\d+$/.test(String(u.id))) ids.add(String(u.id));
  }
  return [...ids];
}

function refLink(user) {
  return botState.username ? `https://t.me/${botState.username}?start=ref_${user.password}` : '';
}

function inviteKeyboard(user) {
  const link = refLink(user);
  const rows = [[webAppButton('🚀 Открыть Lootella')]];
  if (link) {
    rows.push([
      {
        text: '👥 Пригласить друга',
        url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Залетай в Lootella — кейсы с подарками ⭐')}`
      }
    ]);
  }
  rows.push([{ text: '💳 Как пополнить', callback_data: 'how' }]);
  return { inline_keyboard: rows };
}

function startText(user, isNew) {
  const bonus = getDb().settings.welcomeBonus;
  const ref = user.ref || {};
  const credited = Math.min(getDb().settings.refCap, Math.ceil((ref.raw || 0) / 2));
  return (
    `⭐<b>Lootella</b> — лучше чем просто бот.\n\n` +
    `Кейсы с подарками от <b>25 ⭐</b> до NFT, апгрейдер, живая лента дропов и жирные бонусы к пополнению.\n\n` +
    (isNew ? `🎁 Приветственный бонус: <b>+${bonus} ⭐</b> уже на балансе\n\n` : '') +
    `🔑 Твой пароль: <code>${esc(user.password)}</code>\n` +
    `<i>Он заменяет ID — по нему тебя найдёт поддержка. Не теряй.</i>\n\n` +
    `💫 Баланс: <b>${fmt(user.balance)} ⭐</b>\n` +
    `🎁 Бесплатный подарок: <b>${credited}/${getDb().settings.refRequired}</b> друзей` +
    (config.isHttps ? '' : `\n\n🔗 Открыть: <a href="${config.publicUrl}">${config.publicUrl}</a>`)
  );
}

function balanceText(user) {
  const st = user.stats;
  return (
    `💫 <b>Твой профиль</b>\n\n` +
    `Баланс: <b>${fmt(user.balance)} ⭐</b>\n` +
    `Пароль: <code>${esc(user.password)}</code>\n\n` +
    `📦 Кейсов открыто: <b>${st.cases}</b>\n` +
    `⚡ Апгрейдов: <b>${st.upgrades}</b> (удачных: <b>${st.upgradesWon}</b>)\n` +
    `🏆 Лучший приз: <b>${fmt(st.bestWin)} ⭐</b>`
  );
}

function depositText() {
  return (
    `💳 <b>Пополнение подарками</b>\n\n` +
    `1. Открой вкладку «Пополнить» в мини-аппе\n` +
    `2. Бот сам посчитает, <b>какие именно подарки</b> и в каком количестве отправить\n` +
    `3. Перекинь их на <b>@${esc(config.giftReceiver)}</b>\n` +
    `4. Нажми «Я отправил» — заявка уйдёт на проверку, зачисление до 15 минут\n\n` +
    `Минимум — <b>${getDb().settings.minDeposit} ⭐</b>. Комиссия уже учтена в подсказке.\n` +
    `За первое пополнение — <b>+20%</b> бонусом 🎁`
  );
}

export async function notifyNewDeposit(dep, user) {
  const targets = adminTargets();
  if (!targets.length) {
    log(`Заявка #${dep.id} создана, но ADMIN_IDS не заданы`);
    return;
  }
  const lines = (dep.plan || [])
    .map((p) => `   • <b>${p.count}×</b> ${p.emoji || '🎁'} ${esc(p.name || 'Подарок')} — ${p.price} ⭐`)
    .join('\n');
  const text =
    `💳 <b>Заявка на пополнение #${dep.id}</b>\n\n` +
    `👤 ${esc(displayName(user))} (${esc(user.firstName)})\n` +
    `🔑 <code>${esc(user.password)}</code>\n\n` +
    `📦 Отправить: <b>${fmt(dep.total)} ⭐</b>\n${lines}\n\n` +
    `💰 К зачислению: <b>${fmt(dep.amount)} ⭐</b>\n` +
    `🧾 Комиссия: ${fmt(dep.total - dep.amount)} ⭐\n` +
    `🎁 Бонус: +${fmt(dep.bonus)} ⭐ (${Math.round((dep.bonusRate || 0) * 100)}%)\n\n` +
    `Получатель: <b>@${esc(config.giftReceiver)}</b>`;
  const markup = {
    inline_keyboard: [
      [{ text: '✅ Зачислить', callback_data: `dep:ok:${dep.id}` }],
      [{ text: '❌ Отклонить', callback_data: `dep:no:${dep.id}` }],
      [{ text: '👤 Профиль игрока', callback_data: `usr:${user.id}` }]
    ]
  };
  for (const admin of targets) sendMessage(admin, text, { reply_markup: markup }).catch(() => {});
}

export async function notifyNewWithdrawal(wd, user) {
  const targets = adminTargets();
  if (!targets.length) return;
  const text =
    `💸 <b>Заявка на вывод #${wd.id}</b>\n\n` +
    `👤 ${esc(displayName(user))}\n` +
    `🔑 <code>${esc(user.password)}</code>\n\n` +
    `Сумма: <b>${fmt(wd.amount)} ⭐</b>\n` +
    `Способ: <b>${esc(wd.method)}</b>\n` +
    `Куда: <code>${esc(wd.target)}</code>\n\n` +
    `Баланс игрока: ${fmt(user.balance)} ⭐ · всего выиграно: ${fmt(user.stats.won)} ⭐`;
  const markup = {
    inline_keyboard: [
      [{ text: '✅ Выплатить', callback_data: `wd:ok:${wd.id}` }],
      [{ text: '❌ Отклонить (вернуть на баланс)', callback_data: `wd:no:${wd.id}` }],
      [{ text: '👤 Профиль игрока', callback_data: `usr:${user.id}` }]
    ]
  };
  for (const admin of targets) sendMessage(admin, text, { reply_markup: markup }).catch(() => {});
}

export async function broadcast(text) {
  const d = getDb();
  let sent = 0;
  let failed = 0;
  for (const user of Object.values(d.users)) {
    if (user.banned) continue;
    const res = await sendMessage(user.id, text);
    if (res) sent++;
    else failed++;
    await sleep(40);
  }
  log(`Рассылка: ${sent} доставлено, ${failed} ошибок`);
  return { sent, failed };
}

async function adminMenu(chatId, user) {
  const d = getDb();
  const users = Object.values(d.users);
  const today = new Date().setHours(0, 0, 0, 0);
  const revenue = users.reduce((a, u) => a + (u.stats.wagered - u.stats.won), 0);
  const dep = users.reduce((a, u) => a + u.stats.deposited, 0);
  const pendingDep = d.deposits.filter((x) => x.status === 'pending').length;
  const pendingWd = d.withdrawals.filter((x) => x.status === 'pending').length;
  const text =
    `🛠 <b>Админ-панель Lootella</b>\n\n` +
    `👥 Юзеров: <b>${users.length}</b> (сегодня +${users.filter((u) => u.createdAt >= today).length})\n` +
    `💫 Балансы: <b>${fmt(users.reduce((a, u) => a + u.balance, 0))} ⭐</b>\n` +
    `📥 Пополнено: <b>${fmt(dep)} ⭐</b>\n` +
    `🎰 Оборот: <b>${fmt(users.reduce((a, u) => a + u.stats.wagered, 0))} ⭐</b>\n` +
    `📈 Профит: <b>${fmt(revenue)} ⭐</b>\n\n` +
    `💳 Заявок на пополнение: <b>${pendingDep}</b>\n` +
    `💸 Заявок на вывод: <b>${pendingWd}</b>`;
  const kb = {
    inline_keyboard: [
      [
        { text: `💳 Пополнения (${pendingDep})`, callback_data: 'adm:deposits' },
        { text: `💸 Выводы (${pendingWd})`, callback_data: 'adm:withdrawals' }
      ],
      [webAppButton('🖥 Открыть админ-панель', '/#admin')]
    ]
  };
  return sendMessage(chatId, text, { reply_markup: kb });
}

async function sendDepositsList(chatId) {
  const d = getDb();
  const list = d.deposits.filter((x) => x.status === 'pending').slice(0, 10);
  if (!list.length) return sendMessage(chatId, '💳 Новых заявок на пополнение нет');
  for (const dep of list) {
    const user = getUser(dep.userId);
    await notifyNewDeposit(dep, user || { id: dep.userId, password: '—', firstName: 'Игрок' });
  }
}

async function sendWithdrawalsList(chatId) {
  const d = getDb();
  const list = d.withdrawals.filter((x) => x.status === 'pending').slice(0, 10);
  if (!list.length) return sendMessage(chatId, '💸 Новых заявок на вывод нет');
  for (const wd of list) {
    const user = getUser(wd.userId);
    await notifyNewWithdrawal(wd, user || { id: wd.userId, password: '—', firstName: 'Игрок', stats: {} });
  }
}

function resolveUser(query) {
  if (!query) return null;
  return findUserByPassword(query) || getUser(query) || null;
}

async function handleMessage(msg) {  const from = msg.from;
  if (!from || from.is_bot) return;
  const { user, isNew } = upsertTelegramUser({ ...from, photo_url: '' });
  ensureAvatar(user).catch(() => {});
  if (user.banned) {
    await sendMessage(msg.chat.id, '🚫 Аккаунт заблокирован. Напиши в поддержку.');
    return;
  }
  const text = (msg.text || '').trim();
  const chatId = msg.chat.id;

  if (!text.startsWith('/')) return;
  const parts = text.split(/\s+/);
  const cmd = parts[0].split('@')[0].toLowerCase();
  const args = parts.slice(1);

  const adminCommands = new Set([
    '/admin', '/stats', '/ok', '/no', '/wok', '/wno', '/give', '/take',
    '/user', '/login', '/ban', '/unban', '/newpass', '/promonew', '/broadcast'
  ]);
  if (adminCommands.has(cmd)) {
    if (!isAdminUser(user)) return;
    if (msg.chat.type !== 'private' && msg.chat.id !== from.id) {
      await sendMessage(chatId, 'Админ-команды работают только в личке с ботом.');
      return;
    }
  }

  if (cmd === '/start') {
    if (isNew && !user.bonusClaimed) {
      const bonus = getDb().settings.welcomeBonus || 0;
      if (bonus > 0) {
        user.balance += bonus;
        user.bonusClaimed = true;
        save();
      }
    }
    if (args[0]?.startsWith('ref_')) attachReferral(user, args[0].slice(4));
    await sendMessage(chatId, startText(user, isNew), { reply_markup: inviteKeyboard(user) });
    return;
  }

  if (cmd === '/app' || cmd === '/play') {
    await sendMessage(chatId, '🚀 <b>Lootella</b> ждёт тебя.\n\nОткрывай мини-апп и забирай первый кейс.', {
      reply_markup: inviteKeyboard(user)
    });
    return;
  }

  if (cmd === '/balance' || cmd === '/me') {
    await sendMessage(chatId, balanceText(user), { reply_markup: inviteKeyboard(user) });
    return;
  }

  if (cmd === '/password') {
    await sendMessage(chatId, `🔑 Твой пароль: <code>${esc(user.password)}</code>\n\nОн заменяет ID. По нему поддержка найдёт твой аккаунт.`);
    return;
  }

  if (cmd === '/ref' || cmd === '/invite') {
    const s = getDb().settings;
    const raw = user.ref?.raw || 0;
    const credited = Math.min(s.refCap, Math.ceil(raw / 2));
    await sendMessage(
      chatId,
      `👥 <b>Друзья</b>\n\n` +
        `Прогресс: <b>${credited}/${s.refRequired}</b>\n` +
        `Пришло по ссылке: ${raw}\n\n` +
        `За каждого засчитанного друга — <b>+${s.refReward} ⭐</b> на баланс.\n` +
        `Собери ${s.refRequired} и забери бесплатный подарок 🎁\n\n` +
        `Твоя ссылка:\n<code>${refLink(user)}</code>`
    );
    return;
  }

  if (cmd === '/daily') {
    const r = claimDaily(user);
    await sendMessage(
      chatId,
      r.ok
        ? `🎁 <b>Ежедневный бонус получен</b>\n\n+<b>${fmt(r.amount)} ⭐</b>\nБаланс: <b>${fmt(r.balance)} ⭐</b>\nДней подряд: <b>${r.streak}</b>`
        : '⏳ Бонус уже получен. Возвращайся завтра — стрик растёт, бонус тоже.'
    );
    return;
  }

  if (cmd === '/promo') {
    const r = activatePromo(user, args[0]);
    await sendMessage(
      chatId,
      r.ok
        ? `✅ Промокод активирован: <b>+${fmt(r.amount)} ⭐</b>\nБаланс: <b>${fmt(r.balance)} ⭐</b>`
        : `⚠️ ${esc(r.error)}`
    );
    return;
  }

  if (cmd === '/help') {
    await sendMessage(
      chatId,
      `ℹ️ <b>Что умеет Lootella</b>\n\n` +
        `/app — открыть мини-апп\n` +
        `/balance — баланс и статистика\n` +
        `/daily — ежедневный бонус\n` +
        `/promo КОД — активировать промокод\n` +
        `/ref — ссылка и прогресс друзей\n` +
        `/password — твой пароль\n\n` +
        `Пополнение — подарками на <b>@${esc(config.giftReceiver)}</b>, от ${getDb().settings.minDeposit} ⭐.`
    );
    return;
  }

  if (cmd === '/admin' || cmd === '/stats') {
    if (!isAdminUser(user)) return;
    await adminMenu(chatId, user);
    return;
  }

  if (cmd === '/ok' || cmd === '/no') {
    if (!isAdminUser(user)) return;
    const dep = findDeposit(args[0]);
    if (!dep) return sendMessage(chatId, 'Заявка не найдена');
    if (cmd === '/ok') {
      const r = approveDeposit(dep.id, user.id);
      await sendMessage(chatId, r ? `✅ Заявка #${dep.id} зачислена (+${fmt(r.credit)} ⭐)` : 'Уже обработана');
    } else {
      const r = rejectDeposit(dep.id, user.id);
      await sendMessage(chatId, r ? `❌ Заявка #${dep.id} отклонена` : 'Уже обработана');
    }
    return;
  }

  if (cmd === '/wok' || cmd === '/wno') {
    if (!isAdminUser(user)) return;
    const wd = findWithdrawal(args[0]);
    if (!wd) return sendMessage(chatId, 'Заявка не найдена');
    if (cmd === '/wok') {
      const r = approveWithdrawal(wd.id, user.id);
      await sendMessage(chatId, r ? `✅ Вывод #${wd.id} отмечен выплаченным` : 'Уже обработана');
    } else {
      const r = rejectWithdrawal(wd.id, user.id);
      await sendMessage(chatId, r ? `↩️ Вывод #${wd.id} отклонён, звёзды вернулись на баланс` : 'Уже обработана');
    }
    return;
  }

  if (cmd === '/give' || cmd === '/take') {
    if (!isAdminUser(user)) return;
    const target = resolveUser(args[0]);
    const amount = Math.round(Number(args[1]) || 0);
    if (!target || !amount) return sendMessage(chatId, 'Формат: <code>/give HG-XXXX-XXXX 100</code>');
    const delta = cmd === '/give' ? amount : -amount;
    target.balance = Math.max(0, target.balance + delta);
    save();
    log(`Админ ${displayName(user)}: ${cmd} ${amount}⭐ → ${displayName(target)}`);
    await sendMessage(
      chatId,
      `${delta > 0 ? '✅' : '➖'} ${esc(displayName(target))}: <b>${delta > 0 ? '+' : ''}${fmt(delta)} ⭐</b>\nБаланс: ${fmt(target.balance)} ⭐`
    );
    sendMessage(
      target.id,
      delta > 0
        ? `🎁 Тебе начислено <b>${fmt(amount)} ⭐</b>\nБаланс: <b>${fmt(target.balance)} ⭐</b>`
        : `➖ Списано <b>${fmt(amount)} ⭐</b>\nБаланс: <b>${fmt(target.balance)} ⭐</b>`
    ).catch(() => {});
    return;
  }

  if (cmd === '/user') {
    if (!isAdminUser(user)) return;
    const target = resolveUser(args[0]);
    if (!target) return sendMessage(chatId, 'Формат: <code>/user HG-XXXX-XXXX</code> или id / @username');
    const inv = target.inventory || [];
    await sendMessage(
      chatId,
      `👤 <b>${esc(displayName(target))}</b>\n` +
        `ID: <code>${esc(target.id)}</code>\n` +
        `Пароль: <code>${esc(target.password)}</code>\n` +
        `Баланс: <b>${fmt(target.balance)} ⭐</b>\n` +
        `Кейсов: ${fmt(target.stats.cases)} · апгрейдов: ${fmt(target.stats.upgrades)}\n` +
        `Оборот: ${fmt(target.stats.wagered)} ⭐ · выиграно: ${fmt(target.stats.won)} ⭐\n` +
        `Пополнено: ${fmt(target.stats.deposited)} ⭐ · вывод: ${fmt(target.stats.withdrawn)} ⭐\n` +
        `Инвентарь: ${inv.length} предметов\n` +
        `Друзей: ${fmt(target.ref?.raw || 0)} (засчитано ${fmt(target.ref?.credited || 0)})\n` +
        `Статус: ${target.banned ? '🚫 забанен' : '✅ активен'}${isAdmin(target) ? ' · владелец' : ''}`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '👤 Войти в аккаунт', url: ownerUrl(target.id) }],
            [{ text: '🛠 Админ-панель', web_app: { url: config.publicUrl } }]
          ]
        }
      }
    );
    return;
  }

  if (cmd === '/login') {
    if (!isAdminUser(user)) return;
    const target = resolveUser(args[0]);
    if (!target) return sendMessage(chatId, 'Формат: <code>/login HG-XXXX-XXXX</code>');
    await sendMessage(chatId, `🔓 Ссылка входа в аккаунт ${esc(displayName(target))} (7 дней):\n${ownerUrl(target.id)}`, {
      reply_markup: { inline_keyboard: [[{ text: 'Войти как игрок', url: ownerUrl(target.id) }]] }
    });
    return;
  }

  if (cmd === '/ban' || cmd === '/unban') {
    if (!isAdminUser(user)) return;
    const target = resolveUser(args[0]);
    if (!target) return sendMessage(chatId, 'Юзер не найден');
    target.banned = cmd === '/ban';
    save();
    await sendMessage(chatId, `${target.banned ? '🚫 Забанен' : '✅ Разбанен'}: ${esc(displayName(target))}`);
    return;
  }

  if (cmd === '/newpass') {
    if (!isAdminUser(user)) return;
    const target = resolveUser(args[0]);
    if (!target) return sendMessage(chatId, 'Юзер не найден');
    target.password = makePassword();
    save();
    await sendMessage(chatId, `🔑 Новый пароль ${esc(displayName(target))}: <code>${target.password}</code>`);
    return;
  }

  if (cmd === '/promonew') {
    if (!isAdminUser(user)) return;
    const d = getDb();
    const code = (args[0] || '').toUpperCase() || `HG${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const amount = Math.round(Number(args[1]) || 10);
    const uses = Math.round(Number(args[2]) || 1);
    d.promos[code] = {
      code,
      amount,
      usesLeft: uses,
      uses,
      minDeposit: Math.round(Number(args[3]) || 0),
      expires: 0,
      createdAt: Date.now()
    };
    save();
    await sendMessage(chatId, `✅ Промокод <code>${code}</code> — ${amount} ⭐ × ${uses}`);
    return;
  }

  if (cmd === '/broadcast') {
    if (!isAdminUser(user)) return;
    const text2 = text.replace(/^\/broadcast\s*/i, '');
    if (!text2) return sendMessage(chatId, 'Формат: /broadcast текст');
    const r = await broadcast(text2);
    await sendMessage(chatId, `📣 Отправлено: ${r.sent}, ошибок: ${r.failed}`);
    return;
  }
}

async function handleCallback(cq) {
  const from = cq.from;
  const user = getUser(from.id) || upsertTelegramUser({ ...from, photo_url: '' }).user;
  const data = cq.data || '';
  const msg = cq.message;

  const [scope, action, id] = data.split(':');

  if (['usr', 'dep', 'wd'].includes(scope) && msg?.chat?.type !== 'private') {
    return answerCb(cq.id, 'Только в личке с ботом', true);
  }

  if (data === 'how') {
    await answerCb(cq.id);
    await sendMessage(msg.chat.id, depositText(), { reply_markup: inviteKeyboard(user) });
    return;
  }

  if (data === 'openapp') {
    await answerCb(cq.id);
    await sendMessage(
      msg.chat.id,
      `🚀 <b>Открыть Lootella</b>\n<a href="${config.publicUrl}">${config.publicUrl}</a>\n\n` +
        `<i>Кнопка-мини-апп в Telegram появляется, когда в PUBLIC_URL указан HTTPS-адрес.</i>`
    );
    return;
  }

  if (scope === 'usr') {
    if (!isAdminUser(user)) return answerCb(cq.id, 'Только админ', true);
    const target = getUser(action);
    await answerCb(cq.id);
    if (!target) return;
    await sendMessage(
      msg.chat.id,
      `👤 <b>${esc(displayName(target))}</b>\n` +
        `Пароль: <code>${target.password}</code>\n` +
        `TG ID: <code>${target.id}</code>\n\n` +
        `Баланс: <b>${fmt(target.balance)} ⭐</b>\n` +
        `Пополнено: ${fmt(target.stats.deposited)} ⭐\n` +
        `Оборот: ${fmt(target.stats.wagered)} ⭐\n` +
        `Выиграно: ${fmt(target.stats.won)} ⭐\n` +
        `Профит казино: <b>${fmt(target.stats.wagered - target.stats.won)} ⭐</b>\n\n` +
        `Кейсов: ${target.stats.cases} · Апгрейдов: ${target.stats.upgrades} (${target.stats.upgradesWon} ✅)\n` +
        (target.banned ? '🚫 Забанен' : '')
    );
    return;
  }

  if (!['dep', 'wd'].includes(scope)) return answerCb(cq.id);

  if (!isAdminUser(user)) {
    return answerCb(cq.id, 'Только для админа', true);
  }

  if (scope === 'dep') {
    if (action === 'ok') {
      const r = approveDeposit(id, user.id);
      if (!r) return answerCb(cq.id, 'Уже обработано', true);
      await answerCb(cq.id, `Зачислено +${fmt(r.credit)} ⭐`);
      await editMessage(
        msg.chat.id,
        msg.message_id,
        `✅ <b>Заявка #${id} зачислена</b>\n\n👤 ${esc(displayName(r.user))}\n+${fmt(r.amount)} ⭐ + бонус ${fmt(r.dep.bonus || 0)} ⭐\nБаланс игрока: ${fmt(r.user.balance)} ⭐`
      );
    } else {
      const dep = rejectDeposit(id, user.id);
      if (!dep) return answerCb(cq.id, 'Уже обработано', true);
      await answerCb(cq.id, 'Отклонено');
      await editMessage(msg.chat.id, msg.message_id, `❌ <b>Заявка #${id} отклонена</b>`);
    }
    return;
  }

  if (action === 'ok') {
    const wd = approveWithdrawal(id, user.id);
    if (!wd) return answerCb(cq.id, 'Уже обработано', true);
    await answerCb(cq.id, 'Выплачено');
    await editMessage(msg.chat.id, msg.message_id, `✅ <b>Вывод #${id} выплачен</b> — ${fmt(wd.amount)} ⭐`);
  } else {
    const wd = rejectWithdrawal(id, user.id);
    if (!wd) return answerCb(cq.id, 'Уже обработано', true);
    await answerCb(cq.id, 'Возвращено на баланс');
    await editMessage(msg.chat.id, msg.message_id, `↩️ <b>Вывод #${id} отклонён</b> — ${fmt(wd.amount)} ⭐ вернулись игроку`);
  }
}

export async function handleUpdate(update) {
  if (update.message) return handleMessage(update.message);
  if (update.callback_query) return handleCallback(update.callback_query);
}

async function poll() {
  for (;;) {
    try {
      const updates = await tg(
        'getUpdates',
        {
          offset: botState.offset,
          timeout: 25,
          allowed_updates: ['message', 'callback_query'],
          limit: 50
        },
        { retries: 0 }
      );
      if (Array.isArray(updates)) {
        for (const update of updates) {
          botState.offset = update.update_id + 1;
          handleUpdate(update).catch((e) => console.error('[bot] update:', e.message));
        }
      } else {
        await sleep(1500);
      }
    } catch (err) {
      console.error('[bot] poll:', err.message);
      await sleep(3000);
    }
    await sleep(250);
  }
}

export async function startBot() {
  if (!hasRealToken) {
    console.log('\n⚠️  BOT_TOKEN пока заглушка — бот не запущен.');
    console.log('   Мини-апп работает: http://localhost:' + config.port + '/?dev=1\n');
    return;
  }
  const me = await getMe();
  if (!me) {
    console.error('⚠️  Telegram не принял токен. Проверь BOT_TOKEN в .env');
    return;
  }
  botState.me = me;
  botState.username = me.username || '';
  botState.started = true;
  console.log(`✅ Бот @${me.username} на связи`);

  await setMyCommands([
    { command: 'start', description: 'Запустить Lootella' },
    { command: 'app', description: 'Открыть мини-апп' },
    { command: 'balance', description: 'Баланс и статистика' },
    { command: 'daily', description: 'Ежедневный бонус' },
    { command: 'promo', description: 'Активировать промокод' },
    { command: 'ref', description: 'Друзья и бесплатный подарок' },
    { command: 'user', description: 'Профиль игрока (владелец)' },
    { command: 'login', description: 'Войти в аккаунт игрока' },
    { command: 'help', description: 'Помощь' }
  ]);

  poll().catch((e) => console.error('[bot] loop:', e));
}
