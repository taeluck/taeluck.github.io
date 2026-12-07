// Phone version of the pixel robot: a reading-progress buddy.
// It walks along the bottom edge as you scroll, its battery fills with your progress,
// it cheers at the end, and tapping it flies you back to the top.
(() => {
  'use strict';

  const mobile = window.matchMedia('(max-width: 800px), (hover: none)');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!mobile.matches || calm.matches) return;

  const FRAMES = { stand: 0, blink: 1, antenna: 2, happy: 3, walk: [6, 7, 8, 9] };
  const GAUGE_OY = [2, 2, 2, 1, 2, 5, 2, 1, 2, 1, 5, 5];
  const P = 1.6;                 // screen pixels per sprite pixel
  const SIZE = 30 * P;
  const now = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const bot = document.createElement('div');
  bot.id = 'site-bot-m';
  bot.setAttribute('role', 'button');
  bot.setAttribute('aria-label', 'Back to top');
  bot.innerHTML = '<div class="site-bot-m-sprite"></div>' +
    '<i class="site-bot-m-cell"></i><i class="site-bot-m-cell"></i><i class="site-bot-m-cell"></i>';
  const shadow = document.createElement('div');
  shadow.className = 'site-bot-m-shadow';
  const bubble = document.createElement('div');
  bubble.className = 'site-bot-m-bubble';
  bubble.setAttribute('aria-hidden', 'true');
  document.body.append(shadow, bot, bubble);

  const sprite = bot.querySelector('.site-bot-m-sprite');
  const cells = [...bot.querySelectorAll('.site-bot-m-cell')];

  let x = 8, lastScrollAt = -1e9, walkFrame = 0, walkAt = 0, cheered = false, flyingAt = -1e9, bubbleTimer = 0;

  function say(text, ms = 1600) {
    bubble.textContent = text;
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
  }

  function progress() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
  }

  function tick() {
    const t = now();
    const p = progress();
    const targetX = 8 + p * (window.innerWidth - SIZE - 16);
    x += (targetX - x) * 0.18;

    let frame = FRAMES.stand, hop = 0;
    const moving = t - lastScrollAt < 180 || Math.abs(targetX - x) > 1;
    if (t - flyingAt < 700) {
      frame = FRAMES.happy;
      hop = Math.sin(Math.min(1, (t - flyingAt) / 700) * Math.PI) * 26;
    } else if (p > 0.985) {
      frame = FRAMES.happy;
      hop = Math.max(0, Math.sin(t / 140)) * 4;
      if (!cheered) { cheered = true; say('thanks for reading!', 2200); }
    } else if (moving) {
      if (t - walkAt > 110) { walkFrame = (walkFrame + 1) % 4; walkAt = t; }
      frame = FRAMES.walk[walkFrame];
    } else {
      frame = (t % 3600) < 140 ? FRAMES.blink : (Math.floor(t / 800) % 2 ? FRAMES.antenna : FRAMES.stand);
    }
    if (p < 0.9) cheered = false;

    sprite.style.backgroundPosition = `${-frame * SIZE}px 0`;

    // battery gauge follows reading progress
    const lit = Math.ceil(p * 3 - 1e-6);
    const oy = GAUGE_OY[frame] || 2;
    cells.forEach((c, i) => {
      c.style.left = `${(10 + i * 2) * P}px`;
      c.style.top = `${(20 + oy) * P}px`;
      c.style.width = c.style.height = `${P}px`;
      c.style.background = i < lit ? '#78e678' : '#46604e';
    });

    const bottom = window.innerHeight - SIZE - 6;
    bot.style.transform = `translate(${Math.round(x)}px, ${Math.round(bottom - hop)}px)`;
    shadow.style.transform = `translate(${Math.round(x + SIZE * 0.22)}px, ${Math.round(bottom + SIZE - 4)}px)`;
    shadow.style.opacity = String(1 - Math.min(0.7, hop / 40));
    const bw = bubble.offsetWidth || 140;
    const bx = clamp(x + SIZE / 2, bw / 2 + 6, window.innerWidth - bw / 2 - 6);
    bubble.style.transform = `translate(${Math.round(bx)}px, ${Math.round(bottom - hop - 4)}px) translate(-50%, -100%)`;

    requestAnimationFrame(tick);
  }

  window.addEventListener('scroll', () => { lastScrollAt = now(); }, { passive: true });

  bot.addEventListener('click', () => {
    if (window.scrollY < 40) { say(['beep!', 'boop!', 'hi!'][Math.floor(Math.random() * 3)]); flyingAt = now() - 350; return; }
    say('to the top!');
    flyingAt = now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const img = new Image();
  img.addEventListener('load', () => { bot.classList.add('ready'); requestAnimationFrame(tick); });
  img.addEventListener('error', () => { bot.remove(); shadow.remove(); bubble.remove(); });
  img.src = 'images/bot-strip.png';
})();
