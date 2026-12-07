// Little pixel robot: click empty space to drop a battery there, it flies over to eat it.
// Click the robot to say hi. Left alone, it rolls into the corner and naps.
(() => {
  'use strict';

  const hidden = window.matchMedia('(max-width: 800px), (hover: none), (prefers-reduced-motion: reduce)');
  if (hidden.matches) return;

  const FRAMES = { stand: 0, blink: 1, antenna: 2, happy: 3, eat: 4, sleep: 5, walk: [6, 7, 8, 9] };
  const FRAME_PX = 30;
  const px = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bot-px')) || 3;
  const size = () => FRAME_PX * px();
  const floorY = () => window.innerHeight - size() - 10;
  const now = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const bot = document.createElement('div');
  bot.id = 'site-bot';
  bot.setAttribute('aria-hidden', 'true');
  bot.innerHTML =
    '<div class="site-bot-shadow"></div><div class="site-bot-sprite"></div>' +
    '<div class="site-bot-bubble"></div><div class="site-bot-z">z</div>';
  document.body.append(bot);
  const sprite = bot.querySelector('.site-bot-sprite');
  const bubble = bot.querySelector('.site-bot-bubble');

  const corner = () => window.innerWidth - size() - 24;
  let x = corner();
  let y = floorY();
  let target = x;
  let targetY = y;
  let state = 'idle';
  let stateAt = now();
  let lastInput = now();
  let battery = null;
  let hop = 0;
  let last = now();
  let walkFrame = 0;
  let walkAt = 0;
  let bubbleTimer = 0;

  function setFrame(i) {
    sprite.style.backgroundPosition = `${-i * size()}px 0`;
  }

  function enter(next) {
    state = next;
    stateAt = now();
    bot.dataset.state = next;
  }

  function say(text) {
    bubble.textContent = text;
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 1200);
  }

  function heart(cx, cy) {
    const h = document.createElement('div');
    h.className = 'site-bot-pop';
    h.style.transform = `translate(${Math.round(cx - 10)}px, ${Math.round(cy)}px)`;
    document.body.append(h);
    setTimeout(() => h.remove(), 1200);
  }

  function dropBattery(cx, cy) {
    if (battery) return;
    const el = document.createElement('div');
    el.className = 'site-bot-battery';
    document.body.append(el);
    const w = 12 * px(), h = 16 * px();
    battery = { el, x: clamp(cx, w, window.innerWidth - w), y: clamp(cy - h / 2, 8, window.innerHeight - h - 10), landed: true, born: now() };
    lastInput = now();
    if (state === 'sleep' || state === 'idle' || state === 'toCorner' || state === 'happy') enter('idle');
  }

  function goTo(tx, ty, next) {
    target = clamp(tx, 8, window.innerWidth - size() - 8);
    targetY = clamp(ty, 8, floorY());
    enter(next);
  }

  function tick() {
    const t = now();
    const dt = Math.min(50, t - last);
    last = t;

    // battery floats where it was dropped
    if (battery) {
      const age = t - battery.born;
      const scale = Math.min(1, age / 160);
      const bob = Math.sin(age / 300) * 2;
      battery.el.style.transform = `translate(${Math.round(battery.x - 6 * px())}px, ${Math.round(battery.y + bob)}px) scale(${scale})`;
    }

    // state machine
    let frame = FRAMES.stand;
    hop = 0;
    if (state === 'idle') {
      if (battery && battery.landed) {
        const side = battery.x > x + size() / 2 ? 1 : -1;
        const bh = 16 * px();
        goTo(battery.x - size() / 2 - side * (size() / 2 + 2 * px()), battery.y + bh - size(), 'toBattery');
      } else if (t - lastInput > 9000) {
        goTo(corner(), floorY(), 'toCorner');
      } else {
        frame = (t % 3600) < 140 ? FRAMES.blink : (Math.floor(t / 700) % 2 ? FRAMES.antenna : FRAMES.stand);
      }
    }
    if (state === 'toBattery' || state === 'toCorner') {
      const fast = state === 'toBattery';
      const dx = target - x, dy = targetY - y, dist = Math.hypot(dx, dy);
      const v = (fast ? 0.32 : 0.09) * dt;
      if (t - walkAt > (fast ? 90 : 170)) { walkFrame = (walkFrame + 1) % 4; walkAt = t; }
      frame = FRAMES.walk[walkFrame];
      if (dist <= v) {
        x = target; y = targetY;
        if (fast && battery) enter('eat');
        else enter('sleep');
      } else {
        x += dx / dist * v; y += dy / dist * v;
      }
    }
    if (state === 'eat') {
      frame = Math.floor((t - stateAt) / 160) % 2 ? FRAMES.eat : FRAMES.stand;
      if (t - stateAt > 1100) {
        if (battery) { heart(battery.x, battery.y - 30); battery.el.remove(); battery = null; }
        say('yum!');
        enter('happy');
      }
    }
    if (state === 'happy') {
      frame = FRAMES.happy;
      hop = Math.max(0, Math.sin((t - stateAt) / 100)) * 2 * px();
      if (t - stateAt > 1200) { lastInput = t; enter('idle'); }
    }
    if (state === 'sleep') {
      frame = FRAMES.sleep;
      if (battery && battery.landed) enter('idle');
    }

    setFrame(frame);
    bot.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - hop)}px)`;
    requestAnimationFrame(tick);
  }

  function isInteractive(el) {
    return !!el.closest('a, button, input, textarea, select, label, summary, details > summary, video, iframe, [role="button"], [contenteditable], #site-bot');
  }

  document.addEventListener('click', (e) => {
    if (e.button !== 0 || isInteractive(e.target)) return;
    const sel = window.getSelection && window.getSelection();
    if (sel && String(sel).length > 0) return;
    dropBattery(e.clientX, e.clientY);
  });

  bot.addEventListener('click', (e) => {
    e.stopPropagation();
    lastInput = now();
    say(['beep!', 'boop!', 'hi!'][Math.floor(Math.random() * 3)]);
    if (state === 'eat') return;
    enter('happy');
  });

  window.addEventListener('resize', () => {
    if (hidden.matches) { bot.remove(); if (battery) battery.el.remove(); return; }
    x = clamp(x, 8, window.innerWidth - size() - 8);
    y = clamp(y, 8, floorY());
    if (state === 'sleep') { x = corner(); y = floorY(); }
  }, { passive: true });

  const img = new Image();
  img.addEventListener('load', () => {
    bot.dataset.state = 'idle';
    bot.classList.add('ready');
    requestAnimationFrame(tick);
  });
  img.addEventListener('error', () => bot.remove());
  img.src = 'images/bot-strip.png';
})();
