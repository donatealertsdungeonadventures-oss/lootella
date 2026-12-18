/**
 * Проверка экономики: EV кейсов, фактический RTP, доля игроков в плюсе.
 * Запуск: npm run check:ev
 */
import { CASES_BUILT } from '../src/cases.js';
import { rollCase, winChance } from '../src/game.js';

const settings = {
  winRate: 0.33,
  pity: 6,
  newbieBoost: 0.12,
  rigging: 1,
  jackpotChance: 0.004
};

function newUser() {
  return {
    stats: { cases: 0, upgrades: 0, wagered: 0, won: 0 },
    lossStreak: 0,
    flags: {},
    balance: 0
  };
}

console.log('\n=== Витрина кейсов ===');
for (const c of CASES_BUILT) {
  console.log(
    `${c.name.padEnd(12)} ${String(c.price).padStart(5)} stars  EV=${c.ev.toFixed(3)}  max=${c.maxWin}  NFT=${c.nftValue}`
  );
}

console.log('\n=== Симуляция 200 000 прокруток (кейс «Старт», 25) ===');
const kase = CASES_BUILT[0];
{
  const user = newUser();
  let wagered = 0;
  let won = 0;
  let wins = 0;
  const N = 200000;
  for (let i = 0; i < N; i++) {
    const item = rollCase(user, kase, settings);
    wagered += kase.price;
    won += item.value;
    user.stats.wagered = wagered;
    user.stats.won = won;
    user.stats.cases++;
    if (item.value >= kase.price) {
      wins++;
      user.lossStreak = 0;
    } else {
      user.lossStreak++;
    }
  }
  console.log(`RTP: ${((won / wagered) * 100).toFixed(1)}%  ·  профит казино: ${((1 - won / wagered) * 100).toFixed(1)}%`);
  console.log(`Доля прокруток «в плюс»: ${((wins / N) * 100).toFixed(1)}%`);
}

console.log('\n=== 5 000 игроков × 60 прокруток: сколько уходит в плюс ===');
{
  let profitable = 0;
  let totalNet = 0;
  const users = 5000;
  const spins = 60;
  for (let u = 0; u < users; u++) {
    const user = newUser();
    let wagered = 0;
    let won = 0;
    for (let i = 0; i < spins; i++) {
      const c = CASES_BUILT[Math.floor(Math.random() * CASES_BUILT.length)];
      const item = rollCase(user, c, settings);
      wagered += c.price;
      won += item.value;
      user.stats.wagered = wagered;
      user.stats.won = won;
      user.stats.cases++;
      if (item.value >= c.price) user.lossStreak = 0;
      else user.lossStreak++;
    }
    const net = won - wagered;
    totalNet += net;
    if (net > 0) profitable++;
  }
  console.log(`Игроков в плюсе: ${((profitable / users) * 100).toFixed(1)}%  (цель около 5%)`);
  console.log(`Средний результат игрока: ${(totalNet / users).toFixed(0)}`);
}

console.log('\n=== Проверка «нет бесконечных лузов» ===');
{
  const user = newUser();
  let streak = 0;
  let maxStreak = 0;
  for (let i = 0; i < 5000; i++) {
    const item = rollCase(user, kase, settings);
    user.stats.cases++;
    user.stats.wagered += kase.price;
    user.stats.won += item.value;
    if (item.value >= kase.price) {
      streak = 0;
      user.lossStreak = 0;
    } else {
      streak++;
      user.lossStreak++;
      maxStreak = Math.max(maxStreak, streak);
    }
  }
  console.log(`Максимальная серия лузов за 5 000 прокруток: ${maxStreak}`);
}

console.log(
  '\nШанс победы для «плюсового» игрока:',
  (winChance({ stats: { wagered: 5000, won: 6000, cases: 100, upgrades: 20 }, lossStreak: 0 }, settings) * 100).toFixed(1) + '%'
);
console.log(
  'Шанс победы для новичка:',
  (winChance({ stats: { wagered: 100, won: 90, cases: 2, upgrades: 0 }, lossStreak: 0 }, settings) * 100).toFixed(1) + '%'
);
console.log(
  'Шанс победы для «глубоко в минусе»:',
  (winChance({ stats: { wagered: 5000, won: 2000, cases: 80, upgrades: 10 }, lossStreak: 0 }, settings) * 100).toFixed(1) + '%\n'
);
