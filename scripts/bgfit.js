/**
 * Вырезает фон у NFT-картинок: фон — плавный градиент,
 * поэтому строим его квадратичную модель по краям кадра и убираем
 * всё, что близко к модели (включая «дырки» внутри подарка).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SRC = 'assets_src/nft_webp';
const OUT = 'public/assets/nft';
const SIZE = 512;
const TOL = 20;
fs.mkdirSync(OUT, { recursive: true });

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col] || 1e-9;
    for (let c = col; c <= n; c++) M[col][c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (!f) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function fitBackground(raw, w, h) {
  const terms = (x, y) => {
    const nx = x / w - 0.5;
    const ny = y / h - 0.5;
    return [1, nx, ny, nx * nx, nx * ny, ny * ny];
  };
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const B = [new Array(6).fill(0), new Array(6).fill(0), new Array(6).fill(0)];
  const add = (x, y) => {
    const t = terms(x, y);
    const i = (y * w + x) * 4;
    for (let a = 0; a < 6; a++) {
      for (let b = 0; b < 6; b++) A[a][b] += t[a] * t[b];
      B[0][a] += t[a] * raw[i];
      B[1][a] += t[a] * raw[i + 1];
      B[2][a] += t[a] * raw[i + 2];
    }
  };
  for (let x = 0; x < w; x += 2) {
    for (let d = 0; d < 3; d++) {
      add(x, d);
      add(x, h - 1 - d);
    }
  }
  for (let y = 0; y < h; y += 2) {
    for (let d = 0; d < 3; d++) {
      add(d, y);
      add(w - 1 - d, y);
    }
  }
  return [0, 1, 2].map((ch) => solve(A, B[ch]));
}

function evalBg(coef, x, y, w, h) {
  const nx = x / w - 0.5;
  const ny = y / h - 0.5;
  return coef[0] + coef[1] * nx + coef[2] * ny + coef[3] * nx * nx + coef[4] * nx * ny + coef[5] * ny * ny;
}

function processFile(file, write = true) {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path.join(SRC, file), '-vf', `scale=${SIZE}:${SIZE}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { maxBuffer: 1e9 }
  );
  const w = SIZE;
  const h = SIZE;
  const coefs = fitBackground(raw, w, h);

  // ошибка модели на кромке кадра
  let maxErr = 0;
  for (let x = 0; x < w; x += 4) {
    for (const y of [0, h - 1]) {
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) maxErr = Math.max(maxErr, Math.abs(raw[i + ch] - evalBg(coefs[ch], x, y, w, h)));
    }
  }

  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let d = 0;
      for (let ch = 0; ch < 3; ch++) d += Math.abs(raw[i + ch] - evalBg(coefs[ch], x, y, w, h));
      // мягкий переход у контура
      const a = d <= TOL - 8 ? 0 : d >= TOL + 8 ? 255 : Math.round(((d - (TOL - 8)) / 16) * 255);
      alpha[y * w + x] = a;
    }
  }

  // убираем еле заметную «дымку»
  for (let i = 0; i < w * h; i++) if (alpha[i] < 8) alpha[i] = 0;

  // убираем мелкий мусор: компоненты меньше 40 px
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || alpha[i] < 20) continue;
    let sp = 0;
    let cnt = 0;
    stack[sp++] = i;
    seen[i] = 1;
    const comp = [];
    while (sp) {
      const p = stack[--sp];
      comp.push(p);
      cnt++;
      const x = p % w;
      const y = (p / w) | 0;
      const nb = [];
      if (x > 0) nb.push(p - 1);
      if (x < w - 1) nb.push(p + 1);
      if (y > 0) nb.push(p - w);
      if (y < h - 1) nb.push(p + w);
      for (const q of nb) if (!seen[q] && alpha[q] >= 20) { seen[q] = 1; stack[sp++] = q; }
    }
    if (cnt < 40) for (const p of comp) alpha[p] = 0;
  }

  let minX = w, minY = h, maxX = 0, maxY = 0, solid = 0;
  const rowCnt = new Int32Array(h);
  const colCnt = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const a = alpha[p];
      // снимаем «налёт» фона с полупрозрачной кромки
      if (a > 0 && a < 255) {
        const k = a / 255;
        const i4 = p * 4;
        for (let ch = 0; ch < 3; ch++) {
          const bgv = evalBg(coefs[ch], x, y, w, h);
          const v = (raw[i4 + ch] - bgv * (1 - k)) / k;
          raw[i4 + ch] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
        }
      }
      raw[p * 4 + 3] = a;
      if (a > 20) {
        solid++;
        rowCnt[y]++;
        colCnt[x]++;
      }
    }
  }
  // устойчивые границы: одиночные искры не раздувают кадр
  for (let y = 0; y < h; y++) if (rowCnt[y] >= 2) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let x = 0; x < w; x++) if (colCnt[x] >= 2) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  if (minX > maxX || minY > maxY) { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1; }

  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const side = Math.max(bw, bh);
  const pad = Math.round(side * 0.06);
  const box = side + pad * 2;
  const outRaw = Buffer.alloc(box * box * 4);
  const offX = Math.round((box - bw) / 2);
  const offY = Math.round((box - bh) / 2);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const si = ((y + minY) * w + (x + minX)) * 4;
      const di = ((y + offY) * box + (x + offX)) * 4;
      outRaw[di] = raw[si];
      outRaw[di + 1] = raw[si + 1];
      outRaw[di + 2] = raw[si + 2];
      outRaw[di + 3] = raw[si + 3];
    }
  }

  const outPng = path.join(OUT, file.replace(/\.webp$/, '.png'));
  if (write) {
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${box}x${box}`, '-i', '-', '-vf', 'scale=320:320:flags=lanczos', '-frames:v', '1', outPng],
      { input: outRaw, maxBuffer: 1e9 }
    );
  }
  return { file, coverage: +((solid / (w * h)) * 100).toFixed(1), maxErr: Math.round(maxErr), box, bytes: write ? fs.statSync(outPng).size : 0 };
}

const args = process.argv.slice(2);
if (args[0] === 'test') {
  for (const name of args.slice(1)) {
    console.log(processFile(name + '.webp', false));
  }
} else {
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.webp'));
  for (const f of files) {
    try {
      const r = processFile(f, true);
      console.log(r.file.padEnd(24), 'coverage', String(r.coverage).padStart(5) + '%', 'bgErr', String(r.maxErr).padStart(3), 'bytes', r.bytes);
    } catch (e) {
      console.log('ERR', f, e.message);
    }
  }
}
