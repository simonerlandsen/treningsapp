import { animateViewChildren, countUp, motionDuration, pinLeavingView, prefersReducedMotion, runWhileConnected } from '../motion.js';
import { baseTheme } from './base.js';

const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_SPRING = 'linear(0, 0.056, 0.187, 0.348, 0.51, 0.657, 0.778, 0.873, 0.942, 0.989, 1.017, 1.033, 1.038, 1.037, 1.033, 1.027, 1.021, 1.015, 1.01, 1.006, 1.003, 1.001, 1, 0.999, 1)';
const EASE_BOUNCE = 'linear(0, 0.048, 0.17, 0.336, 0.521, 0.702, 0.864, 0.998, 1.097, 1.163, 1.197, 1.205, 1.192, 1.165, 1.13, 1.092, 1.055, 1.023, 0.996, 0.977, 0.965, 0.959, 0.958, 0.961, 0.967, 0.975, 0.983, 0.99, 0.996, 1.002, 1.005, 1.008, 1.009, 1.009, 1.008, 1.006, 1.005, 1.003, 1.002, 1.001, 1)';
const ORB_HOLD_MS = 300;
const RATING_HOLD_MS = 320;
const ENDING_MS = 10_000;
const BLOOM_MS = 3400;
const SPARK_COLORS = ['#4cf2c9', '#a77bff', '#ff7ac6', '#4d7cff', '#eafff9'];
const RIPPLE_HOSTS = '.button, .done-button, .icon-button, .step-button, .machine-card, .set-chip, .menu-item, .theme-option, .stats, .segmented button, button.rest-pill, #test-banner button';

const RATINGS = {
  1: { color: '#ff6b8b', mouth: 'M-7 6Q0 0 7 6' },
  2: { color: '#ffa071', mouth: 'M-7 5Q0 2 7 5' },
  3: { color: '#ffd86e', mouth: 'M-7 4H7' },
  4: { color: '#a6f08a', mouth: 'M-7 2Q0 8 7 2' },
  5: { color: '#4cf2c9', mouth: 'M-8 1Q0 11 8 1Z' },
};

const blur = (pixels) => `blur(${pixels}px)`;
const TRANSITIONS = {
  forward: {
    out: [{ opacity: 1, transform: 'none', filter: blur(0) }, { opacity: 0, transform: 'translateX(-28px) scale(0.97)', filter: blur(10) }],
    in: [{ opacity: 0, transform: 'translateX(36px) scale(1.02)', filter: blur(12) }, { opacity: 1, transform: 'none', filter: blur(0) }],
    outMs: 380,
    inMs: 640,
  },
  back: {
    out: [{ opacity: 1, transform: 'none', filter: blur(0) }, { opacity: 0, transform: 'translateX(28px) scale(0.97)', filter: blur(10) }],
    in: [{ opacity: 0, transform: 'translateX(-36px) scale(1.02)', filter: blur(12) }, { opacity: 1, transform: 'none', filter: blur(0) }],
    outMs: 380,
    inMs: 640,
  },
  phase: {
    out: [{ opacity: 1, transform: 'none', filter: blur(0) }, { opacity: 0, transform: 'translateY(-14px) scale(0.98)', filter: blur(10) }],
    in: [{ opacity: 0, transform: 'translateY(22px) scale(0.985)', filter: blur(10) }, { opacity: 1, transform: 'none', filter: blur(0) }],
    outMs: 320,
    inMs: 600,
  },
  start: {
    out: [{ opacity: 1, transform: 'none', filter: blur(0) }, { opacity: 0, transform: 'scale(1.12)', filter: blur(18) }],
    in: [{ opacity: 0, transform: 'scale(0.9)', filter: blur(16) }, { opacity: 1, transform: 'none', filter: blur(0) }],
    outMs: 520,
    inMs: 760,
  },
};

const root = document.documentElement;
let leavingView = null;
let bloomTimer = null;

// Before the first real tap the browser blocks vibration and logs an error, so skip it.
const vibrate = (pattern) => {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate?.(pattern);
};

/** The sky reacts to the session: dimmed during rest, warmer in the last 10 s, bright when it blooms. */
function setMood(mood) {
  if (mood) root.dataset.mood = mood;
  else delete root.dataset.mood;
}

// A wave of light rolls out from the middle of the sky.
function bloomSky() {
  setMood('bloom');
  root.classList.remove('bloom-now');
  void root.offsetWidth;
  root.classList.add('bloom-now');
  clearTimeout(bloomTimer);
  bloomTimer = setTimeout(() => {
    root.classList.remove('bloom-now');
    if (root.dataset.mood === 'bloom') setMood(null);
  }, BLOOM_MS);
}

