// Motion helpers shared by the themes. Every helper respects prefers-reduced-motion.

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = () => reducedMotionQuery.matches;

/** The duration in ms, or 1 ms when the user prefers reduced motion. */
export const motionDuration = (ms) => (prefersReducedMotion() ? 1 : ms);

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, motionDuration(ms)));

const formatNumber = (value, decimals) =>
  value.toLocaleString('nb-NO', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const easeOutCubic = (progress) => 1 - (1 - progress) ** 3;

/**
 * Counts from data-count-from (default 0) to data-count. The element keeps its final text, so
 * readers and layout see the real number; CSS draws the moving number from data-count-display.
 */
export function countUp(element, { delay = 0, duration = 760, easing = easeOutCubic } = {}) {
  const target = Number(element.dataset.count);
  const from = Number(element.dataset.countFrom ?? 0);
  const decimals = Number(element.dataset.countDecimals ?? 0);
  if (prefersReducedMotion() || !Number.isFinite(target) || from === target) return;
  const style = getComputedStyle(element);
  element.style.setProperty('--count-color', style.color);
  element.style.setProperty('--count-shadow', style.textShadow);
  element.dataset.countDisplay = formatNumber(from, decimals);
  element.classList.add('counting');
  const start = performance.now() + delay;
  const step = (now) => {
    if (!element.isConnected) return;
    const progress = Math.min(1, Math.max(0, (now - start) / duration));
    element.dataset.countDisplay = formatNumber(from + (target - from) * easing(progress), decimals);
    if (progress < 1) requestAnimationFrame(step);
    else element.classList.remove('counting');
  };
  requestAnimationFrame(step);
}

/** Types the element's text in one character at a time; the untyped rest keeps its space. */
export function typeIn(element, { delay = 0, totalMs = 380 } = {}) {
  const text = element.textContent;
  if (prefersReducedMotion() || !text) return;
  const typed = document.createElement('span');
  typed.className = 'typed-text';
  const rest = document.createElement('span');
  rest.className = 'typed-rest';
  rest.textContent = text;
  element.replaceChildren(typed, rest);
  element.classList.add('typing');
  const stepMs = Math.min(36, Math.max(14, totalMs / text.length));
  setTimeout(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      typed.textContent = text.slice(0, count);
      rest.textContent = text.slice(count);
      if (count < text.length && element.isConnected) return;
      clearInterval(timer);
      setTimeout(() => {
        element.classList.remove('typing');
        element.textContent = text;
      }, 160);
    }, stepMs);
  }, delay);
}

/**
 * Replaces the element's number, sliding the old one out and the new one in from the side it moved
 * toward. The element's parent must be positioned. scale shrinks the number while it is away.
 */
export function rollNumber(element, value, direction, {
  enterDuration = 260,
  leaveDuration = 200,
  distancePercent = 60,
  blurPixels = 0,
  scale = 1,
  enterEasing = 'cubic-bezier(0.16, 1, 0.3, 1)',
  leaveEasing = 'cubic-bezier(0.4, 0, 0.2, 1)',
} = {}) {
  const text = String(value);
  if (element.textContent === text) return;
  if (prefersReducedMotion() || !direction) {
    element.textContent = text;
    return;
  }
  const leaving = element.cloneNode(true);
  leaving.removeAttribute('data-value');
  leaving.setAttribute('aria-hidden', 'true');
  Object.assign(leaving.style, {
    position: 'absolute',
    left: `${element.offsetLeft}px`,
    top: `${element.offsetTop}px`,
    width: `${element.offsetWidth}px`,
    pointerEvents: 'none',
  });
  element.after(leaving);
  element.textContent = text;
  const blur = (pixels) => (blurPixels ? `blur(${pixels}px)` : 'none');
  const away = (sign) => `translateY(${sign * direction * distancePercent}%)${scale === 1 ? '' : ` scale(${scale})`}`;
  leaving.animate(
    [
      { transform: 'none', opacity: 1, filter: blur(0) },
      { transform: away(-1), opacity: 0, filter: blur(blurPixels) },
    ],
    { duration: leaveDuration, easing: leaveEasing, fill: 'forwards' },
  ).finished.then(() => leaving.remove(), () => leaving.remove());
  element.animate(
    [
      { transform: away(1), opacity: 0, filter: blur(blurPixels) },
      { transform: 'none', opacity: 1, filter: blur(0) },
    ],
    { duration: enterDuration, easing: enterEasing },
  );
}

/** Calls frame() on every animation frame while element is in the document. */
export function runWhileConnected(element, frame) {
  const loop = () => {
    if (!element.isConnected) return;
    frame();
    requestAnimationFrame(loop);
  };
  loop();
}

/**
 * Takes the current view out of the layout and pins it where it is on screen, so the next view can
 * render under it at once. The caller animates the returned element and removes it.
 */
export function pinLeavingView(view) {
  const rect = view.getBoundingClientRect();
  view.classList.add('leaving');
  view.classList.remove('is-entering');
  view.inert = true;
  Object.assign(view.style, {
    position: 'fixed',
    top: `${rect.top}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
  });
  return view;
}

/**
 * Animates the direct children of a view. Animating the view itself would make it the containing block
 * of fixed children such as a bottom bar.
 */
export function animateViewChildren(view, keyframes, options) {
  return [...view.children].map((child) => child.animate(keyframes, options));
}

/** Runs update() inside a View Transition when the browser has them, otherwise directly. */
export function viewTransition(update, { navigation = 'forward' } = {}) {
  document.documentElement.dataset.navigation = navigation;
  if (!document.startViewTransition || prefersReducedMotion()) {
    update();
    return Promise.resolve();
  }
  const transition = document.startViewTransition(update);
  // A skipped transition rejects these; the update still runs.
  transition.ready.catch(() => {});
  return transition.finished.catch(() => {});
}
