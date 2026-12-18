/**
 * Генерирует звуковые сэмплы для мини-аппа (16-bit WAV, 44.1kHz).
 * Никаких внешних файлов и лицензий — всё синтезируется локально.
 * Запуск: node scripts/sfx.js
 */
import fs from 'node:fs';

const R = 44100;

function makeBuf(sec) {
  return new Float32Array(Math.ceil(sec * R));
}

function add(buf, t0, dur, fn) {
  const i0 = Math.floor(t0 * R);
  const n = Math.floor(dur * R);
  for (let i = 0; i < n; i++) {
    const idx = i0 + i;
    if (idx >= buf.length) break;
    buf[idx] += fn(i / R, i);
  }
}

function bell(buf, t0, freq, gain = 0.22, dur = 1.6) {
  const partials = [
    [1, 1, 3.2],
    [2.01, 0.55, 4.2],
    [3.02, 0.28, 5.4],
    [4.07, 0.12, 6.6],
    [5.4, 0.06, 8]
  ];
  for (const [m, a, d] of partials) {
    add(buf, t0, dur, (t) => Math.sin(2 * Math.PI * freq * m * t + m) * Math.exp(-t * d) * gain * a);
  }
}

function noise(buf, t0, dur, gain = 0.2, decay = 10, smooth = 0.3) {
  let lp = 0;
  add(buf, t0, dur, (t) => {
    const n = Math.random() * 2 - 1;
    lp += (n - lp) * smooth;
    return lp * Math.exp(-t * decay) * gain;
  });
}

function sweep(buf, t0, dur, f0, f1, gain = 0.2) {
  let ph = 0;
  add(buf, t0, dur, (t, i) => {
    const k = t / dur;
    const f = f0 * Math.pow(f1 / f0, k);
    ph += (2 * Math.PI * f) / R;
    const env = Math.sin(Math.PI * Math.min(1, t / dur)) ** 1.6;
    return Math.sin(ph) * env * gain;
  });
}

function whoosh(buf, t0, dur, gain = 0.16) {
  let lp = 0;
  add(buf, t0, dur, (t) => {
    const k = t / dur;
    const n = Math.random() * 2 - 1;
    const alpha = 0.02 + 0.35 * Math.sin(Math.PI * k);
    lp += (n - lp) * alpha;
    const env = Math.sin(Math.PI * k) ** 2;
    return lp * env * gain * (1 + Math.sin(2 * Math.PI * 3 * k));
  });
}

function thud(buf, t0, gain = 0.5) {
  let ph = 0;
  add(buf, t0, 0.45, (t) => {
    const f = 160 * Math.exp(-t * 7) + 55;
    ph += (2 * Math.PI * f) / R;
    return Math.sin(ph) * Math.exp(-t * 6) * gain;
  });
  noise(buf, t0, 0.18, 0.12, 22, 0.12);
}

function reverb(buf, mix = 0.22) {
  const out = Float32Array.from(buf);
  const d1 = Math.floor(0.071 * R);
  const d2 = Math.floor(0.113 * R);
  const d3 = Math.floor(0.179 * R);
  for (let i = d1; i < out.length; i++) out[i] += out[i - d1] * mix;
  for (let i = d2; i < out.length; i++) out[i] += out[i - d2] * mix * 0.7;
  for (let i = d3; i < out.length; i++) out[i] += out[i - d3] * mix * 0.45;
  buf.set(out);
}

function normalize(buf, peak = 0.92) {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  if (max < 1e-6) return;
  const k = peak / max;
  for (let i = 0; i < buf.length; i++) buf[i] *= k;
}

function fade(buf, ms = 8) {
  const n = Math.floor((ms / 1000) * R);
  for (let i = 0; i < n && i < buf.length; i++) {
    buf[i] *= i / n;
    buf[buf.length - 1 - i] *= i / n;
  }
}