function addLightRipple(host, event) {
  const box = host.getBoundingClientRect();
  const ripple = document.createElement('span');
  ripple.className = 'light-ripple';
  ripple.style.left = `${event.clientX - box.left}px`;
  ripple.style.top = `${event.clientY - box.top}px`;
  ripple.style.setProperty('--ripple-scale', String(Math.max(box.width, box.height) / 6));
  host.append(ripple);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
}

// The orb sends out a ring, and a veil of light grows from it until it fills the screen.
function launchOrb(home) {
  const orb = home.querySelector('.orb');
  if (!orb) return;
  vibrate(14);
  orb.insertAdjacentHTML('beforeend', '<span class="orb-ripple"></span>');
  const box = orb.getBoundingClientRect();
  const centerX = box.left + box.width / 2;
  const centerY = box.top + box.height / 2;
  const reach = Math.hypot(Math.max(centerX, innerWidth - centerX), Math.max(centerY, innerHeight - centerY));
  const veil = document.createElement('div');
  veil.className = 'expand-veil';
  Object.assign(veil.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  veil.style.setProperty('--veil-scale', String((reach * 2.4) / box.width));
  document.body.append(veil);
  veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: ORB_HOLD_MS + 380, fill: 'forwards' })
    .finished.then(() => veil.remove(), () => veil.remove());
}

