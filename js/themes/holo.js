import {
  animateViewChildren,
  countUp,
  motionDuration,
  pinLeavingView,
  prefersReducedMotion,
  runWhileConnected,
  typeIn,
} from '../motion.js';
import { baseTheme } from './base.js';

const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_IN = 'cubic-bezier(0.55, 0, 0.85, 0.35)';
const WARP_MS = 440;
const RATING_LOCK_MS = 520;

const RATINGS = {
  1: { color: '#ff3d6e', mouth: 'M-7 7Q0 1 7 7' },
  2: { color: '#ffc21a', mouth: 'M-7 6Q0 3.5 7 6' },
  3: { color: '#cfe9ef', mouth: 'M-6.5 5H6.5' },
  4: { color: '#38f6ff', mouth: 'M-7 3.5Q0 9.5 7 3.5' },
  5: { color: '#7dffd9', mouth: 'M-8 2.5Q0 13 8 2.5Z' },
};

// Before the first real tap the browser blocks vibration and logs an error, so skip it.
const vibrate = (pattern) => {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate?.(pattern);
};

// Degrees run clockwise from twelve o'clock.
function polarToCartesian(radius, degrees, center) {
  const radians = (degrees * Math.PI) / 180;
  return [center + radius * Math.sin(radians), center - radius * Math.cos(radians)];
}

