/* Lootella mini app — клиентская логика */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const tg = window.Telegram?.WebApp;
  const params = new URLSearchParams(location.search);
  const devParam = params.get('dev');
  const devNum = Number(devParam);
  const devId = devParam
    ? (Number.isFinite(devNum) && devNum > 0 ? String(100000000 + devNum) : devParam)
    : '';
  const asView = params.get('as') && params.get('k')
    ? { as: params.get('as'), exp: params.get('exp') || '', k: params.get('k') }
    : null;

  const RARITY = {
    common: { label: 'Обычный', color: '#9aa4c7' },
    uncommon: { label: 'Необычный', color: '#3ddc97' },
    rare: { label: 'Редкий', color: '#4aa8ff' },
    epic: { label: 'Эпический', color: '#b06cff' },
    legendary: { label: 'Легендарный', color: '#ffb02e' },
    mythic: { label: 'Мифический', color: '#ff5c8a' },
    nft: { label: 'NFT', color: '#ff3df2' }
  };

  const state = {
    user: null,
    settings: {},
    cases: [],
    feed: [],
    top: [],
    deposits: [],
    withdrawals: [],
    online: 0,
    mult: 2,
    busy: false,
    plan: null,
    depAmount: 100,
    wdMethod: 'stars',
    tab: 'cases',
    topBy: 'won',
    openCount: 1,
    fastMode: localStorage.getItem('hg_fast') === '1',
    upItem: null,
    sound: localStorage.getItem('hg_sound') !== '0',
    seenFeed: new Set()
  };

  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  /* ---------- SVG-иконки в стиле Telegram ---------- */
  const ICONS = {
    gift: '<rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M3 12.5h18M12 8v13"/><path d="M7.7 8a2.6 2.6 0 1 1 0-5.2C10.3 2.8 12 8 12 8s1.7-5.2 4.3-5.2a2.6 2.6 0 1 1 0 5.2"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 9-11.5h-6.5l.5-7.5Z"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6"/><path d="M12 3v6.4M12 14.6V21M3 12h6.4M14.6 12H21M5.7 5.7l4.5 4.5M13.8 13.8l4.5 4.5M18.3 5.7l-4.5 4.5M10.2 13.8l-4.5 4.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10.5h18"/><circle cx="17" cy="15.5" r="1.1"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.2 8-6.2s8 2.2 8 6.2"/>',
    star: '<path d="M12 2.6 14.7 9l6.9.5-5.3 4.4 1.7 6.7-6-3.6-6 3.6 1.7-6.7L2.4 9.5 9.3 9 12 2.6Z" fill="currentColor" stroke="none"/>',
    coin: '<circle cx="12" cy="12" r="8.6"/><path d="m12 7.4 1.5 3.2 3.3.5-2.4 2.4.6 3.5-3-1.7-3 1.7.6-3.5-2.4-2.4 3.3-.5L12 7.4Z"/>',
    ticket: '<path d="M3 9.5A2 2 0 0 1 5 7.5h14a2 2 0 0 1 2 2 2.5 2.5 0 0 0 0 5 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2 2.5 2.5 0 0 0 0-5Z"/><path d="M13 8v8" stroke-dasharray="2 2.6"/>',
    users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c0-3.4 2.8-5.4 6.2-5.4s6.2 2 6.2 5.4"/><path d="M16 4.8a3.4 3.4 0 0 1 0 6.8M18 14.7c2.1.6 3.4 2.3 3.4 5.3"/>',
    crown: '<path d="m3 8 4.2 4L12 5l4.8 7L21 8l-2 11H5L3 8Z"/><path d="M5 19h14"/>',
    medal: '<circle cx="12" cy="9" r="5"/><path d="m8.6 13.4-2 7.1L12 17.7l5.4 2.8-2-7.1"/>',
    target: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    gem: '<path d="M6.5 3.5h11l3 5.6-8.5 11.4L3.5 9.1l3-5.6Z"/><path d="M3.5 9.1h17M9 3.5l3 5.6 3-5.6M12 9.1v11.4"/>',
    chart: '<path d="M4 20V11M9.3 20V5M14.6 20v-6M20 20V8M2.5 20h19"/>',
    rocket: '<path d="M12 2.4c2.9 2 4.8 5.7 4.8 9.4l-2.8 2.8H10l-2.8-2.8c0-3.7 1.9-7.4 4.8-9.4Z"/><circle cx="12" cy="8.6" r="1.6"/><path d="m9 14.8-3 3.1 4-.9M15 14.8l3 3.1-4-.9M12 17v4"/>',
    flame: '<path d="M12 2.8s5 4.1 5 9a5 5 0 0 1-10 0c0-2 1-3.2 2.1-4.2 0 2 1 3.1 2 3.1 0-3 1-5.4.9-7.9Z"/>',
    card: '<rect x="2.6" y="5" width="18.8" height="14" rx="3"/><path d="M2.6 10h18.8M6 15h4"/>',
    bag: '<path d="M5 8h14l1 12.5H4L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    museum: '<path d="M3 9 12 4l9 5"/><path d="M5 9.5v8M9.3 9.5v8M14.7 9.5v8M19 9.5v8"/><path d="M3 21h18M4 18.2h16"/>',
    package: '<path d="m12 3 9 5v8l-9 5-9-5V8l9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    factory: '<path d="M3 21V10.2l5 3v-3l5 3v-2.6l5 3V21H3Z"/><path d="M6.5 17.2h2M11 17.2h2M15.5 17.2h2"/>',
    banknote: '<rect x="2" y="6" width="20" height="12" rx="3"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>',
    history: '<path d="M3.2 12a8.8 8.8 0 1 0 2.9-6.5L3 8.4"/><path d="M3 3v5.4h5.4"/><path d="M12 8v4.2l2.9 1.8"/>',
    clock: '<circle cx="12" cy="12" r="8.7"/><path d="M12 7v5.2l3.2 2"/>',
    check: '<path d="m4.5 12.5 4.8 4.8L19.5 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20.5 4v7h-7"/>',
    arrowUp: '<path d="M7 17 17 7M9 7h8v8"/>',
    link: '<path d="M10 13.4a4.6 4.6 0 0 0 6.7.3l1.9-1.9a4.6 4.6 0 0 0-6.5-6.5l-1.1 1.1"/><path d="M14 10.6a4.6 4.6 0 0 0-6.7-.3l-1.9 1.9a4.6 4.6 0 0 0 6.5 6.5l1.1-1.1"/>',
    chevron: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
    sparkles: '<path d="M12 2.8l1.8 5.3 5.2 1.8-5.2 1.8L12 17l-1.8-5.3L5 9.9l5.2-1.8L12 2.8Z"/><path d="M18.7 15.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z"/>',
    leaf: '<path d="M20 4C10.4 4 4.2 9 4.2 15.8c0 2 .9 4.2.9 4.2s2-8.2 14.9-9.2c-1 6.2-6 9.4-11 9.4"/><path d="M5.1 20c.4-4.7 3-8 7-10"/>',
    dice: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4"/><circle cx="8.3" cy="8.3" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.7" cy="8.3" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="8.3" cy="15.7" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.7" cy="15.7" r="1.15" fill="currentColor" stroke="none"/>',
    whale: '<path d="M2.5 12.3c3.3-4.8 8-6.6 12.3-5.8 2 .4 3.2 1.8 4.2 3.6-1 3.8-3.9 6.4-7.6 6.4-3.6 0-6.7-1.6-8.9-4.2Z"/><path d="M19 10.4 21.5 8v8.2L19 13.8"/><circle cx="8" cy="11.2" r=".9" fill="currentColor" stroke="none"/><path d="M12 6.6c.7-1.4 1.9-2.1 3.4-2.1"/>',
    trophy: '<path d="M8 3.6h8v5.2a4 4 0 0 1-8 0V3.6Z"/><path d="M8 4.8H4v1.8a4 4 0 0 0 4 4M16 4.8h4v1.8a4 4 0 0 1-4 4"/><path d="M12 12.8v4M8.4 21h7.2M9.2 21c0-2.1 1.2-4.2 2.8-4.2s2.8 2.1 2.8 4.2"/>',
    speaker: '<path d="M4 9.2v5.6h3.6l4.6 3.6V5.6L7.6 9.2H4Z"/><path d="M16.4 8.4a5 5 0 0 1 0 7.2M19 5.8a8.8 8.8 0 0 1 0 12.4"/>',
    speakerOff: '<path d="M4 9.2v5.6h3.6l4.6 3.6V5.6L7.6 9.2H4Z"/><path d="m16.6 9.4 4.6 5.2M21.2 9.4l-4.6 5.2"/>',
    lock: '<rect x="4.2" y="10" width="15.6" height="11" rx="2.6"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    shield: '<path d="M12 3 20 6.2v5.6c0 4.8-3.7 7.9-8 9.2-4.3-1.3-8-4.4-8-9.2V6.2L12 3Z"/>',
    play: '<path d="M8.4 5.2 19 12 8.4 18.8V5.2Z"/>',
    info: '<circle cx="12" cy="12" r="8.7"/><path d="M12 11v5M12 7.8h.01"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l2-1.4-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14.2 2h-4.4l-.3 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.4a7.7 7.7 0 0 0 0 3l-2 1.4 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.3 2.5h4.4l.3-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4-2-1.4Z"/>',
    megaphone: '<path d="M4 10.5v3l3.2.8 9.8 4.2V5.5L7.2 9.7 4 10.5Z"/><path d="M7.2 14.3V19a1.5 1.5 0 0 0 3 0v-3.4M20 9.5a4 4 0 0 1 0 5"/>',
    flask: '<path d="M9.5 3h5v5.2l4.2 9.3A2.4 2.4 0 0 1 16.5 21h-9a2.4 2.4 0 0 1-2.2-3.5L9.5 8.2V3Z"/><path d="M7.4 14h9.2"/>'
  };

  const icon = (name, cls = 'i') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
      ICONS[name] || ICONS.sparkles
    }</svg>`;

  const COIN = `<span class="coin">${icon('star', 'i')}</span>`;

  function hydrateIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      if (el.dataset.iconDone) return;
      el.innerHTML = icon(el.dataset.icon);
      el.dataset.iconDone = '1';
    });
  }

  /** Картинка подарка: реальный арт, emoji только как запасной вариант.
   *  quiet — без голо-анимации (для ленты и рулетки, чтобы не грузить телефон). */
  const isHolo = (item) => String(item?.img || '').includes('/nft/');
  const art = (item, cls = 'art', quiet = false) => {
    if (!item?.img) return `<span class="emoji">${icon(item?.source === 'upgrade' ? 'bolt' : 'gift')}</span>`;
    const holo = !quiet && isHolo(item);
    return (
      `<span class="artbox${holo ? ' holo' : ''}"${holo ? ` style="--src:url('${esc(item.img)}')"` : ''}>` +
      `<img class="${cls}" src="${esc(item.img)}" alt="${esc(item.name || '')}" loading="lazy" />` +
      '</span>'
    );
  };

  const haptic = (type = 'light') => {
    try {
      tg?.HapticFeedback?.impactOccurred(type);
    } catch {}
  };
  const hapticNotify = (type = 'success') => {
    try {
      tg?.HapticFeedback?.notificationOccurred(type);
    } catch {}
  };

  /* ---------- звук (локальные сэмплы) ---------- */
  let actx = null;
  let sfxBuf = {};
  let sfxLoading = false;
  let sfxReady = false;

  function audioCtx() {
    if (!actx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      actx = new Ctx();
    }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  }

  async function loadSfx() {
    if (sfxReady || sfxLoading) return;
    sfxLoading = true;
    try {
      const ctx = audioCtx();
      if (!ctx) return;
      const names = ['click', 'tick', 'spin', 'win', 'bigwin', 'lose', 'upgrade', 'claim'];
      await Promise.all(
        names.map(async (n) => {
          const res = await fetch(`/assets/sfx/${n}.mp3?v=el`);
          const buf = await res.arrayBuffer();
          sfxBuf[n] = await ctx.decodeAudioData(buf);
        })
      );
      sfxReady = true;
    } catch {
      sfxReady = false;
    } finally {
      sfxLoading = false;
    }
  }

  function play(name, vol = 0.55, rate = 1, delay = 0) {
    if (!state.sound) return;
    try {
      const ctx = audioCtx();
      if (!ctx) return;
      const buf = sfxBuf[name];
      if (!buf) {
        loadSfx();
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g).connect(ctx.destination);
      src.start(ctx.currentTime + delay);
    } catch {}
  }

  const sfx = {
    click: () => play('click', 0.5),
    spin: () => play('spin', 0.5),
    win: () => play('win', 0.55),
    bigwin: () => play('bigwin', 0.62),
    lose: () => play('lose', 0.5),
    claim: () => play('claim', 0.5),
    upgrade: () => play('upgrade', 0.5),
    tick: (rate = 1) => play('tick', 0.2, rate)
  };

  /** Тики рулетки с замедлением. */
  function tickTrack(durationMs = 4200) {
    if (!state.sound) return;
    let t = 0;
    while (t < durationMs - 200) {
      const k = t / durationMs;
      setTimeout(() => sfx.tick(0.85 + Math.random() * 0.3), t);
      t += 45 + Math.pow(k, 2.2) * 380;
    }
  }

  class ApiError extends Error {
    constructor(message, data) {
      super(message);
      this.data = data || {};
    }
  }

  async function api(path, payload) {
    const headers = { 'content-type': 'application/json' };
    if (tg?.initData) headers['x-init-data'] = tg.initData;
    else if (devId) headers['x-dev-id'] = devId;
    if (asView) {
      headers['x-as-id'] = asView.as;
      headers['x-as-exp'] = asView.exp;
      headers['x-as-key'] = asView.k;
    }
    const res = await fetch('/api' + path, {
      method: payload !== undefined ? 'POST' : 'GET',
      headers,
      body: payload !== undefined ? JSON.stringify(payload) : undefined
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw new ApiError('Сервер не отвечает');
    }
    if (!data.ok) throw new ApiError(data.error || 'Ошибка', data);
    return data;
  }

  /* ---------- toast ---------- */
  function toast(text, kind = '', ms = 2600) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = text;
    $('#toasts').appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-10px)';
      setTimeout(() => el.remove(), 260);
    }, ms);
  }

  /* ---------- balance ---------- */
  let shownBalance = 0;
  function setBalance(value, animate = true) {
    const el = $('#balance');
    const to = Number(value) || 0;
    if (!animate || Math.abs(to - shownBalance) < 1) {
      shownBalance = to;
      el.textContent = fmt(to);
      return;
    }
    const from = shownBalance;
    const start = performance.now();
    const dur = 550;
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      shownBalance = Math.round(from + (to - from) * eased);
      el.textContent = fmt(shownBalance);
      if (p < 1) requestAnimationFrame(step);
      else {
        shownBalance = to;
        el.textContent = fmt(to);
      }
    };
    requestAnimationFrame(step);
  }

  /* ---------- stars background ---------- */
  function drawStars() {}

  /* ---------- confetti ---------- */
  function confetti(strength = 1) {
    const canvas = $('#confetti');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
    const colors = ['#ffc94a', '#ff4d9d', '#8b5cff', '#33e6ff', '#3ddc97', '#ffffff'];
    const parts = Array.from({ length: Math.round(70 * strength) }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120,
      y: innerHeight * 0.34 + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 9,
      vy: -Math.random() * 11 - 2,
      g: 0.34 + Math.random() * 0.16,
      s: 2 + Math.random() * 4,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      c: colors[Math.floor(Math.random() * colors.length)],
      life: 1
    }));
    let t0 = performance.now();
    function frame(now) {
      const dt = Math.min(2.4, (now - t0) / 16.6);
      t0 = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (const p of parts) {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.life -= 0.008 * dt;
        if (p.life <= 0 || p.y > innerHeight + 40) continue;
        alive++;
        ctx.save();
        ctx.translate(p.x * dpr, p.y * dpr);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.c;
        ctx.fillRect((-p.s / 2) * dpr, (-p.s / 2) * dpr, p.s * dpr, p.s * dpr * 0.6);
        ctx.restore();
      }
      if (alive) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- modal ---------- */
  function openSheet(html) {
    $('#sheetBody').innerHTML = html;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#sheet').scrollTop = 0;
  }
  function closeSheet() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
    state.busy = false;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeSheet();
  });

  /* ---------- tabs ---------- */
  function switchTab(name) {
    state.tab = name;
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $$('.nav-item').forEach((n) => n.classList.toggle('on', n.dataset.nav === name));
    if (name === 'deposit') refreshDeposit();
    if (name === 'withdraw') refreshWithdraw();
    if (name === 'admin') renderAdmin();
    if (name === 'upgrade') {
      renderFeedList();
      renderUpInv();
    }
    if (name === 'wheel' && state.user?.extra) renderWheel(state.user.extra);
    if (name === 'wheel' || name === 'profile') refreshExtra();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    haptic('light');
  }

  /* ---------- render: user ---------- */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** Только локальные аватарки или фото Telegram — без CSS/HTML-инъекций. */
  function safePhoto(p) {
    const s = String(p || '');
    if (/^\/avatars\/[A-Za-z0-9._-]+$/.test(s)) return s;
    if (/^https:\/\/t\.me\/[A-Za-z0-9._~/?&=%+-]+$/.test(s)) return s;
    return '';
  }

  /** Аватар: реальное фото Telegram или честный плейсхолдер. */
  function avatarHtml(user, cls) {
    const photo = safePhoto(user?.photo);
    if (photo) return `<div class="${cls} ava-photo" style="background-image:url('${esc(photo)}')"></div>`;
    return `<div class="${cls} ava-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="8.6" r="3.5"/><path d="M4.9 20c0-3.7 3.2-5.9 7.1-5.9s7.1 2.2 7.1 5.9"/></svg></div>`;
  }

  /** Имя без zero-width мусора, с фолбэком «Игрок 1234». */
  function shownName(u) {
    const clean = String(u?.firstName || '')
      .replace(/[\u200b-\u200f\u2060-\u2064\ufeff]/g, '')
      .trim();
    if (u?.username) return `@${u.username}`;
    if (clean) return clean;
    return `Игрок ${String(u?.id || '').slice(-4)}`;
  }

  function renderUser() {
    const u = state.user;
    if (!u) return;
    setBalance(u.balance, false);
    $('#hello').textContent = shownName(u);
    const asBar = $('#asBar');
    if (asBar) {
      asBar.hidden = !asView;
      if (asView) $('#asBarText').textContent = `Аккаунт: ${shownName(u)} · ${u.id}`;
    }
    $('#passText').textContent = u.password;
    $('#pName').textContent = shownName(u);
    $('#pPass').textContent = u.password;
    $('#passBig').textContent = u.password;
    $('#ava').outerHTML = avatarHtml({ ...u, photo: u.photo }, 'ava').replace('<div ', '<div id="ava" ');
    $('#avaBig').outerHTML = avatarHtml({ ...u, photo: u.photo }, 'ava big').replace('<div ', '<div id="avaBig" ');

    $('#stCases').textContent = fmt(u.stats.cases);
    $('#stUp').textContent = fmt(u.stats.upgrades);
    $('#stUpWon').textContent = fmt(u.stats.upgradesWon);
    $('#stWagered').textContent = fmt(u.stats.wagered);
    $('#hStatCases').textContent = fmt(u.stats.cases);
    $('#hStatWon').textContent = fmt(u.stats.won);
    $('#hStatBest').textContent = fmt(u.stats.bestWin);

    $('#openAdmin').hidden = !u.admin;

    // daily
    const d = u.daily;
    const btn = $('#dailyBtn');
    if (d.ready) {
      btn.disabled = false;
      btn.innerHTML = `+${fmt(d.amount)} ${COIN}`;
      $('#dailyText').textContent = `Стрик ${d.streak + 1} · забери бесплатно`;
    } else {
      btn.disabled = true;
      const left = Math.max(0, d.nextAt - Date.now());
      btn.textContent = `${Math.ceil(left / 3600000)} ч`;
      $('#dailyText').textContent = 'Следующий бонус будет позже';
    }

    // referral
    const r = u.ref;
    const need = Math.min(r.required, r.cap);
    const pct = Math.min(100, (r.credited / need) * 100);
    $('#refCount').textContent = `${Math.min(r.credited, r.cap)}/${r.required}`;
    $('#refBar').style.width = pct + '%';
    $('#refHint').textContent = u.freeGift?.claimed
      ? 'Подарок получен — он уже в инвентаре'
      : r.credited >= need
        ? 'Подарок доступен — забирай'
        : r.pending
          ? `На проверке: ${r.pending}. Друг засчитывается через одного`
          : 'Первый друг засчитывается сразу, дальше — через одного.';
    const refLinkEl = $('#refLink');
    if (refLinkEl) refLinkEl.textContent = r.link || '';
    const claimBtn = $('#refClaim');
    claimBtn.disabled = !!u.freeGift?.claimed;
    if (u.freeGift?.claimed) claimBtn.textContent = 'Получено';

    renderFreeGift();
    renderInventory();
    renderHistory();
  }

  function renderFreeGift() {
    const u = state.user;
    const r = u.ref;
    const need = Math.min(r.required, r.cap);
    const pct = Math.min(100, (r.credited / need) * 100);
    const done = u.freeGift?.claimed;
    const ready = r.credited >= need;
    const friends = (r.friends || []).slice(-6).reverse();
    const friendsHtml = friends.length
      ? `<div class="ref-friends">${friends
          .map(
            (f) =>
              `<div class="ref-friend"><span class="rf-name">${esc(f.name)}</span><span class="rf-state ${
                f.counted ? 'ok' : 'wait'
              }">${f.counted ? 'засчитан' : 'на проверке'}</span></div>`
          )
          .join('')}</div>`
      : '';
    $('#freeGiftCard').innerHTML = `
      <div class="freegift-top">
        <div class="freegift-orb">${done ? icon('check', 'i i-lg') : icon('gift', 'i i-lg')}</div>
        <div style="flex:1">
          <div class="freegift-title">${done ? 'Подарок получен' : 'Бесплатный подарок'}</div>
          <div class="muted small">${
            done
              ? 'Загляни в инвентарь'
              : ready
                ? 'Условие выполнено — забирай подарок'
                : `Пригласи ${r.required} друзей — получишь подарок бесплатно`
          }</div>
        </div>
        <div class="ref-count">${Math.min(r.credited, r.cap)}/${r.required}</div>
      </div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="progress-meta"><span>${r.credited} засчитано</span><span>${r.pending} на проверке</span></div>
      <div class="ref-link">${esc(r.link || '')}</div>
      <div class="ref-actions">
        <button class="btn ghost" id="refCopy2">Скопировать</button>
        <button class="btn ghost" id="refShare2">Пригласить</button>
        <button class="btn primary" id="refClaim2" ${done ? 'disabled' : ''}>${
          done ? 'Получено' : 'Забрать ' + icon('gift', 'i i-sm')
        }</button>
      </div>
      ${friendsHtml}`;
    $('#refCopy2')?.addEventListener('click', copyRef);
    $('#refShare2')?.addEventListener('click', shareRef);
    $('#refClaim2')?.addEventListener('click', claimFreeGift);
  }

  function renderInventory() {
    const u = state.user;
    const inv = u.inventory || [];
    $('#invCount').textContent = inv.length ? `${inv.length} шт.` : '';
    $('#inventory').innerHTML = inv.length
      ? inv
          .map(
            (i) => `<div class="inv-card" style="border-color:${(RARITY[i.rarity] || RARITY.common).color}33">
        <div class="inv-art">${art(i, 'inv-img')}</div>
        <div class="n">${esc(i.name)}</div>
        <div class="v">${COIN} ${fmt(i.value)}</div>
      </div>`
          )
          .join('')
      : '<div class="muted small" style="grid-column:1/-1;padding:8px 2px">Пока пусто — открой первый кейс.</div>';
  }

  function timeAgo(ts) {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'только что';
    if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
    if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
    return `${Math.floor(s / 86400)} дн назад`;
  }

  function renderHistory() {
    const u = state.user;
    const list = u.history || [];
    $('#historyList').innerHTML = list.length
      ? list
          .map((h) => {
            const win = h.win;
            return `<div class="list-row">
        <div class="list-art">${h.img ? art(h, 'row-img', true) : icon(h.type === 'upgrade' ? 'bolt' : h.type === 'wheel' ? 'wheel' : 'gift', 'i i-sm')}</div>
        <div class="body">
          <div class="t">${esc(h.title || h.name || '')}</div>
          <div class="s">${timeAgo(h.ts)}${h.price ? ` · ставка ${fmt(h.price)} ${COIN}` : ''}</div>
        </div>
        <div class="v ${win ? 'plus' : 'minus'}">${win ? '+' : '−'}${fmt(h.value || h.price)} ${COIN}</div>
      </div>`;
          })
          .join('')
      : '<div class="muted small" style="padding:6px 2px">История пуста.</div>';
  }

  /* ---------- render: cases ---------- */
  function renderCases() {
    const grid = $('#casesGrid');
    grid.innerHTML = state.cases
      .map(
        (c) => `
      <button class="case-card" data-case="${c.id}" style="--accent:${c.accent}">
        <span class="case-max">до ${fmt(c.maxWin)} ${COIN}</span>
        <div class="case-art-wrap">${art({ img: c.cover, name: c.coverName, emoji: c.emoji }, 'case-art')}</div>
        <div class="case-name">${esc(c.name)}</div>
        <div class="case-tag">${esc(c.tag)}</div>
        <div class="case-price">${icon('star', 'i i-coin')} ${fmt(c.price)}</div>
      </button>`
      )
      .join('');
    if (state.cases.length) {
      $('#casesHint').innerHTML = `${fmt(state.cases[0].price)} – ${fmt(state.cases[state.cases.length - 1].price)} ${COIN}`;
    }
  }

  function renderTicker() {
    const items = state.feed.slice(0, 16);
    if (!items.length) return;
    const html = items
      .map(
        (f) => `<div class="tick"><span class="t-art">${art(f, 'tick-img', true)}</span><span class="t-who">${esc(
          f.name
        )}</span><span class="t-act">${esc(f.action || '')}</span><span class="v">+${fmt(f.value)}</span></div>`
      )
      .join('');
    $('#tickerTrack').innerHTML = html + html;
  }

  function renderFeedList() {
    const items = state.feed.slice(0, 12);
    $('#feedList').innerHTML = items.length
      ? items
          .map(
            (f) => `<div class="feed-row">
        <span class="feed-art">${art(f, 'feed-img', true)}</span>
        <span class="n"><span class="nm">${esc(f.name)}</span><span class="act">${esc(
              f.action || ''
            )}</span></span>
        <span class="v">+${fmt(f.value)} ${COIN}</span>
      </div>`
          )
          .join('')
      : '<div class="muted small">Пока тихо…</div>';
  }

  function renderTop() {
    const list = state.top;
    $('#topList').innerHTML = list.length
      ? list
          .map(
            (t) => `<div class="top-row">
        <span class="place p${t.place}">${t.place}</span>
        ${avatarHtml({ id: t.id, photo: t.photo, firstName: t.name.replace(/^@/, '') }, 'top-ava')}
        <span class="top-name">${esc(t.name)}</span>
        <span class="top-val">${state.topBy === 'cases' ? `${fmt(t.cases)} кейсов` : `${fmt(t.won)} ${COIN}`}</span>
      </div>`
          )
          .join('')
      : '<div class="muted small">Пока нет игроков.</div>';
  }

  function renderOnline() {
    const el = $('#onlineCount');
    if (el) el.textContent = fmt(state.online);
  }

  /* ---------- extra: ранг, квесты, достижения, кэшбэк, колесо ---------- */
  function renderExtra() {
    const u = state.user;
    if (!u?.extra) return;
    const ex = u.extra;

    $('#rankEmoji').innerHTML = icon(ex.rank.icon, 'i i-lg');
    $('#rankName').textContent = ex.rank.name;
    $('#rankLvl').textContent = ex.rank.level;
    $('#rankSub').innerHTML = ex.rank.next
      ? `до «${ex.rank.next.name}» — ${fmt(ex.rank.toNext)} ${COIN}`
      : 'максимальный ранг';
    $('#rankBar').style.width = Math.round(ex.rank.progress * 100) + '%';

    $('#questsList').innerHTML = ex.quests.length
      ? ex.quests
          .map(
            (q) => `<div class="quest ${q.claimed ? 'claimed' : q.done ? 'done' : ''}">
        <div class="q-ico">${icon(q.icon)}</div>
        <div class="q-body">
          <div class="q-title">${esc(q.title)}</div>
          <div class="q-bar"><i style="width:${Math.min(100, (q.progress / q.target) * 100)}%"></i></div>
          <div class="q-meta">${q.progress}/${q.target} · +${q.reward} ${COIN}</div>
        </div>
        ${q.claimed ? `<span class="pill approved">${icon('check')}</span>` : q.done ? `<button class="btn primary" data-quest="${q.id}">Забрать</button>` : ''}
      </div>`
          )
          .join('')
      : '<div class="muted small">Квесты обновятся завтра.</div>';

    const c = ex.cashback;
    $('#cashbackCard').innerHTML = `
      <div class="cb-orb">${icon('coin', 'i i-lg')}</div>
      <div class="cb-body">
        <div class="cb-title">Кэшбэк 3%</div>
        <div class="muted small">${c.ready ? (c.pool >= c.min ? 'Можно забрать' : 'Копится с проигрышей') : 'Доступен раз в сутки'}</div>
      </div>
      <div style="text-align:right">
        <div class="cb-amount">${fmt(c.pool)} ${COIN}</div>
        <button class="btn tiny" id="cbClaim" ${c.canClaim ? '' : 'disabled'}>${c.canClaim ? 'Забрать' : 'копим'}</button>
      </div>`;

    const claimed = ex.achievements.filter((a) => a.claimed).length;
    $('#achCount').textContent = `${claimed}/${ex.achievements.length}`;
    $('#achGrid').innerHTML = ex.achievements
      .map(
        (a) => `<button class="ach ${a.claimed ? 'claimed' : a.done ? 'done' : ''}" data-ach="${a.id}" ${
          a.claimed || !a.done ? 'disabled' : ''
        }>
        <span class="a-ico">${icon(a.icon)}</span>
        <span class="a-body">
          <span class="a-title">${esc(a.title)}</span>
          <span class="a-reward">${a.claimed ? 'получено' : '+' + a.reward + ' ' + COIN}</span>
        </span>
      </button>`
      )
      .join('');

    $('#soundBtn').innerHTML = state.sound ? `${icon('speaker')} Звук: вкл` : `${icon('speakerOff')} Звук: выкл`;
    const resetEl = $('#questsReset');
    if (resetEl) resetEl.textContent = 'обновление в 00:00 UTC';
    renderWheel(ex);
    renderUpInv();
  }

  function wheelSvg(prizes) {
    const n = prizes.length;
    const step = 360 / n;
    let out = '';
    for (let i = 0; i < n; i++) {
      const p = prizes[i];
      const a0 = ((i * step - 90) * Math.PI) / 180;
      const a1 = (((i + 1) * step - 90) * Math.PI) / 180;
      const x0 = 100 + 95 * Math.cos(a0);
      const y0 = 100 + 95 * Math.sin(a0);
      const x1 = 100 + 95 * Math.cos(a1);
      const y1 = 100 + 95 * Math.sin(a1);
      const mid = ((i * step + step / 2 - 90) * Math.PI) / 180;
      const tx = 100 + 64 * Math.cos(mid);
      const ty = 100 + 64 * Math.sin(mid);
      out += `<path d="M100,100 L${x0.toFixed(2)},${y0.toFixed(2)} A95,95 0 0,1 ${x1.toFixed(2)},${y1.toFixed(
        2
      )} Z" fill="${p.color}" stroke="rgba(255,255,255,.06)" stroke-width=".6"/>`;
      out += `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" fill="#cfd3dd" font-size="7.4" font-weight="700" text-anchor="middle" transform="rotate(${(
        i * step +
        step / 2
      ).toFixed(1)} ${tx.toFixed(2)} ${ty.toFixed(2)})">${esc(p.label)}</text>`;
    }
    return out;
  }

  function renderWheel(ex) {
    const w = ex.wheel;
    const svg = $('#wheelSvg');
    svg.innerHTML = wheelSvg(w.prizes);
    const free = w.free;
    const left = Math.max(0, w.nextAt - Date.now());
    const hours = Math.ceil(left / 3600000);
    const btn = $('#wheelBtn');
    btn.disabled = !free;
    btn.textContent = free ? 'Крутить бесплатно' : `Бесплатная через ${hours} ч`;
    $('#wheelPaid').innerHTML = `Ещё прокрутка · ${w.cost} ${COIN}`;

    const seen = new Set();
    const rows = [];
    for (const p of w.prizes) {
      if (seen.has(p.label)) continue;
      seen.add(p.label);
      rows.push(`<div class="wp"><span>${esc(p.label)}</span><span>${p.value ? COIN + ' ' + fmt(p.value) : '—'}</span></div>`);
    }
    $('#wheelPrizes').innerHTML = rows.join('');
  }

  function renderUpInv() {
    const box = $('#upInv');
    if (!box) return;
    const inv = (state.user?.inventory || []).slice(0, 10);
    if (state.upItem) {
      box.innerHTML = `<div class="up-chip on">${
        state.upItem.img ? `<img src="${esc(state.upItem.img)}" alt="">` : icon('bolt', 'i i-sm')
      } ${esc(state.upItem.name)} · ${fmt(state.upItem.value)} ${COIN} <button class="x" data-upclear>${icon('x', 'i i-xs')}</button></div>`;
    } else if (!inv.length) {
      box.innerHTML = '<span class="empty">Инвентарь пуст — сначала выиграй подарок</span>';
    } else {
      box.innerHTML = inv
        .map(
          (i) =>
            `<button class="up-chip" data-up="${i.ts}">${
              i.img ? `<img src="${esc(i.img)}" alt="">` : icon('bolt', 'i i-sm')
            } ${fmt(i.value)} ${COIN}</button>`
        )
        .join('');
    }
    const bet = $('#betInput');
    if (bet) {
      bet.disabled = !!state.upItem;
      if (state.upItem) bet.value = state.upItem.value;
    }
  }

  function syncUpItem() {
    renderUpInv();
    haptic('light');
  }

  let wheelSpinning = false;
  let wheelAngle = 0;

  async function spinWheel(paid) {
    if (wheelSpinning) return;
    const w = state.user?.extra?.wheel;
    if (!w) return;
    if (!paid && !w.free) return toast('Бесплатная прокрутка уже использована', 'bad');
    if (paid && state.user.balance < w.cost) return toast('Недостаточно звёзд', 'bad');

    wheelSpinning = true;
    sfx.spin();
    tickTrack(4400);
    haptic('medium');
    const btn = $('#wheelBtn');
    const paidBtn = $('#wheelPaid');
    btn.disabled = paidBtn.disabled = true;
    try {
      const res = await api('/wheel/spin', { paid });
      const n = res.wheel.prizes.length;
      const step = 360 / n;
      const center = res.index * step + step / 2;
      const norm = ((wheelAngle % 360) + 360) % 360;
      const destNorm = (360 - center) % 360;
      const delta = ((destNorm - norm) + 360) % 360 + 360 * 6;
      wheelAngle += delta;
      const el = $('#wheel');
      el.style.transition = 'none';
      el.style.transform = `rotate(${wheelAngle - delta}deg)`;
      void el.offsetWidth;
      requestAnimationFrame(() => {
        el.style.transition = 'transform 4.4s cubic-bezier(.12,.72,.12,1)';
        el.style.transform = `rotate(${wheelAngle}deg)`;
      });
      await new Promise((r) => setTimeout(r, 4550));
      state.user.balance = res.balance;
      state.user.extra.wheel = res.wheel;
      setBalance(res.balance);
      if (res.prize.value > 0) {
        sfx.win();
        confetti(1);
        toast(`${icon('wheel', 'i i-sm')} ${esc(res.prize.label)} — +${fmt(res.prize.value)} ${COIN}`, 'gold', 3400);
      } else {
        sfx.lose();
        toast('Пусто. В следующий раз повезёт', 'bad');
      }
      renderWheel(state.user.extra);
      renderHistory();
    } catch (err) {
      toast(esc(err.message), 'bad');
    } finally {
      wheelSpinning = false;
      btn.disabled = paidBtn.disabled = false;
    }
  }

  async function claimQuest(id) {
    try {
      const res = await api('/quests/claim', { id });
      state.user.balance = res.balance;
      state.user.extra.quests = res.quests;
      setBalance(res.balance);
      sfx.claim();
      hapticNotify('success');
      renderExtra();
      toast(`Квест выполнен: +${fmt(res.amount)} ${COIN}`, 'good');
    } catch (err) {
      toast(esc(err.message), 'bad');
    }
  }

  async function claimAch(id) {
    try {
      const res = await api('/achievements/claim', { id });
      state.user.balance = res.balance;
      state.user.extra = res.extra;
      setBalance(res.balance);
      sfx.claim();
      hapticNotify('success');
      renderExtra();
      toast(`${icon('medal', 'i i-sm')} ${esc(res.title)}: +${fmt(res.amount)} ${COIN}`, 'gold');
    } catch (err) {
      toast(esc(err.message), 'bad');
    }
  }

  async function claimCashback() {
    try {
      const res = await api('/cashback', {});
      state.user.balance = res.balance;
      state.user.extra.cashback = res.cashback;
      setBalance(res.balance);
      sfx.claim();
      renderExtra();
      toast(`${icon('coin', 'i i-sm')} Кэшбэк +${fmt(res.amount)} ${COIN}`, 'good');
    } catch (err) {
      toast(esc(err.message), 'bad');
    }
  }

  /* ---------- case modal ---------- */
  function rarityLabel(r) {
    return (RARITY[r] || RARITY.common).label;
  }

  function caseModal(kase) {
    const items = [...kase.items, ...(kase.fakes || [])];
    const count = state.openCount || 1;
    openSheet(`
      <div class="m-head">
        <div class="m-emoji">${art({ img: kase.cover, name: kase.coverName, emoji: kase.emoji }, 'm-emoji-img')}</div>
        <div>
          <h3>${esc(kase.name)}</h3>
          <p>${esc(kase.tag)} · до ${fmt(kase.maxWin)} ${COIN}</p>
        </div>
      </div>
      <div class="reel-wrap" id="reelWrap">
        <div class="reel" id="reel"></div>
        <div class="reel-pointer"></div>
      </div>
      <div class="mult-open" id="multOpen">
        ${[1, 3, 5].map((n) => `<button data-count="${n}" class="${n === count ? 'on' : ''}">x${n}</button>`).join('')}
      </div>
      <div class="fast-row">
        <span>${count > 1 ? 'Быстрое открытие' : 'Анимация рулетки'}</span>
        <button id="fastToggle">${state.fastMode ? 'быстро' : 'плавно'}</button>
      </div>
      <div class="m-items">
        ${items
          .map(
            (i) => `<div class="m-item ${i.nft || i.fake ? 'nft' : ''}">
          <span class="m-thumb">${art(i, 'thumb')}</span>
          <span class="n">${esc(i.name)}${
            i.real?.source === 'fragment'
              ? `<span class="real">Fragment ≈ $${Math.round(i.real.usd).toLocaleString('ru-RU')} · ${fmt(
                  i.real.gram
                )} GRAM</span>`
              : i.real?.source === 'telegram'
                ? `<span class="real">Telegram · ${fmt(i.real.stars)} ${COIN}</span>`
                : ''
          }</span>
          <span class="c">${i.chance}%</span>
          <span class="v">${fmt(i.value)} ${COIN}</span>
        </div>`
          )
          .join('')}
      </div>
      <button class="btn primary big" id="openCaseBtn">Открыть за ${fmt(kase.price * count)} ${COIN}</button>
      <p class="hint">x3 и x5 открывают несколько кейсов сразу — призы суммируются на баланс. Цены настоящие: обычные подарки — официальная цена Telegram в звёздах, коллекционные (NFT) — floor-цена Fragment. Все призы выпадают с шансом из списка.</p>
    `);
    if (count > 1) $('#reelWrap').style.display = 'none';
    buildIdleReel(kase);

    const updateBtn = () => {
      const btn = $('#openCaseBtn');
      if (btn) btn.innerHTML = `Открыть за ${fmt(kase.price * (state.openCount || 1))} ${COIN}`;
    };
    $('#multOpen').addEventListener('click', (e) => {
      const b = e.target.closest('[data-count]');
      if (!b) return;
      state.openCount = Number(b.dataset.count);
      $$('#multOpen button').forEach((x) => x.classList.toggle('on', x === b));
      $('#reelWrap').style.display = state.openCount > 1 ? 'none' : '';
      updateBtn();
      haptic('light');
    });
    $('#fastToggle').addEventListener('click', () => {
      state.fastMode = !state.fastMode;
      localStorage.setItem('hg_fast', state.fastMode ? '1' : '0');
      $('#fastToggle').textContent = state.fastMode ? 'быстро' : 'плавно';
      haptic('light');
    });
    $('#openCaseBtn').addEventListener('click', () => doOpenCase(kase));
    haptic('medium');
  }

  async function refreshExtra() {
    try {
      const r = await api('/extra');
      state.user.extra = r.extra;
      renderExtra();
    } catch {}
  }

  function cellHtml(item) {
    const color = (RARITY[item.rarity] || RARITY.common).color;
    return `<div class="reel-cell" style="--rc:${color}">
      <span class="cell-art">${art(item, 'cell-img', true)}</span>
      <span class="n">${esc(item.name)}</span>
      <span class="v">${fmt(item.value)}</span>
    </div>`;
  }

  function buildIdleReel(kase) {
    const reel = $('#reel');
    if (!reel) return;
    const pool = kase.items;
    reel.style.transition = 'none';
    reel.style.transform = 'translateX(0)';
    reel.innerHTML = Array.from({ length: 12 }, () => cellHtml(pool[Math.floor(Math.random() * pool.length)])).join('');
  }

  function spinReel(kase, item) {
    return new Promise((resolve) => {
      const reel = $('#reel');
      const wrap = reel.parentElement;
      const pool = kase.items;
      const IDX = 48;
      const cells = Array.from({ length: 54 }, () => pool[Math.floor(Math.random() * pool.length)]);
      cells[IDX] = item;
      reel.innerHTML = cells.map(cellHtml).join('');
      reel.style.transition = 'none';
      reel.style.transform = 'translateX(0)';
      const cellW = 80;
      const gap = 8;
      const pad = 8;
      const wrapW = wrap.clientWidth;
      const jitter = Math.random() * 26 - 13;
      const target = pad + IDX * (cellW + gap) + cellW / 2 - wrapW / 2 + jitter;
      void reel.offsetWidth;
      requestAnimationFrame(() => {
        reel.style.transition = 'transform 3.55s cubic-bezier(.12,.74,.13,1)';
        reel.style.transform = `translateX(${-target}px)`;
      });
      setTimeout(() => {
        const cell = reel.children[IDX];
        if (cell) {
          cell.style.transform = 'scale(1.06)';
          cell.style.boxShadow = '0 0 34px rgba(255,201,74,.55)';
          cell.style.borderColor = '#ffc94a';
        }
        resolve();
      }, 3620);
    });
  }

  async function doOpenCase(kase) {
    if (state.busy) return;
    const count = state.openCount || 1;
    const price = kase.price * count;
    if (state.user.balance < price) {
      toast('Недостаточно звёзд — пополни баланс', 'bad');
      return;
    }
    state.busy = true;
    const btn = $('#openCaseBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Крутим…';
    }
    try {
      const res = await api('/open', { caseId: kase.id, count });
      state.user.balance = res.balance;
      if (res.stats) state.user.stats = res.stats;
      setBalance(res.balance);
      haptic('heavy');
      sfx.spin();
      tickTrack(3600);
      if (res.levelUp) {
        toast(`${icon('medal', 'i i-sm')} Новый ранг: ${esc(res.levelUp.rank)}${res.levelUp.bonus ? ` · +${fmt(res.levelUp.bonus)} ${COIN}` : ''}`, 'gold', 4200);
      }
      const fast = state.fastMode || count > 1;
      if (fast) {
        await new Promise((r) => setTimeout(r, 500));
        if (res.win) {
          if (res.totalValue >= price * 5) sfx.bigwin(); else sfx.win();
          confetti(1.3);
        } else sfx.lose();
        showMultiResult(kase, res, count, price);
      } else {
        await spinReel(kase, res.item);
        hapticNotify(res.win ? 'success' : 'warning');
        if (res.win) {
          if (res.item.value >= kase.price * 8) sfx.bigwin(); else sfx.win();
          confetti(res.item.value >= kase.price * 3 ? 1.6 : 1);
        } else sfx.lose();
        showCaseResult(kase, res);
      }
      refreshState();
    } catch (err) {
      toast(esc(err.message), 'bad');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `Открыть за ${fmt(kase.price * (state.openCount || 1))} ${COIN}`;
      }
      state.busy = false;
    }
  }

  function showCaseResult(kase, res) {
    const item = res.item;
    const win = res.win;
    const color = (RARITY[item.rarity] || RARITY.common).color;
    openSheet(`
      <div class="result-card">
        <div class="result-orb" style="border-color:${color}66;box-shadow:0 0 60px ${color}33">${art(item, 'result-img')}</div>
        <h3>${win ? 'Ты выбил!' : 'Выпало'}</h3>
        <div class="rv">+${fmt(item.value)} ${COIN}</div>
        <div class="rl">${esc(item.name)} · ${rarityLabel(item.rarity)}</div>
        <div class="result-actions">
          <button class="btn ghost" data-close>Забрать</button>
          <button class="btn primary" id="againBtn">Ещё раз</button>
        </div>
      </div>
      <p class="hint" style="text-align:center">Баланс: ${fmt(res.balance)} ${COIN} · приз уже зачислен</p>
    `);
    state.busy = false;
    $('#againBtn').addEventListener('click', () => {
      caseModal(kase);
      setTimeout(() => $('#openCaseBtn')?.click(), 120);
    });
  }

  function showMultiResult(kase, res, count, price) {
    const items = res.items || [res.item];
    const best = res.item;
    const color = (RARITY[best.rarity] || RARITY.common).color;
    openSheet(`
      <div class="result-card">
        <div class="result-orb" style="border-color:${color}66;box-shadow:0 0 60px ${color}33">${art(best, 'result-img')}</div>
        <h3>${res.win ? 'В плюсе!' : 'Не в этот раз'}</h3>
        <div class="rv">+${fmt(res.totalValue)} ${COIN}</div>
        <div class="rl">${count} × ${esc(kase.name)} · ставка ${fmt(price)} ${COIN}</div>
      </div>
      <div class="multi-res">
        ${items
          .map(
            (i) => `<div class="multi-item">
          ${i.img ? `<img src="${esc(i.img)}" alt="">` : `<div class="multi-ico">${icon('bolt')}</div>`}
          <div class="n">${esc(i.name)}</div>
          <div class="v">+${fmt(i.value)}</div>
        </div>`
          )
          .join('')}
      </div>
      <div class="result-actions">
        <button class="btn ghost" data-close>Забрать</button>
        <button class="btn primary" id="againBtn">Ещё раз</button>
      </div>
      <p class="hint" style="text-align:center">Баланс: ${fmt(res.balance)} ${COIN}</p>
    `);
    state.busy = false;
    $('#againBtn').addEventListener('click', () => {
      caseModal(kase);
      setTimeout(() => $('#openCaseBtn')?.click(), 120);
    });
  }

  /* ---------- upgrade ---------- */
  function multChance(mult) {
    return Math.min(49, Math.round((1 / mult) * 0.92 * 100));
  }

  function renderMults() {
    const mults = [1.5, 2, 3, 5, 10, 25, 50];
    $('#mults').innerHTML = mults
      .map(
        (m) => `<button data-mult="${m}" class="${m === state.mult ? 'on' : ''}">
      <b>x${m}</b><span>${multChance(m)}%</span>
    </button>`
      )
      .join('');
    $('#ringMult').textContent = `x${state.mult}`;
    $('#ringChance').textContent = multChance(state.mult) + '%';
  }

  async function doUpgrade() {
    if (state.busy) return;
    const item = state.upItem;
    const bet = item ? Math.round(item.value) : Math.round(Number($('#betInput').value) || 0);
    if (!item) {
      if (bet < 10) return toast(`Минимальная ставка — 10 ${COIN}`, 'bad');
      if (bet > state.user.balance) return toast('Недостаточно звёзд', 'bad');
    }
    state.busy = true;
    const ring = $('#ring');
    const btn = $('#upBtn');
    btn.disabled = true;
    btn.textContent = 'Крутим…';
    ring.classList.add('spin');
    $('#upResult').textContent = '';
    haptic('medium');
    sfx.upgrade();
    tickTrack(1100);
    try {
      const payload = { mult: state.mult };
      if (item) payload.itemTs = item.ts;
      else payload.bet = bet;
      const res = await api('/upgrade', payload);
      state.user.balance = res.balance;
      await new Promise((r) => setTimeout(r, 1300));
      setBalance(res.balance);
      ring.classList.remove('spin');
      const out = $('#upResult');
      if (res.win) {
        out.className = 'up-result win';
        out.innerHTML = `+${fmt(res.value)} ${COIN} · x${state.mult} зашёл!`;
        hapticNotify('success');
        if (res.value >= bet * 10) sfx.bigwin(); else sfx.win();
        confetti(state.mult >= 5 ? 1.4 : 0.8);
        $('#ringChance').textContent = 'WIN';
      } else {
        out.className = 'up-result lose';
        out.innerHTML = item ? `−${esc(item.name)} · не в этот раз` : `−${fmt(bet)} ${COIN} · не в этот раз`;
        hapticNotify('error');
        sfx.lose();
        $('#ringChance').textContent = '0%';
      }
      if (res.levelUp) {
        toast(`${icon('medal', 'i i-sm')} Новый ранг: ${esc(res.levelUp.rank)}${res.levelUp.bonus ? ` · +${fmt(res.levelUp.bonus)} ${COIN}` : ''}`, 'gold', 4000);
      }
      setTimeout(() => renderMults(), 2200);
      state.user.stats = res.stats;
      state.upItem = null;
      syncUpItem();
      renderUser();
      refreshFeed();
      refreshState();
    } catch (err) {
      ring.classList.remove('spin');
      toast(esc(err.message), 'bad');
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.innerHTML = 'Апгрейд ' + icon('bolt', 'i i-sm');
    }
  }

  /* ---------- deposit ---------- */
  let planTimer = null;
  function schedulePlan() {
    clearTimeout(planTimer);
    planTimer = setTimeout(() => loadPlan(), 220);
  }

  function currentDepAmount() {
    return Math.max(state.settings.minDeposit || 25, Math.round(Number($('#depInput').value) || 0));
  }

  async function loadPlan() {
    const amount = currentDepAmount();
    state.depAmount = amount;
    const box = $('#depPlan');
    box.innerHTML = '<div class="plan-skeleton"></div>';
    try {
      const data = await api(`/deposit?amount=${amount}`);
      state.plan = data;
      const p = data.plan;
      const bonus = data.bonus;
      box.innerHTML = `
        <div class="muted small" style="margin-bottom:6px">Отправь эти подарки:</div>
        ${p.items
          .map(
            (i) => `<div class="plan-row">
            <span class="plan-gift"><span class="g">${i.img ? `<img class="plan-img" src="${esc(i.img)}" alt="">` : icon('gift', 'i i-sm')}</span> ${esc(i.name || 'Gift')} <span style="color:#868d9e">×${i.count}</span></span>
            <span><b>${fmt(i.price * i.count)}</b> ${COIN}</span>
          </div>`
          )
          .join('')}
        <div class="plan-sum">
          <span>Итого к отправке</span>
          <b>${fmt(p.total)} ${COIN}</b>
        </div>
        <div class="plan-sum" style="border:0;padding-top:4px;margin-top:0">
          <span>Зачислим на баланс</span>
          <b style="font-size:15px">${fmt(p.amount)} ${COIN}</b>
        </div>
        ${bonus.bonus > 0 ? `<div class="plan-bonus">${icon('gift', 'i i-sm')} Бонус +${fmt(bonus.bonus)} ${COIN} (${Math.round(bonus.rate * 100)}%) — итого ${fmt(p.amount + bonus.bonus)} ${COIN}</div>` : ''}
      `;
    } catch (err) {
      box.innerHTML = `<div class="muted small">${esc(err.message)}</div>`;
    }
  }

  function refreshDeposit() {
    $('#depMin').textContent = state.settings.minDeposit || 25;
    renderLadder();
    renderDepHistory();
    schedulePlan();
  }

  function renderLadder() {
    const tiers = state.user?.deposit?.tiers || [];
    const claimed = state.user?.deposit?.claimed || [];
    $('#bonusLadder').innerHTML = tiers
      .map(
        (t) => `<div class="ladder-card ${claimed.includes(t.key) ? 'done' : ''}">
      <div class="r">+${Math.round(t.rate * 100)}%</div>
      <div class="t">от ${fmt(t.min)} ${COIN} ${claimed.includes(t.key) ? '· получено' : ''}</div>
    </div>`
      )
      .join('');
  }

  function renderDepHistory() {
    const list = state.deposits || [];
    const labels = { pending: 'на проверке', approved: 'зачислено', rejected: 'отклонено' };
    $('#depHistory').innerHTML = list.length
      ? list
          .map(
            (d) => `<div class="list-row">
        <div class="e">${d.status === 'approved' ? icon('check', 'i i-sm') : d.status === 'rejected' ? icon('x', 'i i-sm') : icon('clock', 'i i-sm')}</div>
        <div class="body">
          <div class="t">Пополнение #${d.id}</div>
          <div class="s">${timeAgo(d.createdAt)} · к отправке ${fmt(d.total)} ${COIN}</div>
        </div>
        <div style="text-align:right">
          <div class="v">${fmt(d.amount)} ${COIN}</div>
          <span class="pill ${d.status}">${labels[d.status] || d.status}</span>
        </div>
      </div>`
          )
          .join('')
      : '<div class="muted small" style="padding:6px 2px">Пока нет заявок.</div>';
  }

  async function submitDeposit() {
    const amount = currentDepAmount();
    if (amount < (state.settings.minDeposit || 25)) return toast(`Минимум ${state.settings.minDeposit} ${COIN}`, 'bad');
    const btn = $('#depSend');
    btn.disabled = true;
    btn.textContent = 'Отправляем…';
    try {
      const res = await api('/deposit', { amount });
      state.deposits = [res.deposit, ...(state.deposits || [])];
      renderDepHistory();
      hapticNotify('success');
      toast(`Заявка #${res.deposit.id} создана · ${fmt(res.deposit.amount)} ${COIN}`, 'gold');
      btn.innerHTML = 'Заявка отправлена ' + icon('check', 'i i-sm');
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = 'Я отправил подарки';
      }, 3200);
    } catch (err) {
      toast(esc(err.message), 'bad');
      btn.disabled = false;
      btn.textContent = 'Я отправил подарки';
    }
  }

  /* ---------- withdraw ---------- */
  function refreshWithdraw() {
    const u = state.user;
    if (!u) return;
    $('#wdAvailable').innerHTML = `${fmt(u.balance)} ${COIN}`;
    $('#wdMin').textContent = state.settings.minWithdraw || 250;
    $('#wdMinHint').textContent = state.settings.minWithdraw || 250;
    renderWdHistory();
    renderFreeGift();
    renderInventory();
  }

  function renderWdHistory() {
    const list = state.withdrawals || [];
    const labels = { pending: 'обработка', paid: 'выплачено', rejected: 'отклонено' };
    $('#wdHistory').innerHTML = list.length
      ? list
          .map(
            (w) => `<div class="list-row">
        <div class="e">${w.status === 'paid' ? icon('check', 'i i-sm') : w.status === 'rejected' ? icon('refresh', 'i i-sm') : icon('clock', 'i i-sm')}</div>
        <div class="body">
          <div class="t">Вывод #${w.id} · ${esc(w.method)}</div>
          <div class="s">${timeAgo(w.createdAt)} · ${esc(w.target)}</div>
        </div>
        <div style="text-align:right">
          <div class="v">${w.amount ? fmt(w.amount) + ' ' + COIN : 'подарок'}</div>
          <span class="pill ${w.status}">${labels[w.status] || w.status}</span>
        </div>
      </div>`
          )
          .join('')
      : '<div class="muted small" style="padding:6px 2px">Пока нет заявок.</div>';
  }

  async function submitWithdraw() {
    if (state.busy) return;
    const method = state.wdMethod;
    const amount = Math.round(Number($('#wdInput').value) || 0);
    const target = $('#wdTarget').value.trim();
    if (!target) return toast('Укажи @username или ссылку', 'bad');
    if (method === 'stars') {
      if (amount < (state.settings.minWithdraw || 250)) return toast(`Минимум ${state.settings.minWithdraw} ${COIN}`, 'bad');
      if (amount > state.user.balance) return toast('Недостаточно звёзд', 'bad');
    }
    state.busy = true;
    const btn = $('#wdBtn');
    btn.disabled = true;
    try {
      const res = await api('/withdraw', { method, amount, target });
      state.user.balance = res.balance;
      setBalance(res.balance);
      state.withdrawals = [res.withdrawal, ...(state.withdrawals || [])];
      renderWdHistory();
      refreshWithdraw();
      hapticNotify('success');
      toast(`Заявка на вывод #${res.withdrawal.id} создана`, 'gold');
      btn.innerHTML = 'Заявка создана ' + icon('check', 'i i-sm');
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = 'Создать заявку';
      }, 2600);
    } catch (err) {
      toast(esc(err.message), 'bad');
      btn.disabled = false;
    } finally {
      state.busy = false;
    }
  }

  /* ---------- bonuses ---------- */
  async function claimDaily() {
    try {
      const res = await api('/daily', {});
      state.user.balance = res.balance;
      setBalance(res.balance);
      state.user.daily.ready = false;
      state.user.daily.nextAt = Date.now() + 86400000;
      state.user.daily.streak = res.streak;
      renderUser();
      hapticNotify('success');
      confetti(0.5);
      toast(`${icon('gift', 'i i-sm')} Бонус +${fmt(res.amount)} ${COIN}`, 'good');
    } catch (err) {
      toast(esc(err.message), 'bad');
    }
  }

  async function activatePromo() {
    const code = $('#promoInput').value.trim();
    if (!code) return toast('Введи промокод', 'bad');
    try {
      const res = await api('/promo', { code });
      state.user.balance = res.balance;
      setBalance(res.balance);
      $('#promoInput').value = '';
      hapticNotify('success');
      confetti(0.6);
      toast(`${icon('ticket', 'i i-sm')} Промокод активирован: +${fmt(res.amount)} ${COIN}`, 'good');
    } catch (err) {
      toast(esc(err.message), 'bad');
    }
  }

  function shareRef() {
    const link = state.user?.ref?.link;
    if (!link) return toast('Ссылка появится после запуска бота', 'bad');
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(
      'Залетай в Lootella — кейсы с подарками'
    )}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(share);
    else window.open(share, '_blank');
  }

  async function copyRef() {
    const link = state.user?.ref?.link;
    if (!link) return toast('Ссылка появится после запуска бота', 'bad');
    try {
      await navigator.clipboard.writeText(link);
      hapticNotify('success');
      toast('Ссылка скопирована', 'good');
    } catch {
      try {
        tg?.openLink?.(link);
      } catch {}
      toast(esc(link), 'gold');
    }
  }

  async function claimFreeGift() {
    try {
      const res = await api('/freegift', {});
      state.user.freeGift.claimed = true;
      state.user.freeGift.unlocked = true;
      state.user.inventory = res.inventory;
      renderUser();
      confetti(0.8);
      hapticNotify('success');
      toast(`${icon('gift', 'i i-sm')} Подарок получен: ${esc(res.gift.name)}`, 'gold');
    } catch (err) {
      toast(esc(err.message) + (err.data?.progress ? ` · ${esc(err.data.progress)}` : ''), 'bad');
      if (state.user?.ref) {
        setTimeout(shareRef, 400);
      }
    }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Скопировано', 'good', 1400);
    } catch {
      toast(text, 'gold', 3000);
    }
    haptic('light');
  }

  /* ---------- admin ---------- */
  async function renderAdmin() {
    const body = $('#adminBody');
    body.innerHTML = '<div class="skeleton tall"></div>';
    try {
      const data = await api('/admin/overview');
      const s = data.stats;
      const pendingDep = data.deposits.filter((d) => d.status === 'pending');
      const pendingWd = data.withdrawals.filter((w) => w.status === 'pending');
      body.innerHTML = `
        <div class="adm-grid">
          <div class="adm-stat"><b>${fmt(s.users)}</b><span>юзеров · +${fmt(s.newToday)} сегодня</span></div>
          <div class="adm-stat"><b>${fmt(s.revenue)} ${COIN}</b><span>профит казино</span></div>
          <div class="adm-stat"><b>${fmt(s.wagered)} ${COIN}</b><span>оборот</span></div>
          <div class="adm-stat"><b>${fmt(s.deposited)} ${COIN}</b><span>пополнено</span></div>
          <div class="adm-stat"><b>${fmt(s.balance)} ${COIN}</b><span>на балансах</span></div>
          <div class="adm-stat"><b>${fmt(s.won)} ${COIN}</b><span>выиграно</span></div>
        </div>

        <div class="adm-card">
          <h3>${icon('card', 'i i-sm')} Пополнения (${pendingDep.length})</h3>
          ${
            pendingDep.length
              ? pendingDep
                  .map(
                    (d) => `<div class="adm-row">
            <div class="grow">
              <div class="t">#${d.id} · ${esc(d.userId)} · ${fmt(d.amount)} ${COIN}</div>
              <div class="s">к отправке ${fmt(d.total)} ${COIN} · бонус ${fmt(d.bonus)}</div>
            </div>
            <button class="btn primary" data-dep-ok="${d.id}">${icon('check', 'i i-sm')}</button>
            <button class="btn ghost" data-dep-no="${d.id}">${icon('x', 'i i-sm')}</button>
          </div>`
                  )
                  .join('')
              : '<div class="muted small">Нет заявок</div>'
          }
        </div>

        <div class="adm-card">
          <h3>${icon('banknote', 'i i-sm')} Выводы (${pendingWd.length})</h3>
          ${
            pendingWd.length
              ? pendingWd
                  .map(
                    (w) => `<div class="adm-row">
            <div class="grow">
              <div class="t">#${w.id} · ${fmt(w.amount)} ${COIN} · ${esc(w.method)}</div>
              <div class="s">${esc(w.target)}</div>
            </div>
            <button class="btn primary" data-wd-ok="${w.id}">${icon('check', 'i i-sm')}</button>
            <button class="btn ghost" data-wd-no="${w.id}">${icon('x', 'i i-sm')}</button>
          </div>`
                  )
                  .join('')
              : '<div class="muted small">Нет заявок</div>'
          }
        </div>

        <div class="adm-card">
          <h3>${icon('users', 'i i-sm')} Пользователи</h3>
          <div class="adm-form">
            <div class="row">
              <input id="admSearch" placeholder="пароль / @username / id" />
              <button class="btn primary" id="admSearchBtn">Найти</button>
            </div>
          </div>
          <div id="admUsers"></div>
        </div>

        <div class="adm-card">
          <h3>${icon('ticket', 'i i-sm')} Промокод</h3>
          <div class="adm-form">
            <div class="row"><input id="prCode" placeholder="CODE (пусто = авто)" /><input id="prAmount" type="number" value="100" /></div>
            <div class="row"><input id="prUses" type="number" value="10" placeholder="активаций" /><input id="prMin" type="number" value="0" placeholder="от пополнения" /></div>
            <button class="btn primary" id="admPromoBtn">Создать промокод</button>
          </div>
        </div>

        <div class="adm-card">
          <h3>${icon('gear', 'i i-sm')} Настройки</h3>
          <div class="adm-form">
            <div class="row"><label style="flex:1;font-size:11px;color:#8b90b5">Win rate, %</label><input id="stWin" type="number" value="${Math.round((data.settings.winRate || 0.42) * 100)}" style="width:80px" /></div>
            <div class="row"><label style="flex:1;font-size:11px;color:#8b90b5">Pity (лузов до победы)</label><input id="stPity" type="number" value="${data.settings.pity}" style="width:80px" /></div>
            <div class="row"><label style="flex:1;font-size:11px;color:#8b90b5">Джекпот, %</label><input id="stJack" type="number" step="0.1" value="${(data.settings.jackpotChance * 100).toFixed(1)}" style="width:80px" /></div>
            <div class="row"><label style="flex:1;font-size:11px;color:#8b90b5">Мин. пополнение</label><input id="stMinDep" type="number" value="${data.settings.minDeposit}" style="width:80px" /></div>
            <div class="row"><label style="flex:1;font-size:11px;color:#8b90b5">Друзей для подарка</label><input id="stRefs" type="number" value="${data.settings.refRequired}" style="width:80px" /></div>
            <div class="row">
              <button class="btn ${data.settings.maintenance ? 'primary' : 'ghost'}" id="stMaint" style="flex:1">${data.settings.maintenance ? 'Тех. перерыв ВКЛ' : 'Тех. перерыв ВЫКЛ'}</button>
              <button class="btn primary" id="admSettingsBtn" style="flex:1">Сохранить</button>
            </div>
          </div>
        </div>

        <div class="adm-card">
          <h3>${icon('megaphone', 'i i-sm')} Рассылка</h3>
          <div class="adm-form">
            <textarea id="bcText" rows="3" placeholder="Текст для всех юзеров"></textarea>
            <button class="btn primary" id="admBroadcastBtn">Отправить</button>
          </div>
        </div>

        <div class="adm-card">
          <h3>${icon('flask', 'i i-sm')} Лента</h3>
          <div class="row" style="display:flex;gap:8px">
            <button class="btn ghost" id="admFakeBtn" style="flex:1">Сгенерировать фейк-дроп</button>
            <span class="muted small" style="align-self:center">онлайн: ${fmt(data.online)}</span>
          </div>
        </div>

        <div class="adm-card">
          <h3>Логи</h3>
          ${data.logs
            .slice(0, 12)
            .map((l) => `<div class="adm-row"><div class="grow"><div class="s">${timeAgo(l.ts)}</div><div class="t">${esc(l.text)}</div></div></div>`)
            .join('')}
        </div>
      `;
      bindAdmin(data);
      $('#admSearchBtn')?.click();
    } catch (err) {
      body.innerHTML = `<div class="muted">${esc(err.message)}</div>`;
    }
  }

  async function adminUserSheet(id) {
    let data;
    try {
      data = await api('/admin/user?id=' + encodeURIComponent(id));
    } catch (err) {
      toast(esc(err.message), 'bad');
      return;
    }
    const u = data.user;
    const inv = u.inventory || [];
    const ref = u.ref || {};
    const actionBtn = (act, label, cls = 'ghost', val = '') =>
      `<button class="btn ${cls}" data-adm-act="${act}"${val !== '' ? ` data-val="${val}"` : ''}>${label}</button>`;
    openSheet(`
      <div class="m-head">
        <div class="m-emoji">${avatarHtml(u, 'ava')}</div>
        <div>
          <h3>${esc(u.firstName || u.username || u.id)}</h3>
          <p>${esc(u.username ? '@' + u.username : u.id)} · ${esc(u.password)}</p>
          <p class="muted small">${u.admin ? 'владелец / админ' : 'игрок'}${u.banned ? ' · забанен' : ''}${u.hidden ? ' · скрыт из топов' : ''}</p>
        </div>
      </div>

      <div class="adm-grid">
        <div class="adm-stat"><b>${fmt(u.balance)} ${COIN}</b><span>баланс</span></div>
        <div class="adm-stat"><b>${fmt(u.netProfit)} ${COIN}</b><span>профит игрока</span></div>
        <div class="adm-stat"><b>${fmt(u.stats.cases)}</b><span>кейсов · ${fmt(u.stats.upgrades)} апгрейдов</span></div>
        <div class="adm-stat"><b>${fmt(u.stats.deposited)} ${COIN}</b><span>пополнено · вывод ${fmt(u.stats.withdrawn)}</span></div>
      </div>

      <div class="adm-card">
        <h3>${icon('star', 'i i-sm')} Баланс и доступ</h3>
        <div class="row" style="display:flex;gap:6px;flex-wrap:wrap">
          ${actionBtn('addBalance', '+1 000', 'primary', 1000)}
          ${actionBtn('addBalance', '+10 000', 'primary', 10000)}
          ${actionBtn('addBalance', '−1 000', 'ghost', -1000)}
          ${actionBtn('setBalance', 'Задать баланс')}
        </div>
        <div class="row" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
          ${actionBtn('password', 'Сбросить пароль')}
          ${actionBtn(u.banned ? 'unban' : 'ban', u.banned ? 'Разбанить' : 'Забанить', u.banned ? 'primary' : 'ghost')}
          ${actionBtn(u.admin ? 'revokeAdmin' : 'grantAdmin', u.admin ? 'Снять админа' : 'Дать админа')}
          ${actionBtn(u.hidden ? 'unhide' : 'hide', u.hidden ? 'Показать в топах' : 'Скрыть из топов')}
          ${actionBtn('unlockFreeGift', 'Выдать free gift')}
        </div>
        <div class="row" style="display:flex;gap:6px;margin-top:6px">
          <button class="btn primary" id="admLoginBtn" style="flex:1">${icon('user', 'i i-sm')} Войти как игрок</button>
          <button class="btn ghost" id="admCopyBtn">${icon('link', 'i i-sm')}</button>
        </div>
      </div>

      <div class="adm-card">
        <h3>${icon('gift', 'i i-sm')} Инвентарь (${inv.length})</h3>
        ${
          inv.length
            ? `<div class="inventory">${inv
                .map(
                  (i) => `<div class="inv-card">
                    <div class="inv-art">${art(i, 'inv-img', true)}</div>
                    <div class="n">${esc(i.name)}</div>
                    <div class="v">${fmt(i.value)} ${COIN}</div>
                    <button class="btn ghost" data-adm-remove="${i.ts}" style="margin-top:4px;padding:4px 6px;font-size:10px">убрать</button>
                  </div>`
                )
                .join('')}</div>`
            : '<div class="muted small">Пусто</div>'
        }
        <div class="adm-form" style="margin-top:8px">
          <div class="row">
            <select id="admItemKey" style="flex:1">${data.catalog
              .map((c) => `<option value="${c.key}">${esc(c.name)}${c.nft ? ' · NFT' : ''}</option>`)
              .join('')}</select>
            <input id="admItemValue" type="number" value="500" style="width:90px" />
          </div>
          <div class="row">
            <button class="btn primary" id="admAddItem" style="flex:1">Добавить предмет</button>
            ${actionBtn('clearInventory', 'Очистить')}
          </div>
        </div>
      </div>

      <div class="adm-card">
        <h3>${icon('users', 'i i-sm')} Рефералы</h3>
        <div class="adm-row"><div class="grow"><div class="t">${fmt(ref.raw || 0)} приглашено · ${fmt(ref.credited || 0)} засчитано</div><div class="s">по ссылке ${esc(ref.by || '—')}</div></div></div>
        ${(ref.friends || [])
          .slice(-8)
          .map((f) => `<div class="adm-row"><div class="grow"><div class="t">${esc(f.name)}</div><div class="s">${f.counted ? 'засчитан' : 'на проверке'} · ${timeAgo(f.ts)}</div></div></div>`)
          .join('')}
      </div>

      <div class="adm-card">
        <h3>${icon('card', 'i i-sm')} Заявки</h3>
        ${data.deposits
          .map((x) => `<div class="adm-row"><div class="grow"><div class="t">Депозит #${x.id} · ${fmt(x.amount)} ${COIN}</div><div class="s">${esc(x.status)} · ${timeAgo(x.ts)}</div></div></div>`)
          .join('') || '<div class="muted small">Пополнений нет</div>'}
        ${data.withdrawals
          .map((x) => `<div class="adm-row"><div class="grow"><div class="t">Вывод #${x.id} · ${fmt(x.amount)} ${COIN}</div><div class="s">${esc(x.status)} · ${esc(x.method)} · ${timeAgo(x.ts)}</div></div></div>`)
          .join('')}
        <div class="row" style="display:flex;gap:6px;margin-top:8px">
          ${actionBtn('resetStats', 'Сбросить статистику')}
          ${actionBtn('resetAccount', 'Полный сброс', 'ghost')}
        </div>
      </div>
      <p class="hint">Вход как игрок даёт полный доступ к его аккаунту на 7 дней: баланс, инвентарь, история, заявки. Ссылку можно скопировать и открыть в Telegram.</p>
    `);
    bindAdminUser(u);
  }

  function bindAdminUser(u) {
    const sheet = $('#sheetBody') || document;
    const act = async (action, value) => {
      try {
        await api('/admin/user', { id: u.id, action, value });
        toast('Готово', 'good');
        adminUserSheet(u.id);
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    };
    sheet.querySelectorAll('[data-adm-act]').forEach((b) =>
      b.addEventListener('click', async () => {
        const action = b.dataset.admAct;
        if (action === 'setBalance') {
          const raw = prompt('Новый баланс, ⭐', String(u.balance));
          if (raw == null) return;
          return act('balance', Number(raw));
        }
        if (action === 'password') {
          if (!confirm('Сбросить пароль игрока?')) return;
          return act('password');
        }
        if (action === 'resetAccount') {
          if (!confirm('Полный сброс: баланс, инвентарь, статистика, рефералы. Продолжить?')) return;
          return act('resetAccount');
        }
        if (action === 'clearInventory') {
          if (!confirm('Убрать все предметы из инвентаря?')) return;
          return act('clearInventory');
        }
        return act(action, b.dataset.val !== undefined ? Number(b.dataset.val) : undefined);
      })
    );
    sheet.querySelectorAll('[data-adm-remove]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api('/admin/user', { id: u.id, action: 'removeItem', ts: b.dataset.admRemove });
          adminUserSheet(u.id);
        } catch (err) {
          toast(esc(err.message), 'bad');
        }
      })
    );
    $('#admAddItem')?.addEventListener('click', async () => {
      try {
        await api('/admin/user', {
          id: u.id,
          action: 'addItem',
          key: $('#admItemKey').value,
          value: Number($('#admItemValue').value) || 0
        });
        toast('Предмет добавлен', 'good');
        adminUserSheet(u.id);
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    });
    const getAsLink = async () => api('/admin/impersonate?id=' + encodeURIComponent(u.id));
    $('#admLoginBtn')?.addEventListener('click', async () => {
      try {
        const res = await getAsLink();
        if (tg?.initData) location.href = res.url;
        else window.open(res.url, '_blank');
        toast('Открываю аккаунт игрока', 'good');
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    });
    $('#admCopyBtn')?.addEventListener('click', async () => {
      try {
        const res = await getAsLink();
        await navigator.clipboard.writeText(res.url);
        toast('Ссылка входа скопирована', 'good');
      } catch (err) {
        toast(esc(err.message) || 'Не удалось скопировать', 'bad');
      }
    });
  }

  function bindAdmin(data) {
    const body = $('#adminBody');
    body.addEventListener('click', async (e) => {
      const depOk = e.target.closest('[data-dep-ok]');
      const depNo = e.target.closest('[data-dep-no]');
      const wdOk = e.target.closest('[data-wd-ok]');
      const wdNo = e.target.closest('[data-wd-no]');
      const userOpen = e.target.closest('[data-user-open]');
      if (userOpen) {
        adminUserSheet(userOpen.dataset.userOpen);
        return;
      }
      try {
        if (depOk) {
          await api('/admin/deposit', { id: depOk.dataset.depOk, action: 'approve' });
          toast('Пополнение зачислено', 'good');
          renderAdmin();
          refreshState();
        } else if (depNo) {
          await api('/admin/deposit', { id: depNo.dataset.depNo, action: 'reject' });
          toast('Заявка отклонена', 'gold');
          renderAdmin();
        } else if (wdOk) {
          await api('/admin/withdrawal', { id: wdOk.dataset.wdOk, action: 'approve' });
          toast('Вывод выплачен', 'good');
          renderAdmin();
        } else if (wdNo) {
          await api('/admin/withdrawal', { id: wdNo.dataset.wdNo, action: 'reject' });
          toast('Вывод отклонён', 'gold');
          renderAdmin();
          refreshState();
        }
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    });

    $('#admSearchBtn')?.addEventListener('click', async () => {
      const q = $('#admSearch').value.trim();
      const res = await api('/admin/users?q=' + encodeURIComponent(q));
      const box = $('#admUsers');
      box.innerHTML = res.users.length
        ? res.users
            .map(
              (u) => `<div class="adm-row">
          <div class="grow" data-user-open="${u.id}" style="cursor:pointer">
            <div class="t">${esc(u.name)} · ${fmt(u.balance)} ${COIN}</div>
            <div class="s">${esc(u.password)} · кейсов ${u.stats.cases} · профит ${fmt(u.net)}${u.hidden ? ' · скрыт' : ''}</div>
          </div>
          <button class="btn ghost" data-user-open="${u.id}">${icon('user', 'i i-xs')}</button>
          <button class="btn ghost" data-user-bal="${u.id}">${icon('plus', 'i i-xs')}${icon('star', 'i i-xs')}</button>
          <button class="btn ${u.banned ? 'primary' : 'ghost'}" data-user-ban="${u.id}" data-banned="${u.banned ? 1 : 0}">${u.banned ? 'разбан' : 'бан'}</button>
        </div>`
            )
            .join('')
        : '<div class="muted small">Никого не нашли</div>';

      box.querySelectorAll('[data-user-ban]').forEach((b) =>
        b.addEventListener('click', async () => {
          await api('/admin/user', { id: b.dataset.userBan, action: b.dataset.banned === '1' ? 'unban' : 'ban' });
          toast('Готово', 'good');
          $('#admSearchBtn').click();
        })
      );
      box.querySelectorAll('[data-user-bal]').forEach((b) =>
        b.addEventListener('click', async () => {
          const raw = prompt('На сколько изменить баланс? (можно минус)');
          if (!raw) return;
          await api('/admin/user', { id: b.dataset.userBal, action: 'addBalance', value: Number(raw) });
          toast('Баланс обновлён', 'good');
          $('#admSearchBtn').click();
        })
      );
    });

    $('#admPromoBtn')?.addEventListener('click', async () => {
      try {
        const res = await api('/admin/promo', {
          code: $('#prCode').value.trim(),
          amount: Number($('#prAmount').value) || 10,
          uses: Number($('#prUses').value) || 1,
          minDeposit: Number($('#prMin').value) || 0
        });
        toast(`Промокод ${esc(res.promo.code)} создан`, 'good');
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    });

    $('#admSettingsBtn')?.addEventListener('click', async () => {
      try {
        await api('/admin/settings', {
          patch: {
            winRate: (Number($('#stWin').value) || 42) / 100,
            pity: Number($('#stPity').value) || 6,
            jackpotChance: (Number($('#stJack').value) || 0) / 100,
            minDeposit: Number($('#stMinDep')?.value) || 25,
            refRequired: Number($('#stRefs')?.value) || 5
          }
        });
        toast('Настройки сохранены', 'good');
        renderAdmin();
      } catch (err) {
        toast(esc(err.message), 'bad');
      }
    });

    $('#stMaint')?.addEventListener('click', async () => {
      await api('/admin/settings', { patch: { maintenance: !data.settings.maintenance } });
      renderAdmin();
    });

    $('#admBroadcastBtn')?.addEventListener('click', async () => {
      const text = $('#bcText').value.trim();
      if (!text) return toast('Пустой текст', 'bad');
      const btn = $('#admBroadcastBtn');
      btn.disabled = true;
      btn.textContent = 'Отправляем…';
      try {
        const res = await api('/admin/broadcast', { text });
        toast(`Отправлено: ${res.sent}, ошибок: ${res.failed}`, 'good');
        btn.textContent = 'Отправлено';
      } catch (err) {
        toast(esc(err.message), 'bad');
        btn.disabled = false;
        btn.textContent = 'Отправить';
      }
    });

    $('#admFakeBtn')?.addEventListener('click', async () => {
      await api('/admin/fakefeed', {});
      toast('Фейк-дроп добавлен', 'good');
      refreshFeed();
    });
  }

  /* ---------- data ---------- */
  function hydrate(data) {
    state.user = data.user;
    state.settings = data.settings;
    state.cases = data.cases;
    state.feed = data.feed;
    state.top = data.top;
    state.online = data.online;
    state.deposits = data.deposits || state.deposits;
    state.withdrawals = data.withdrawals || state.withdrawals;
    renderUser();
    renderExtra();
    renderCases();
    renderTicker();
    renderFeedList();
    renderTop();
    renderOnline();
    renderLadder();
    renderDepHistory();
    renderWdHistory();
    if (data.feed) data.feed.forEach((f) => state.seenFeed.add(f.id));
  }

  async function refreshState() {
    try {
      const data = await api('/state');
      hydrate(data);
    } catch {}
  }

  async function refreshFeed() {
    try {
      const data = await api('/feed');
      const fresh = data.feed.filter((f) => !state.seenFeed.has(f.id));
      fresh.forEach((f) => state.seenFeed.add(f.id));
      state.feed = data.feed;
      state.online = data.online;
      renderTicker();
      renderFeedList();
      renderOnline();
      const big = fresh.find((f) => f.value >= 1500);
      if (big) {
        toast(
          `${icon('flame', 'i i-sm')} ${esc(big.name)} выбил ${esc(big.itemName || 'подарок')} <b>+${fmt(big.value)} ${COIN}</b>`,
          'gold',
          3800
        );
      }
    } catch {}
  }

  async function loadTop(by) {
    state.topBy = by;
    try {
      const data = await api('/top?by=' + by);
      state.top = data.top;
      renderTop();
    } catch {}
  }

  /* ---------- bind ---------- */
  function bind() {
    $$('[data-nav]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.nav)));
    $('#balBtn').addEventListener('click', () => switchTab('deposit'));
    $('#passChip').addEventListener('click', () => copyText(state.user?.password || ''));

    $('#casesGrid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-case]');
      if (!card) return;
      const kase = state.cases.find((c) => c.id === card.dataset.case);
      if (kase) caseModal(kase);
    });
    $('#heroSpin').addEventListener('click', () => {
      const kase = state.cases[0];
      if (kase) caseModal(kase);
    });

    // upgrade
    $('#betMax').addEventListener('click', () => {
      if (state.upItem) return;
      $('#betInput').value = Math.max(10, state.user?.balance || 10);
      haptic('light');
    });
    $('#betChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-bet]');
      if (!b || state.upItem) return;
      $('#betInput').value = b.dataset.bet;
      haptic('light');
    });
    $('#mults').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mult]');
      if (!b) return;
      state.mult = Number(b.dataset.mult);
      renderMults();
      haptic('light');
    });
    $('#upBtn').addEventListener('click', doUpgrade);
    $('#upInv').addEventListener('click', (e) => {
      if (e.target.closest('[data-upclear]')) {
        state.upItem = null;
        syncUpItem();
        return;
      }
      const chip = e.target.closest('[data-up]');
      if (!chip) return;
      const ts = Number(chip.dataset.up);
      state.upItem = (state.user?.inventory || []).find((i) => Number(i.ts) === ts) || null;
      syncUpItem();
    });

    // wheel
    $('#wheelBtn').addEventListener('click', () => spinWheel(false));
    $('#wheelPaid').addEventListener('click', () => spinWheel(true));

    // top
    $('#topTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-top]');
      if (!b) return;
      $$('#topTabs button').forEach((x) => x.classList.toggle('on', x === b));
      loadTop(b.dataset.top);
    });

    // quests / achievements / cashback
    $('#questsList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-quest]');
      if (b) claimQuest(b.dataset.quest);
    });
    $('#achGrid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ach]');
      if (b) claimAch(b.dataset.ach);
    });
    $('#cashbackCard').addEventListener('click', (e) => {
      if (e.target.closest('#cbClaim')) claimCashback();
    });

    // sound
    $('#soundBtn').addEventListener('click', () => {
      state.sound = !state.sound;
      localStorage.setItem('hg_sound', state.sound ? '1' : '0');
      $('#soundBtn').innerHTML = state.sound ? `${icon('speaker')} Звук: вкл` : `${icon('speakerOff')} Звук: выкл`;
      if (state.sound) sfx.click();
    });

    // deposit
    $('#depChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-amount]');
      if (!b) return;
      $$('#depChips button').forEach((x) => x.classList.toggle('on', x === b));
      $('#depInput').value = b.dataset.amount;
      schedulePlan();
    });
    $('#depInput').addEventListener('input', () => {
      $$('#depChips button').forEach((x) => x.classList.toggle('on', Number(x.dataset.amount) === currentDepAmount()));
      schedulePlan();
    });
    $('#depSend').addEventListener('click', submitDeposit);
    $('#copyReceiver').addEventListener('click', () => copyText('@' + (state.user?.deposit?.receiver || 'senpsio0')));
    $('#promoBtn').addEventListener('click', activatePromo);
    $('#promoInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') activatePromo();
    });

    // withdraw
    $('#wdMethods').addEventListener('click', (e) => {
      const b = e.target.closest('[data-method]');
      if (!b) return;
      state.wdMethod = b.dataset.method;
      $$('#wdMethods button').forEach((x) => x.classList.toggle('on', x === b));
      $('#wdAmountField').style.display = state.wdMethod === 'stars' ? '' : 'none';
    });
    $('#wdBtn').addEventListener('click', submitWithdraw);

    // profile
    $('#dailyBtn').addEventListener('click', claimDaily);
    $('#refShare').addEventListener('click', shareRef);
    $('#refCopy').addEventListener('click', copyRef);
    $('#refClaim').addEventListener('click', claimFreeGift);
    $('#copyPass').addEventListener('click', () => copyText(state.user?.password || ''));
    $('#openAdmin').addEventListener('click', () => switchTab('admin'));
    $('#asExit')?.addEventListener('click', () => {
      location.href = location.origin + location.pathname;
    });
    $('#admRefresh').addEventListener('click', renderAdmin);
  }

  /* ---------- init ---------- */
  async function init() {
    try {
      tg?.ready();
      tg?.expand();
      tg?.setHeaderColor?.('#05050c');
      tg?.setBackgroundColor?.('#05050c');
      tg?.disableVerticalSwipes?.();
    } catch {}

    drawStars();
    hydrateIcons();
    renderMults();
    bind();

    addEventListener(
      'pointerdown',
      () => {
        audioCtx();
        loadSfx();
      },
      { once: true }
    );

    window.__hgAudio = () => ({ ready: sfxReady, buffers: Object.keys(sfxBuf), ctx: actx?.state || 'none' });

    document.addEventListener('visibilitychange', () => {
      try {
        if (document.hidden) actx?.suspend();
        else if (state.sound) actx?.resume();
      } catch {}
    });

    try {
      const data = await api('/state');
      hydrate(data);
    } catch (err) {
      toast(esc(err.message) || 'Не удалось загрузить профиль', 'bad', 5000);
      document.querySelector('.hero h1').innerHTML = 'Открой через Telegram.<br><em>Или ?dev=1</em>';
    }

    setInterval(refreshFeed, 13000);
    setInterval(refreshState, 45000);
    setInterval(() => {
      if (state.user?.daily && !state.user.daily.ready) renderUser();
    }, 60000);
  }

  init();
})();