// Ring arcs and the glowing head follow the remaining rest; the number pulses once a second at the end.
function runRestRing(dial, restRemainingMs, restTotalMs) {
  const arcs = dial.querySelectorAll('[data-ring-arc]');
  const head = dial.querySelector('[data-ring-head]');
  const time = dial.querySelector('[data-timer-text]');
  let secondBefore = null;
  runWhileConnected(dial, () => {
    const remaining = Math.max(0, restRemainingMs() ?? 0);
    const fraction = remaining / restTotalMs;
    arcs.forEach((arc) => { arc.style.strokeDashoffset = String(fraction - 1); });
    head.style.transform = `rotate(${((1 - fraction) * 360).toFixed(2)}deg)`;
    head.style.opacity = remaining > 0 ? '1' : '0';
    const second = Math.ceil(remaining / 1000);
    if (second === secondBefore) return;
    secondBefore = second;
    const ending = remaining > 0 && remaining <= ENDING_MS;
    if (root.dataset.mood !== 'bloom') setMood(ending ? 'urgent' : 'rest');
    if (ending && !prefersReducedMotion()) {
      time.animate([{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 500, easing: EASE_OUT });
    }
  });
}

function celebrate(view, rating) {
  const anchor = view.querySelector('.recommendation');
  if (!anchor?.isConnected) return;
  bloomSky();
  vibrate(rating === 5 ? [12, 40, 12, 40, 24] : [12, 40, 18]);
  const box = anchor.getBoundingClientRect();
  const originX = box.left + box.width / 2;
  const originY = box.top + box.height * 0.38;
  const sparkCount = rating === 5 ? 64 : 36;
  for (let ringIndex = 0; ringIndex < (rating === 5 ? 2 : 1); ringIndex++) {
    const ring = document.createElement('span');
    ring.className = 'burst-ring';
    ring.style.cssText = `left:${originX}px;top:${originY}px;animation-delay:${ringIndex * 180}ms`;
    document.body.append(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
  }
  for (let index = 0; index < sparkCount; index++) {
    const spark = document.createElement('span');
    spark.className = 'spark';
    const color = SPARK_COLORS[index % SPARK_COLORS.length];
    const size = 6 + Math.random() * 10;
    spark.style.cssText = `left:${originX}px;top:${originY}px;width:${size}px;height:${size}px;background:${color};box-shadow:0 0 ${size * 2}px ${color}`;
    document.body.append(spark);
    const angle = (index / sparkCount) * Math.PI * 2 + Math.random() * 0.4;
    const distance = 110 + Math.random() * (rating === 5 ? 190 : 130);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance * 0.8;
    spark.animate(
      [
        { transform: 'translate(0, 0) scale(0.6)', opacity: 1 },
        { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) scale(1.1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${dy + 60}px) scale(0.3)`, opacity: 0 },
      ],
      { duration: 1700 + Math.random() * 900, easing: 'cubic-bezier(0.22, 0.7, 0.3, 1)', fill: 'forwards' },
    ).finished.then(() => spark.remove(), () => spark.remove());
  }
  anchor.animate([{ transform: 'none' }, { transform: 'scale(1.04)' }, { transform: 'none' }], { duration: 700, easing: EASE_BOUNCE });
}

export default {
  ...baseTheme,

  mount() {
    const sky = document.createElement('div');
    sky.className = 'sky';
    sky.setAttribute('aria-hidden', 'true');
    sky.innerHTML = `
      <div class="sky-layer">
        <span class="blob blob-teal"></span><span class="blob blob-violet"></span>
        <span class="blob blob-pink"></span><span class="blob blob-blue"></span>
      </div>
      <span class="sky-bloom"></span>
      <span class="sky-grain"></span>`;
    document.body.prepend(sky);

    // Everything tappable lights up where the finger lands.
    document.addEventListener('pointerdown', (event) => {
      const host = event.target.closest?.(RIPPLE_HOSTS);
      if (host && !prefersReducedMotion()) addLightRipple(host, event);
    });
  },

  startButton() {
    return `
      <button class="orb" data-action="start" aria-label="Start økt">
        <span class="orb-halo"></span>
        <span class="orb-rim"></span>
        <span class="orb-glass"></span>
        <span class="orb-core"></span>
        <span class="orb-label">START</span>
      </button>`;
  },

  restDial({ label }) {
    return `
      <div class="rest-dial" data-rest-dial>
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <defs>
            <linearGradient id="aurora-ring-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop class="ring-stop-start" offset="0"/><stop class="ring-stop-middle" offset="0.5"/><stop class="ring-stop-end" offset="1"/>
            </linearGradient>
          </defs>
          <circle class="ring-track" cx="120" cy="120" r="104"/>
          <circle class="ring-glow" data-ring-arc cx="120" cy="120" r="104" pathLength="1"/>
          <circle class="ring-progress" data-ring-arc cx="120" cy="120" r="104" pathLength="1"/>
          <g class="ring-head" data-ring-head><circle cx="224" cy="120" r="6"/></g>
        </svg>
        <div class="rest-center">
          <span class="rest-time" data-timer-text></span>
          <span class="rest-label">${label}</span>
        </div>
      </div>`;
  },

  faceIcon(value) {
    return `
      <svg viewBox="-17 -17 34 34" aria-hidden="true">
        <circle class="face-eye" cx="-5.5" cy="-4" r="2.2"/><circle class="face-eye" cx="5.5" cy="-4" r="2.2"/>
        <path class="face-mouth ${value === 5 ? 'filled' : ''}" d="${RATINGS[value].mouth}"/>
      </svg>`;
  },

  ratingColor(value) {
    return RATINGS[value].color;
  },

  rollOptions: { enterDuration: 620, leaveDuration: 260, distancePercent: 70, scale: 0.8, enterEasing: EASE_BOUNCE, leaveEasing: 'cubic-bezier(0.4, 0, 1, 1)' },

  transition({ kind, container, update }) {
    leavingView?.remove();
    leavingView = null;
    const previous = container.querySelector(':scope > .view:not(.leaving)');
    const holdMs = motionDuration({ start: ORB_HOLD_MS, rate: RATING_HOLD_MS }[kind] ?? 0);
    container.style.setProperty('--enter-delay', `${holdMs}ms`);
    if (kind === 'none' || !previous || prefersReducedMotion()) {
      update();
      return;
    }
    if (kind === 'start') launchOrb(previous);
    const leaving = pinLeavingView(previous);
    leavingView = leaving;
    update();
    const entering = container.querySelector(':scope > .view:not(.leaving)');
    const motion = TRANSITIONS[kind === 'rate' ? 'phase' : kind] ?? TRANSITIONS.forward;
    const outAnimations = animateViewChildren(leaving, motion.out, { duration: motion.outMs, delay: holdMs, easing: EASE_OUT, fill: 'forwards' });
    animateViewChildren(entering, motion.in, { duration: motion.inMs, delay: holdMs + (kind === 'start' ? 60 : 0), easing: EASE_SPRING, fill: 'backwards' });
    const finish = () => {
      leaving.remove();
      if (leavingView === leaving) leavingView = null;
    };
    Promise.all(outAnimations.map((animation) => animation.finished)).then(finish, finish);
  },

  enter(view, { entering, kind, phase, rating, restRemainingMs, restTotalMs }) {
    const dial = view.querySelector('[data-rest-dial]');
    if (dial) {
      if (root.dataset.mood !== 'bloom') setMood('rest');
      runRestRing(dial, restRemainingMs, restTotalMs);
    } else if (root.dataset.mood !== 'bloom') {
      setMood(null);
    }
    if (!entering) return;
    const holdMs = motionDuration({ start: ORB_HOLD_MS, rate: RATING_HOLD_MS }[kind] ?? 0);
    view.querySelectorAll('[data-count]').forEach((element, index) => countUp(element, {
      delay: holdMs + 300 + index * 60,
      duration: 1100,
      easing: (progress) => 1 - (1 - progress) ** 4,
    }));
    const restRemaining = restRemainingMs();
    if (phase === 'set' && kind === 'phase' && restRemaining !== null && restRemaining <= 0) bloomSky();
    if (phase === 'result' && kind === 'rate' && rating >= 4 && !prefersReducedMotion()) {
      setTimeout(() => celebrate(view, rating), holdMs + 420);
    }
  },
};