function arcPath(radius, fromDegrees, toDegrees, center = 160) {
  const [x0, y0] = polarToCartesian(radius, fromDegrees, center);
  const [x1, y1] = polarToCartesian(radius, toDegrees, center);
  const largeArc = toDegrees - fromDegrees > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const lineElement = ([x1, y1], [x2, y2], attributes = '') =>
  `<line ${attributes} x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`;

// Five rotating layers around the START core; the block gauge shows this week's sessions against the goal.
function startRings(sessionsThisWeek, weeklyGoal) {
  const ticks = Array.from({ length: 90 }, (_, index) => {
    const long = index % 9 === 0;
    return lineElement(polarToCartesian(154, index * 4, 160), polarToCartesian(long ? 144 : 149, index * 4, 160), `class="ring-tick ${long ? 'long' : ''}"`);
  }).join('');

  const arcs = [[8, 74], [124, 196], [244, 292]].map(([from, to]) => `<path class="ring-arc" d="${arcPath(136, from, to)}"/>`).join('')
    + [[80, 118], [200, 238], [298, 360]].map(([from, to]) => `<path class="ring-arc faint" d="${arcPath(136, from, to)}"/>`).join('');
  const [amberX, amberY] = polarToCartesian(136, 99, 160);

  const blockCount = 30;
  const sweepStart = 210;
  const blockSpan = 300 / blockCount;
  const litCount = Math.round(blockCount * Math.min(1, sessionsThisWeek / weeklyGoal));
  const blocks = Array.from({ length: blockCount }, (_, index) => {
    const from = sweepStart + index * blockSpan + 1.2;
    const state = index < litCount ? 'lit' : index === litCount ? 'next' : '';
    return `<path class="gauge-block ${state}" style="--i:${index}" d="${arcPath(120, from, from + blockSpan - 2.4)}"/>`;
  }).join('');
  const [labelX, labelY] = polarToCartesian(120, 180, 160);

  const innerArcs = [[0, 46], [180, 226]].map(([from, to]) => `<path class="ring-arc faint" d="${arcPath(98, from, to)}"/>`).join('');
  const [alertX, alertY] = polarToCartesian(98, 52, 160);

  const layer = (index, spinClass, content) =>
    `<div class="ring-layer" style="--i:${index}"><svg class="${spinClass}" viewBox="0 0 320 320" aria-hidden="true">${content}</svg></div>`;

  return `
    ${layer(0, 'spin-a', ticks)}
    ${layer(1, 'spin-b', `${arcs}<circle class="ring-dot" cx="${amberX.toFixed(1)}" cy="${amberY.toFixed(1)}" r="2.6"/>`)}
    ${layer(2, '', `${blocks}<text class="gauge-label" x="${labelX}" y="${labelY + 3}">UKE <tspan class="value">${sessionsThisWeek}/${weeklyGoal}</tspan></text>`)}
    ${layer(3, 'spin-c', '<circle class="ring-dashed" cx="160" cy="160" r="108"/>')}
    ${layer(4, 'spin-d', `${innerArcs}<circle class="ring-dot alert" cx="${alertX.toFixed(1)}" cy="${alertY.toFixed(1)}" r="1.8"/>`)}`;
}

// One segment per second of rest; the newest unlit segment fades out over its second.
function runRestDial(dial, restRemainingMs, restTotalMs) {
  const segments = [...dial.querySelectorAll('.rest-seg')];
  const head = dial.querySelector('[data-sweep-head]');
  const eyebrow = dial.querySelector('[data-rest-eyebrow]');
  let litBefore = -1;
  let fadingSegment = null;
  runWhileConnected(dial, () => {
    const remaining = Math.max(0, restRemainingMs() ?? 0);
    const units = (remaining / restTotalMs) * segments.length;
    const lit = Math.ceil(units);
    if (lit !== litBefore) {
      segments.forEach((segment, index) => segment.classList.toggle('on', index < lit));
      if (fadingSegment) fadingSegment.style.opacity = '';
      fadingSegment = segments[lit - 1] ?? null;
      litBefore = lit;
    }
    if (fadingSegment) fadingSegment.style.opacity = (0.2 + 0.8 * (units - (lit - 1))).toFixed(3);
    head.style.transform = `rotate(${((remaining / restTotalMs) * 360).toFixed(2)}deg)`;
    const label = remaining <= 0 ? 'KLAR' : remaining <= 10_000 ? 'SISTE 10 SEK' : 'HVILE';
    if (eyebrow.textContent !== label) eyebrow.textContent = label;
  });
}

const TRANSITION_FRAMES = {
  forward: {
    out: [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateX(-32px) scale(0.98)', filter: 'blur(3px)' }],
    in: [{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }],
  },
  back: {
    out: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(36px) scale(0.98)' }],
    in: [{ opacity: 0, transform: 'translateX(-28px)' }, { opacity: 1, transform: 'none' }],
  },
  phase: {
    out: [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-14px) scale(0.985)', filter: 'blur(3px)' }],
    in: [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
  },
};

// The rings spin up and fly outward, the core flares, and the rest of home blurs away.
function warpOut(home) {
  vibrate([10, 30, 18]);
  const spins = [...home.querySelectorAll('.ring-layer svg')].flatMap((svg) => svg.getAnimations());
  const started = performance.now();
  const ramp = (now) => {
    const progress = Math.min(1, (now - started) / 520);
    spins.forEach((animation) => animation.updatePlaybackRate(1 + progress * progress * 40));
    if (progress < 1 && home.isConnected) requestAnimationFrame(ramp);
  };
  requestAnimationFrame(ramp);

  home.querySelectorAll('.ring-layer').forEach((layer, index) => layer.animate(
    [
      { transform: 'scale(1)', opacity: 1 },
      { transform: `scale(${0.94 - index * 0.02})`, opacity: 1, offset: 0.3 },
      { transform: `scale(${3.4 - index * 0.35})`, opacity: 0 },
    ],
    { duration: 760, delay: index * 26, easing: EASE_IN, fill: 'forwards' },
  ));
  home.querySelector('.start-core')?.animate(
    [
      { transform: 'scale(0.93)', opacity: 1, filter: 'brightness(1)' },
      { transform: 'scale(1.08)', opacity: 1, filter: 'brightness(1.8)', offset: 0.35 },
      { transform: 'scale(2.6)', opacity: 0, filter: 'brightness(2.4) blur(6px)' },
    ],
    { duration: 620, easing: EASE_IN, fill: 'forwards' },
  );
  home.querySelector('.warp-streaks')?.animate(
    [{ opacity: 0, transform: 'scale(0.35) rotate(0deg)' }, { opacity: 0.75, offset: 0.45 }, { opacity: 0, transform: 'scale(2.4) rotate(30deg)' }],
    { duration: 820, easing: EASE_IN, fill: 'forwards' },
  );
  home.querySelector('.start-halo')?.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(2)' }], { duration: 500, fill: 'forwards' });
  home.querySelectorAll('.home-top, .home-figure').forEach((element) => element.animate(
    [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'scale(1.12)', filter: 'blur(8px)' }],
    { duration: 480, delay: 60, easing: EASE_IN, fill: 'forwards' },
  ));
  document.querySelector('.hex-grid')?.animate(
    [{ transform: 'scale(1)', opacity: 0.07 }, { transform: 'scale(1.25)', opacity: 0.16, offset: 0.6 }, { transform: 'scale(1)', opacity: 0.07 }],
    { duration: 1000, easing: 'ease-in-out' },
  );
  return animateViewChildren(home, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, delay: WARP_MS, fill: 'forwards' });
}

function celebrate(view) {
  const anchor = view.querySelector('.recommendation');
  if (!anchor?.isConnected) return;
  const rect = anchor.getBoundingClientRect();
  const burst = document.createElement('div');
  burst.className = 'burst';
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  const waves = [0, 140, 300].map((delay) => `<span class="burst-wave" style="--delay:${delay}ms"></span>`).join('');
  const sparks = Array.from({ length: 22 }, (_, index) => {
    const angle = (index / 22) * 360 + (index % 2 ? 6 : -4);
    const distance = 90 + (index % 4) * 26;
    const color = index % 5 === 0 ? 'var(--amber)' : 'var(--cyan)';
    return `<span class="burst-spark" style="--angle:${angle}deg; --distance:${distance}px; --delay:${60 + (index % 3) * 50}ms; --spark-color:${color}"></span>`;
  }).join('');
  burst.innerHTML = waves + sparks;
  view.append(burst);
  anchor.classList.add('celebrate');
  vibrate([14, 50, 14, 50, 28]);
  setTimeout(() => burst.remove(), 1600);
}

let leavingView = null;

export default {
  ...baseTheme,

  mount() {
    const grid = document.createElement('div');
    grid.className = 'hex-grid';
    grid.setAttribute('aria-hidden', 'true');
    document.body.append(grid);
  },

  startButton({ sessionsThisWeek, weeklyGoal }) {
    return `
      <div class="start">
        <div class="warp-streaks"></div>
        <div class="start-halo"></div>
        ${startRings(sessionsThisWeek, weeklyGoal)}
        <button class="start-core" data-action="start" aria-label="Start økt">
          <span class="start-label">START</span>
          <span class="start-sub">NY ØKT</span>
        </button>
      </div>`;
  },

  restDial({ label }) {
    const segments = Array.from({ length: 120 }, (_, index) => {
      const angle = index * 3 + 1.5;
      return lineElement(polarToCartesian(118, angle, 150), polarToCartesian(136, angle, 150), 'class="rest-seg"');
    }).join('');
    const innerTicks = Array.from({ length: 60 }, (_, index) =>
      lineElement(polarToCartesian(98, index * 6, 150), polarToCartesian(index % 5 === 0 ? 93 : 96, index * 6, 150))).join('');
    return `
      <div class="rest-dial" data-rest-dial>
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <g class="rest-outer-wrap"><circle class="rest-outer" cx="150" cy="150" r="146"/></g>
          <g class="rest-inner-ticks">${innerTicks}</g>
          <g class="rest-seg-glow">${segments}</g>
          <circle class="rest-track" cx="150" cy="150" r="108"/>
          <circle class="rest-arc" cx="150" cy="150" r="108" pathLength="1" data-timer-ring/>
          <g class="sweep-head" data-sweep-head>
            <line x1="150" y1="10" x2="150" y2="36"/>
            <path d="M150 40l-4 6h8z"/>
          </g>
        </svg>
        <div class="rest-center">
          <span class="rest-eyebrow" data-rest-eyebrow>HVILE</span>
          <span class="rest-time" data-timer-text></span>
          <span class="rest-label">${label}</span>
        </div>
      </div>`;
  },

  faceIcon(value) {
    return `
      <svg viewBox="-24 -24 48 48" aria-hidden="true">
        <circle class="face-orbit" r="22"/>
        <circle class="face-ring" r="16.5" pathLength="100" stroke-dasharray="70 4 18 8"/>
        <circle class="face-eye" cx="-5.5" cy="-3.5" r="1.9"/>
        <circle class="face-eye" cx="5.5" cy="-3.5" r="1.9"/>
        <path class="face-mouth ${value === 5 ? 'filled' : ''}" d="${RATINGS[value].mouth}"/>
      </svg>`;
  },

  ratingColor(value) {
    return RATINGS[value].color;
  },

  figureOverlay() {
    return '<span class="figure-scan" aria-hidden="true"></span><span class="figure-tag" aria-hidden="true">3D ⟲</span>';
  },

  rollOptions: { blurPixels: 2 },

  transition({ kind, container, update }) {
    leavingView?.remove();
    leavingView = null;
    const previous = container.querySelector(':scope > .view:not(.leaving)');
    const holdMs = { start: WARP_MS, rate: RATING_LOCK_MS }[kind] ?? 0;
    container.style.setProperty('--enter-delay', `${motionDuration(holdMs)}ms`);
    if (kind === 'none' || !previous || prefersReducedMotion()) {
      update();
      return;
    }
    const leaving = pinLeavingView(previous);
    leavingView = leaving;
    update();
    const entering = container.querySelector(':scope > .view:not(.leaving)');
    const finish = () => {
      leaving.remove();
      if (leavingView === leaving) leavingView = null;
    };

    if (kind === 'start') {
      const outAnimations = warpOut(leaving);
      animateViewChildren(
        entering,
        [{ opacity: 0, transform: 'scale(0.84)', filter: 'blur(10px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
        { duration: 620, delay: WARP_MS, easing: EASE_OUT, fill: 'backwards' },
      );
      Promise.all(outAnimations.map((animation) => animation.finished)).then(finish, finish);
      return;
    }

    const frames = TRANSITION_FRAMES[kind === 'rate' ? 'phase' : kind] ?? TRANSITION_FRAMES.forward;
    const outAnimations = animateViewChildren(leaving, frames.out, { duration: 260, delay: holdMs, easing: EASE_IN, fill: 'forwards' });
    animateViewChildren(entering, frames.in, { duration: 440, delay: holdMs + 70, easing: EASE_OUT, fill: 'backwards' });
    Promise.all(outAnimations.map((animation) => animation.finished)).then(finish, finish);
  },

  enter(view, { entering, kind, phase, rating, restRemainingMs, restTotalMs }) {
    const dial = view.querySelector('[data-rest-dial]');
    if (dial) runRestDial(dial, restRemainingMs, restTotalMs);
    if (!entering) return;
    const holdMs = motionDuration({ start: WARP_MS, rate: RATING_LOCK_MS }[kind] ?? 0);
    view.querySelectorAll('.topbar-title h1, .center-title').forEach((element) => typeIn(element, { delay: holdMs + 140 }));
    view.querySelectorAll('[data-count]').forEach((element, index) => countUp(element, { delay: holdMs + 320 + index * 60 }));
    if (phase === 'result' && kind === 'rate' && rating >= 4 && !prefersReducedMotion()) {
      setTimeout(() => celebrate(view), holdMs + 560);
    }
  },

  press(target) {
    if (target.matches('.button.primary, .done-button')) {
      target.classList.remove('ping');
      void target.offsetWidth;
      target.classList.add('ping');
    }
  },
};
