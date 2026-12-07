// Little pixel robot: click empty space to drop a battery there, it flies over to eat it.
// Click the robot to say hi, or grab and throw it. Left alone, it walks to the corner and naps.
// Its battery gauge drains over time; when empty it collapses until you drop a battery.
(() => {
  'use strict';

  const hidden = window.matchMedia('(max-width: 800px), (hover: none), (prefers-reduced-motion: reduce)');
  if (hidden.matches) return;

  const FRAMES = { stand: 0, blink: 1, antenna: 2, happy: 3, eat: 4, sleep: 5, walk: [6, 7, 8, 9], dead: 10, deadBattery: 11 };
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
    '<div class="site-bot-sprite"></div>' +
    '<div class="site-bot-z">z</div>' +
    '<i class="site-bot-cell"></i><i class="site-bot-cell"></i><i class="site-bot-cell"></i>';
  document.body.append(bot);
  const sprite = bot.querySelector('.site-bot-sprite');
  const shadow = document.createElement('div');
  shadow.className = 'site-bot-shadow';
  shadow.setAttribute('aria-hidden', 'true');
  document.body.append(shadow);
  const bubble = document.createElement('div');
  bubble.className = 'site-bot-bubble';
  bubble.setAttribute('aria-hidden', 'true');
  document.body.append(bubble);
  const cells = [...bot.querySelectorAll('.site-bot-cell')];
  // vertical offset (in sprite pixels) of the gauge for each frame
  const GAUGE_OY = [2, 2, 2, 1, 2, 5, 2, 1, 2, 1, 5, 5];
  const DRAIN_MS = 5000;      // one gauge cell lasts this long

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
  let vx = 0, vy = 0, rot = 0, squash = 0;
  let grab = null;            // {dx, dy, startX, startY, startT, moved, samples}
  let suppressClick = false;
  let energy = 3;
  let dropped = false;
  let wobT = -1e9, wobAmp = 0, lastScrollY = window.scrollY, lastScrollT = now(), hungrySaid = false;

  function setFrame(i) {
    sprite.style.backgroundPosition = `${-i * size()}px 0`;
  }

  function drawGauge(frame, t) {
    const p = px(), oy = GAUGE_OY[frame] || 2, lit = Math.ceil(energy - 1e-6);
    cells.forEach((c, i) => {
      c.style.left = `${(10 + i * 2) * p}px`;
      c.style.top = `${(20 + oy) * p}px`;
      c.style.width = c.style.height = `${p}px`;
      let col = i < lit ? '#78e678' : '#46604e';
      if (energy < 1 && i === 0) col = Math.floor(t / 350) % 2 ? '#ff5a4a' : '#ffb347';   // last cell: red/orange warning, never looks empty
      c.style.background = col;
    });
  }

  function enter(next) {
    if (next === 'dead') dropped = false;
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

  // Impact debris: little pixel bits fly out, land on the floor, stay a while, then fade.
  let debrisCount = 0;
  function debris(cx, cy, strength) {
    const n = Math.min(10, 3 + Math.round(strength * 6));
    const colors = ['#faecce', '#e8d0a6', '#787c8a', '#3a2e2a'];
    for (let i = 0; i < n && debrisCount < 60; i++) {
      const d = document.createElement('div');
      d.className = 'site-bot-debris';
      d.style.background = colors[i % colors.length];
      document.body.append(d);
      debrisCount++;
      let px_ = cx, py_ = cy, dvx = (Math.random() - 0.5) * 0.5, dvy = -Math.random() * 0.45 - 0.1;
      const born = now();
      let lastT = born, restAt = 0;
      const step = () => {
        const t = now(), dt = Math.min(50, t - lastT); lastT = t;
        const ground = window.innerHeight - 10 - 6;
        if (!restAt) {
          dvy += 0.0016 * dt; px_ += dvx * dt; py_ += dvy * dt;
          if (px_ < 0 || px_ > window.innerWidth - 6) { dvx = -dvx * 0.5; px_ = clamp(px_, 0, window.innerWidth - 6); }
          if (py_ >= ground) {
            py_ = ground; dvy = -dvy * 0.35; dvx *= 0.6;
            if (Math.abs(dvy) < 0.05) restAt = t;
          }
        }
        const life = restAt ? t - restAt : 0;
        if (life > 6000) { d.remove(); debrisCount--; return; }
        d.style.opacity = life > 5000 ? String(1 - (life - 5000) / 1000) : '1';
        d.style.transform = `translate(${Math.round(px_)}px, ${Math.round(py_)}px)`;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  function dust(cx, cy) {
    for (let i = 0; i < 6; i++) {
      const d = document.createElement('div');
      d.className = 'site-bot-debris';
      d.style.background = i % 2 ? '#d8d3c8' : '#bdb7aa';
      document.body.append(d);
      const dir = i < 3 ? -1 : 1, born = now();
      let px_ = cx + dir * 20, py_ = cy, dvx = dir * (0.08 + Math.random() * 0.12), dvy = -0.05 - Math.random() * 0.08;
      const step = () => {
        const age = now() - born;
        if (age > 500) { d.remove(); return; }
        px_ += dvx * 16; py_ += dvy * 16; dvy += 0.004;
        d.style.transform = `translate(${Math.round(px_)}px, ${Math.round(py_)}px)`;
        d.style.opacity = String(1 - age / 500);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  function bonk(cx, cy, strength) {
    debris(cx, cy, strength);
    squash = 1;
  }

  function dropBattery(cx, cy) {
    if (battery) return;
    const el = document.createElement('div');
    el.className = 'site-bot-battery';
    document.body.append(el);
    const w = 12 * px(), h = 16 * px();
    battery = { el, x: clamp(cx, w, window.innerWidth - w), y: clamp(cy - h / 2, 8, window.innerHeight - h - 10), landed: true, born: now() };
    lastInput = now();
    if (['sleep', 'idle', 'toCorner', 'happy'].includes(state)) enter('idle');
    if (state === 'dead') say('...!');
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
      if (state === 'dead' && age > 400) {
        const bx = x + size() / 2, by = y + size() - 16 * px();
        const dx = bx - battery.x, dy = by - battery.y, d = Math.hypot(dx, dy);
        const v = Math.min(d, (0.4 + Math.min(1, (age - 400) / 800) * 0.8) * dt);
        if (d > 1) { battery.x += dx / d * v; battery.y += dy / d * v; }
        if (d < 24) {
          heart(battery.x, battery.y - 30); battery.el.remove(); battery = null;
          energy = 1; hungrySaid = false; say('revived!'); enter('getup');
        }
      }
      if (battery) battery.el.style.transform = `translate(${Math.round(battery.x - 6 * px())}px, ${Math.round(battery.y + bob)}px) scale(${scale})`;
    }

    // state machine
    let frame = FRAMES.stand;
    hop = 0;
    squash = Math.max(0, squash - dt / 180);
    if (state !== 'dead') {
      if (!['eat', 'happy', 'getup'].includes(state)) energy = Math.max(0, energy - dt / DRAIN_MS);
      if (energy < 1 && !hungrySaid && ['idle', 'sleep'].includes(state)) { hungrySaid = true; say('hungry...'); }
      if (energy <= 0 && !['held', 'thrown'].includes(state)) { say('low battery...'); enter('dead'); }
    }
    if (state === 'held') {
      frame = FRAMES.walk[Math.floor(t / 70) % 4];
      rot = Math.max(-25, Math.min(25, vx * 6)) + Math.sin(t / 45) * 7;
    }
    if (state === 'dead') {
      // wobble... wobble... then flop down, then show X eyes / empty battery
      const k = t - stateAt;
      if (k < 650) {
        frame = FRAMES.blink;
        rot = Math.sin(k / 55) * 9 * (1 - k / 650);
      } else {
        if (!dropped) { dropped = true; squash = 1; dust(x + size() / 2, y + size() - 4); }
        rot = 0;
        frame = Math.floor((k - 650) / 700) % 2 ? FRAMES.deadBattery : FRAMES.dead;
      }
    }
    if (state === 'thrown') {
      frame = FRAMES.happy;
      vy = Math.min(vy + 0.0013 * dt, 1.4);
      x += vx * dt; y += vy * dt;
      const maxX = window.innerWidth - size() - 4, minY = 4, maxY = floorY();
      const onFloor = y >= maxY - 0.5 && Math.abs(vy) < 0.02;
      rot += (onFloor ? vx * 0.25 : vx * 0.6) * dt;
      const hit = (speed, hx, hy) => { const st = Math.min(1.5, speed / 1.2); if (speed > 0.35) bonk(hx, hy, st); };
      if (x < 4) { hit(Math.abs(vx), 4, y + size() / 2); x = 4; vx = -vx * 0.55; }
      if (x > maxX) { hit(Math.abs(vx), maxX + size(), y + size() / 2); x = maxX; vx = -vx * 0.55; }
      if (y < minY) { hit(Math.abs(vy), x + size() / 2, minY); y = minY; vy = -vy * 0.55; }
      if (y > maxY) {
        hit(Math.abs(vy), x + size() / 2, maxY + size() - 6);
        y = maxY; vy = -vy * 0.5; vx *= 0.75;
        if (Math.abs(vy) < 0.12) vy = 0;
      }
      if (y >= maxY && vy === 0) {
        vx *= Math.pow(0.992, dt);            // floor friction
        if (Math.abs(vx) < 0.03) {
          vx = 0;
          rot = ((rot + 180) % 360 + 360) % 360 - 180;   // nearest upright
          if (energy <= 0) { say('low battery...'); enter('dead'); } else enter('getup');
        }
      }
    }
    if (state === 'getup') {
      frame = FRAMES.blink;
      rot *= Math.pow(0.985, dt);
      hop = Math.sin(Math.min(1, (t - stateAt) / 350) * Math.PI) * 3 * px();
      if (t - stateAt > 400) { rot = 0; say('@_@'); lastInput = t; enter('dizzy'); }
    }
    if (state === 'dizzy') {
      frame = Math.floor((t - stateAt) / 160) % 2 ? FRAMES.blink : FRAMES.stand;
      rot = Math.sin((t - stateAt) / 90) * 4 * (1 - (t - stateAt) / 900);
      if (t - stateAt > 900) { rot = 0; enter('idle'); }
    }
    if (!['thrown', 'held', 'getup', 'dizzy', 'dead'].includes(state)) rot *= 0.8;
    let wob = 0;
    if (!['thrown', 'held', 'dead'].includes(state)) {
      const age = t - wobT;
      if (age < 900) wob = wobAmp * Math.sin(age / 55) * Math.exp(-age / 300);
    }
    if (state === 'idle') {
      if (battery && battery.landed) {
        const side = battery.x > x + size() / 2 ? 1 : -1;
        const bh = 16 * px();
        goTo(battery.x - size() / 2 - side * (size() / 2 + 2 * px()), battery.y + bh - size(), 'toBattery');
      } else if (t - lastInput > 6000) {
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
        say(energy > 2.5 ? 'full!' : 'yum!');
        energy = Math.min(3, Math.ceil(energy - 1e-6) + 1);   // one more visible cell
        hungrySaid = false;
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
    drawGauge(frame, t);
    const bx = clamp(x + size() / 2, 60, window.innerWidth - 60);
    const by = Math.max(28, y - hop - 6);
    bubble.style.transform = `translate(${Math.round(bx)}px, ${Math.round(by)}px) translate(-50%, -100%)`;
    // shadow stays on the floor; smaller and fainter the higher the robot is
    const lift = clamp((floorY() - (y - hop)) / 420, 0, 1);
    const sw = size() * 0.56 * (1 - lift * 0.6);
    shadow.style.width = `${Math.round(sw)}px`;
    shadow.style.opacity = String(1 - lift * 0.75);
    shadow.style.transform = `translate(${Math.round(x + size() / 2 - sw / 2)}px, ${Math.round(floorY() + size() - 2 * px())}px)`;
    bot.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - hop + squash * 6)}px) rotate(${(rot + wob).toFixed(1)}deg) scale(${(1 + squash * 0.15).toFixed(3)}, ${(1 - squash * 0.2).toFixed(3)})`;
    requestAnimationFrame(tick);
  }

  function isInteractive(el) {
    return !!el.closest('a, button, input, textarea, select, label, summary, details > summary, video, iframe, [role="button"], [contenteditable], #site-bot');
  }

  document.addEventListener('click', (e) => {
    if (suppressClick || grab) return;
    if (e.button !== 0 || isInteractive(e.target)) return;
    const sel = window.getSelection && window.getSelection();
    if (sel && String(sel).length > 0) return;
    dropBattery(e.clientX, e.clientY);
  });

  bot.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bot.setPointerCapture(e.pointerId);
    grab = { dx: e.clientX - x, dy: e.clientY - y, sx: e.clientX, sy: e.clientY, st: now(), moved: false, samples: [[e.clientX, e.clientY, now()]], prev: state };
  });

  bot.addEventListener('pointermove', (e) => {
    if (!grab) return;
    if (!grab.moved && Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) > 5) {
      grab.moved = true;
      if (battery && state === 'eat') { /* keep battery */ }
      vx = 0; vy = 0;
      enter('held');
      say('whoa!');
    }
    if (!grab.moved) return;
    const t = now();
    const nx = clamp(e.clientX - grab.dx, 4, window.innerWidth - size() - 4);
    const ny = clamp(e.clientY - grab.dy, 4, floorY());
    const gdt = Math.max(8, t - (grab.lastT || t - 16));
    const ix = (e.clientX - (grab.lx ?? e.clientX)) / gdt, iy = (e.clientY - (grab.ly ?? e.clientY)) / gdt;
    grab.ex = (grab.ex || 0) * 0.55 + ix * 0.45;   // smoothed hand velocity
    grab.ey = (grab.ey || 0) * 0.55 + iy * 0.45;
    grab.lx = e.clientX; grab.ly = e.clientY; grab.lastT = t;
    vx = grab.ex;
    x = nx; y = ny;
  });

  const release = (e) => {
    if (!grab) return;
    const g = grab; grab = null;
    lastInput = now();
    if (!g.moved) {
      if (state === 'dead') { say('need battery...'); return; }
      say(['beep!', 'boop!', 'hi!'][Math.floor(Math.random() * 3)]);
      if (state !== 'eat') enter('happy');
      return;
    }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 50);
    // Forgiving release: use the smoothed hand speed, fading out only if the
    // hand has been still for a while before letting go.
    const still = now() - (g.lastT || now());
    const keep = clamp(1 - (still - 60) / 260, 0, 1);
    vx = clamp((g.ex || 0) * 1.15 * keep, -2.2, 2.2);
    vy = clamp((g.ey || 0) * 1.15 * keep, -2.2, 2.2);
    enter('thrown');
  };
  bot.addEventListener('pointerup', release);
  bot.addEventListener('pointercancel', release);
  bot.addEventListener('click', (e) => e.stopPropagation());

  window.addEventListener('scroll', () => {
    const t = now(), dy = window.scrollY - lastScrollY, dt = Math.max(16, t - lastScrollT);
    lastScrollY = window.scrollY; lastScrollT = t;
    const speed = Math.abs(dy) / dt;
    if (speed > 0.6 && t - wobT > 500) {
      wobT = t; wobAmp = Math.min(14, speed * 4) * Math.sign(dy || 1);
      if (speed > 2.5 && state !== 'dead') say('whoa!');
    }
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (hidden.matches) { bot.remove(); bubble.remove(); shadow.remove(); if (battery) battery.el.remove(); return; }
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
  img.addEventListener('error', () => { bot.remove(); bubble.remove(); shadow.remove(); });
  img.src = 'images/bot-strip.png';
})();
