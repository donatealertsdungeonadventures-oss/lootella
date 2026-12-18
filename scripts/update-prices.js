/**
 * Обновление реальных цен вручную (`npm run prices`).
 * Та же логика, что и автообновление в сервере (src/prices.js).
 */
import { refreshPrices } from '../src/prices.js';

const res = await refreshPrices();
const data = res.data || {};
const regular = data.regular || {};
const collectibles = data.collectibles || {};

if (res.written) {
  console.log(
    `Цены обновлены: обычных подарков ${Object.keys(regular).length}, NFT ${Object.keys(collectibles).length}` +
      (res.errors.length ? ` · ${res.errors.join(' · ')}` : '')
  );
} else {
  console.log(
    `Цены не изменились (снимок от ${data.date || '—'}): обычных подарков ${Object.keys(regular).length}, NFT ${Object.keys(collectibles).length}` +
      (res.errors.length ? ` · ${res.errors.join(' · ')}` : '')
  );
}

if (!res.written && res.errors.length && !Object.keys(regular).length) process.exitCode = 1;