function writeWav(file, buf) {
  normalize(buf);
  fade(buf, 6);
  const n = buf.length;
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 2, 4);
  data.write('WAVE', 8);
  data.write('fmt ', 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(R, 24);
  data.writeUInt32LE(R * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, buf[i]));
    data.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, data);
  return { file, sec: +(n / R).toFixed(2), kb: Math.round(data.length / 1024) };
}

fs.mkdirSync('public/assets/sfx', { recursive: true });

const out = [];

// клик по кнопке — короткий, мягкий
{
  const b = makeBuf(0.12);
  noise(b, 0, 0.012, 0.35, 60, 0.5);
  add(b, 0, 0.09, (t) => Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-t * 55) * 0.18);
  add(b, 0, 0.09, (t) => Math.sin(2 * Math.PI * 720 * t) * Math.exp(-t * 40) * 0.12);
  out.push(writeWav('public/assets/sfx/click.wav', b));
}

// тик рулетки
{
  const b = makeBuf(0.09);
  noise(b, 0, 0.008, 0.3, 70, 0.6);
  add(b, 0, 0.06, (t) => Math.sin(2 * Math.PI * 2100 * t) * Math.exp(-t * 90) * 0.22);
  out.push(writeWav('public/assets/sfx/tick.wav', b));
}

// старт прокрутки
{
  const b = makeBuf(0.7);
  whoosh(b, 0, 0.55, 0.2);
  sweep(b, 0, 0.5, 180, 520, 0.05);
  out.push(writeWav('public/assets/sfx/spin.wav', b));
}

// апгрейд — восходящий свип
{
  const b = makeBuf(0.7);
  sweep(b, 0, 0.42, 220, 1200, 0.16);
  bell(b, 0.38, 880, 0.12, 0.8);
  out.push(writeWav('public/assets/sfx/upgrade.wav', b));
}

// победа — колокольчики
{
  const b = makeBuf(2.2);
  bell(b, 0.0, 523.25, 0.2);
  bell(b, 0.08, 659.25, 0.18);
  bell(b, 0.16, 783.99, 0.16);
  bell(b, 0.28, 1046.5, 0.14);
  noise(b, 0.28, 0.5, 0.04, 6, 0.5);
  reverb(b, 0.26);
  out.push(writeWav('public/assets/sfx/win.wav', b));
}

// крупный выигрыш — длиннее и жирнее
{
  const b = makeBuf(3.2);
  bell(b, 0.0, 523.25, 0.22);
  bell(b, 0.07, 659.25, 0.2);
  bell(b, 0.14, 783.99, 0.18);
  bell(b, 0.21, 1046.5, 0.18);
  bell(b, 0.36, 1318.5, 0.14);
  bell(b, 0.5, 1567.98, 0.1);
  add(b, 0, 2.2, (t) => (Math.sin(2 * Math.PI * 130.8 * t) + Math.sin(2 * Math.PI * 196 * t)) * Math.exp(-t * 1.4) * 0.07);
  noise(b, 0.3, 0.9, 0.035, 4, 0.4);
  reverb(b, 0.32);
  out.push(writeWav('public/assets/sfx/bigwin.wav', b));
}

// проигрыш — глухой удар
{
  const b = makeBuf(0.7);
  thud(b, 0, 0.45);
  add(b, 0.02, 0.35, (t) => Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t * 12) * 0.08);
  out.push(writeWav('public/assets/sfx/lose.wav', b));
}

// получение награды
{
  const b = makeBuf(1.2);
  bell(b, 0, 880, 0.16, 0.7);
  bell(b, 0.11, 1174.66, 0.14, 0.9);
  noise(b, 0.05, 0.3, 0.03, 8, 0.6);
  reverb(b, 0.2);
  out.push(writeWav('public/assets/sfx/claim.wav', b));
}

for (const r of out) console.log(r.file.padEnd(28), `${r.sec}s`, `${r.kb} KB`);
