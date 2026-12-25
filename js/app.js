import { createBodyView } from './body3d.js';
import { MUSCLE_NAMES } from './exercises.js';
import { machineIllustration } from './illustrations.js';
import { PLOT_WIDTH_FRACTION, progressChart } from './progress-chart.js';
import { recommendNext, totalLoad, WEIGHT_STEP } from './progression.js';
import {
  SETS_PER_EXERCISE,
  addCustomExercise,
  allEntries,
  allExercises,
  currentDate,
  entriesFor,
  findEntry,
  findExercise,
  isTestMode,
  latestEntry,
  loadActive,
  localDateTimeString,
  plannedSets,
  saveActive,
  saveEntry,
  startTestMode,
  todayString,
} from './store.js';

const REST_MS = 120_000;
const WEEKLY_SESSION_GOAL = 2;
const MONTHS = ['jan', 'feb', 'mars', 'april', 'mai', 'juni', 'juli', 'aug', 'sept', 'okt', 'nov', 'des'];
const RATINGS = [
  { value: 1, label: 'Tungt', color: '#ff4d5e', mouth: 'M-9 8Q0 0 9 8' },
  { value: 2, label: 'Litt tungt', color: '#ff9a3d', mouth: 'M-9 7Q0 3 9 7' },
  { value: 3, label: 'OK', color: '#ffd84d', mouth: 'M-9 5H9' },
  { value: 4, label: 'Bra', color: '#9be15d', mouth: 'M-9 3Q0 9 9 3' },
  { value: 5, label: 'Veldig bra', color: '#3dffa8', mouth: 'M-10 2Q0 14 10 2Z' },
];

const appElement = document.getElementById('app');
const body = createBodyView();

// Persisted so a reload or a killed app does not lose sets or the rest timer.
const session = loadActive() ?? { exercise: null, restEndsAt: null };
let screen = session.exercise ? 'exercise' : 'home';
let editingSetIndex = null;
// The machine shown on the machine screen, chosen from the menu's machine list.
let selectedMachineId = null;

const persist = () => saveActive(session);

// ---------- Formatting ----------

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function formatSets(sets) {
  if (sets.every((set) => set.w === sets[0].w)) {
    const weight = sets[0].w;
    if (sets.every((set) => set.r === sets[0].r)) return `${weight}kgx${sets[0].r}x${sets.length}`;
    return `${weight}kg ${sets.map((set) => set.r).join(' + ')}`;
  }
  return sets.map((set) => `${set.w}kgx${set.r}`).join(' + ');
}

function formatSetsShort(sets) {
  if (sets.every((set) => set.w === sets[0].w)) return `${sets[0].w} kg · ${sets.map((set) => set.r).join(' · ')}`;
  return sets.map((set) => `${set.w}×${set.r}`).join(' · ');
}

function formatDay(dateString) {
  const [, month, day] = dateString.slice(0, 10).split('-').map(Number);
  return `${day}. ${MONTHS[month - 1]}`;
}

/** "I dag" or "I går" for the two latest days, otherwise the date. */
function formatRecentDay(dateString) {
  const yesterday = localDateTimeString(new Date(currentDate().getTime() - 86_400_000)).slice(0, 10);
  if (dateString.startsWith(todayString())) return 'I dag';
  if (dateString.startsWith(yesterday)) return 'I går';
  return formatDay(dateString);
}

function daysAgo(dateString) {
  const days = Math.round((new Date(todayString()) - new Date(dateString.slice(0, 10))) / 86_400_000);
  if (days === 0) return 'i dag';
  if (days === 1) return 'i går';
  return `for ${days} dager siden`;
}

function formatRecommendation(sets) {
  const uniform = sets.every((set) => set.w === sets[0].w && set.r === sets[0].r);
  if (!uniform) return formatSetsShort(sets);
  return `${sets[0].w}<small>kg</small> × ${sets[0].r}<small>× ${sets.length}</small>`;
}

const formatClock = (ms) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const formatPercent = (fraction) => {
  const percent = Math.round(fraction * 1000) / 10;
  return `${percent > 0 ? '+' : ''}${percent.toLocaleString('nb-NO')} %`;
};

const muscleList = (names) => names.map((name) => MUSCLE_NAMES[name]).join(' · ');

// ---------- Derived data ----------

function sessionDates() {
  return [...new Set(allEntries().map((entry) => entry.date.slice(0, 10)))].sort();
}

function mondayOf(dateString) {
  const date = new Date(dateString);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDateTimeString(date).slice(0, 10);
}

/** Sets per muscle over the last 7 days, scaled to 0–1 where 9 sets is full. */
function weeklyMuscleHeat() {
  const since = localDateTimeString(new Date(currentDate().getTime() - 7 * 86_400_000));
  const setsByMuscle = {};
  for (const entry of allEntries()) {
    if (entry.date < since) continue;
    const exercise = findExercise(entry.exerciseId);
    if (!exercise) continue;
    for (const name of exercise.primary) setsByMuscle[name] = (setsByMuscle[name] ?? 0) + entry.sets.length;
    for (const name of exercise.secondary) setsByMuscle[name] = (setsByMuscle[name] ?? 0) + entry.sets.length * 0.5;
  }
  return Object.fromEntries(Object.entries(setsByMuscle).map(([name, sets]) => [name, Math.min(1, sets / 9)]));
}

function doneTodayIds() {
  const today = todayString();
  return new Set(allEntries().filter((entry) => entry.date.startsWith(today)).map((entry) => entry.exerciseId));
}

function sortedExercises() {
  const since = localDateTimeString(new Date(currentDate().getTime() - 60 * 86_400_000));
  const doneToday = doneTodayIds();
  const score = (exercise) => {
    const entries = entriesFor(exercise.id);
    return entries.filter((entry) => entry.date >= since).length * 1000 + entries.length;
  };
  return allExercises()
    .map((exercise) => ({ exercise, score: score(exercise), doneToday: doneToday.has(exercise.id) }))
    .sort((a, b) => a.doneToday - b.doneToday || b.score - a.score);
}

// ---------- Feedback: sound, vibration, screen lock ----------

let audioContext = null;
function beep(times = 3) {
  try {
    audioContext ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const start = audioContext.currentTime + i * 0.22;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.frequency.value = i === times - 1 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.4, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.2);
    }
  } catch {
    // No audio available.
  }
}

const vibrate = (pattern) => navigator.vibrate?.(pattern);

let wakeLock = null;
async function keepScreenOn(on) {
  try {
    if (on && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

// ---------- Session flow ----------

function draftForSet(exercise, setIndex) {
  const planned = exercise.plan[setIndex];
  if (setIndex === 0) return { ...planned };
  // Keep a weight change from the previous set.
  const previousDone = exercise.sets[setIndex - 1];
  const previousPlanned = exercise.plan[setIndex - 1];
  return { w: Math.max(0, planned.w + previousDone.w - previousPlanned.w), r: planned.r };
}

function startExercise(exerciseId) {
  const plan = plannedSets(exerciseId);
  session.exercise = { exerciseId, plan, sets: [], phase: 'set', entryId: null, rating: null, recommendation: null };
  session.exercise.draft = draftForSet(session.exercise, 0);
  editingSetIndex = null;
  persist();
  navigate('exercise');
}

function completeSet() {
  const exercise = session.exercise;
  exercise.sets.push({ ...exercise.draft });
  session.restEndsAt = Date.now() + REST_MS;
  vibrate(40);
  if (exercise.sets.length < SETS_PER_EXERCISE) {
    exercise.phase = 'rest';
    exercise.draft = draftForSet(exercise, exercise.sets.length);
  } else {
    exercise.phase = 'rate';
    storeExerciseEntry();
  }
  editingSetIndex = null;
  persist();
  render();
}

function storeExerciseEntry() {
  const exercise = session.exercise;
  exercise.entryId ??= `entry-${Date.now()}`;
  const existing = findEntry(exercise.entryId);
  saveEntry({
    id: exercise.entryId,
    exerciseId: exercise.exerciseId,
    date: existing?.date ?? localDateTimeString(),
    sets: exercise.sets.map((set) => ({ ...set })),
    ...(exercise.rating ? { rating: exercise.rating, recommendation: exercise.recommendation } : {}),
  });
}

function rate(value) {
  const exercise = session.exercise;
  exercise.rating = value;
  exercise.recommendation = recommendNext(exercise.sets, value);
  exercise.phase = 'result';
  storeExerciseEntry();
  vibrate(value >= 4 ? [30, 60, 30] : 30);
  persist();
  render();
}

function leaveExercise() {
  const exercise = session.exercise;
  if (exercise && exercise.sets.length && !exercise.entryId) {
    const count = exercise.sets.length;
    if (!confirm(`Avslutte apparatet? ${count === 1 ? 'Settet' : `De ${count} settene`} du har tatt blir lagret.`)) return false;
    storeExerciseEntry();
  }
  session.exercise = null;
  editingSetIndex = null;
  persist();
  return true;
}

function finishRestEarly() {
  if (session.exercise?.phase === 'rest') {
    session.exercise.phase = 'set';
    session.restEndsAt = null;
    persist();
    render();
  }
}

// ---------- Rest timer ----------

let restAlarmFor = null;
function tick() {
  const remaining = session.restEndsAt ? session.restEndsAt - Date.now() : null;
  for (const element of document.querySelectorAll('[data-timer-text]')) {
    element.textContent = remaining > 0 ? formatClock(remaining) : 'Klar!';
  }
  for (const element of document.querySelectorAll('[data-timer-ring]')) {
    const fraction = remaining > 0 ? remaining / REST_MS : 0;
    element.style.strokeDashoffset = String(1 - fraction);
    element.closest('.ring')?.classList.toggle('ending', remaining !== null && remaining < 10_000);
  }
  for (const element of document.querySelectorAll('[data-timer-pill]')) {
    element.hidden = !(remaining > -5_000 && session.restEndsAt);
    element.classList.toggle('ready', remaining <= 0);
  }

  if (session.restEndsAt && remaining <= 0 && restAlarmFor !== session.restEndsAt) {
    restAlarmFor = session.restEndsAt;
    if (remaining > -3_000) {
      beep();
      vibrate([250, 120, 250, 120, 500]);
    }
    if (session.exercise?.phase === 'rest') {
      session.exercise.phase = 'set';
      persist();
      render();
    }
  }
  if (session.restEndsAt && remaining < -5_000) {
    session.restEndsAt = null;
    persist();
  }
}
setInterval(tick, 250);

// ---------- Navigation ----------

const PARENT_SCREENS = { list: 'home', summary: 'home', menu: 'home', machines: 'menu', machine: 'machines', statistics: 'menu', export: 'menu' };
const parentByScreen = { ...PARENT_SCREENS };

function navigate(nextScreen, parentScreen = PARENT_SCREENS[nextScreen]) {
  if (parentScreen) parentByScreen[nextScreen] = parentScreen;
  screen = nextScreen;
  keepScreenOn(screen === 'exercise' || screen === 'list');
  render();
  window.scrollTo(0, 0);
}

function goBack() {
  if (screen === 'exercise') {
    if (leaveExercise()) navigate('list');
  } else if (parentByScreen[screen]) {
    navigate(parentByScreen[screen]);
  }
}

history.replaceState({ root: true }, '');
history.pushState({ app: true }, '');
window.addEventListener('popstate', () => {
  if (screen === 'home') {
    history.back();
    return;
  }
  goBack();
  history.pushState({ app: true }, '');
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    keepScreenOn(screen === 'exercise' || screen === 'list');
    tick();
  }
});

// ---------- Rendering ----------

const restPill = () => isTestMode()
  ? `<button class="rest-pill" data-timer-pill data-action="skip-time" hidden><span class="dot"></span><span data-timer-text></span><span class="skip-icon">⏩</span></button>`
  : `<div class="rest-pill" data-timer-pill hidden><span class="dot"></span><span data-timer-text></span></div>`;

const topbar = (title, subtitle = '', showRestPill = true) => `
  <header class="topbar">
    <button class="icon-button" data-action="back" aria-label="Tilbake">
      <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>
    </button>
    <div class="topbar-title"><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>
    ${showRestPill ? restPill() : ''}
  </header>`;

function renderHome() {
  const dates = sessionDates();
  const thisMonday = mondayOf(todayString());
  const sessionsThisWeek = dates.filter((date) => date >= thisMonday).length;
  const since30 = localDateTimeString(new Date(currentDate().getTime() - 30 * 86_400_000)).slice(0, 10);
  const sessionsLast30 = dates.filter((date) => date >= since30).length;
  const lastDate = dates.at(-1);
  const weekDots = Array.from({ length: Math.max(WEEKLY_SESSION_GOAL, sessionsThisWeek) }, (_, i) =>
    `<span class="week-dot ${i < sessionsThisWeek ? 'filled' : ''}"></span>`).join('');

  return `
    <section class="home">
      <div class="body-backdrop" data-body-stage></div>
      <div class="home-top">
        <div class="home-bar">
          <button class="icon-button" data-action="menu" aria-label="Meny">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>
        </div>
        <div class="stats" data-action="home-statistics" role="button" aria-label="Vis statistikk">
          <div class="stat">
            <div class="week-dots">${weekDots}</div>
            <span>${sessionsThisWeek} av ${WEEKLY_SESSION_GOAL} denne uka</span>
          </div>
          <div class="stat"><strong>${sessionsLast30}</strong><span>økter på 30 dager</span></div>
          <div class="stat"><strong>${lastDate ? formatRecentDay(lastDate) : '–'}</strong><span>siste økt</span></div>
        </div>
      </div>
      <button class="start-button" data-action="start">
        <span class="start-ring"></span>
        <span class="start-label">START</span>
      </button>
      <div class="body-frame" data-body-frame>
        <div class="hero-caption">Muskler trent siste 7 dager</div>
      </div>
    </section>`;
}

function machineCard(exercise, { action, doneToday = false, showTarget = false }) {
  const latest = latestEntry(exercise.id);
  const next = latest?.recommendation;
  return `
    <button class="machine-card ${doneToday ? 'done' : ''}" data-action="${action}" data-id="${exercise.id}">
      <div class="machine-art">${machineIllustration(exercise.id)}</div>
      <div class="machine-info">
        <h3>${escapeHtml(exercise.name)}</h3>
        <p class="machine-last">${latest ? formatSetsShort(latest.sets) : 'Ny'}</p>
        <p class="muted">${latest ? daysAgo(latest.date) : muscleList(exercise.primary)}</p>
        ${showTarget && next && next.kind !== 'same' && !doneToday ? `<span class="tag">Mål: ${next.sets[0].w} kg × ${next.sets[0].r}</span>` : ''}
        ${doneToday ? '<span class="tag done-tag">✓ Ferdig i dag</span>' : ''}
      </div>
    </button>`;
}

function renderList() {
  const cards = sortedExercises().map(({ exercise, doneToday }) => machineCard(exercise, { action: 'choose', doneToday, showTarget: true }));
  return `
    ${topbar('Velg apparat')}
    <section class="machine-grid">
      ${cards.join('')}
      <button class="machine-card add-card" data-action="add-exercise">
        <span class="add-plus">+</span><span>Nytt apparat</span>
      </button>
    </section>
    <div class="bottom-bar"><button class="button secondary wide" data-action="finish-day">Ferdig for i dag</button></div>`;
}

const stepper = (field, value, unit, step) => `
  <div class="stepper" data-field="${field}">
    <button class="step-button" data-action="step" data-field="${field}" data-step="${-step}" aria-label="Mindre">−</button>
    <div class="step-value"><span data-value="${field}">${value}</span><small>${unit}</small></div>
    <button class="step-button" data-action="step" data-field="${field}" data-step="${step}" aria-label="Mer">+</button>
  </div>`;

function doneSetChips(exercise) {
  return `<div class="done-sets">${exercise.sets.map((set, index) => `
    <button class="set-chip ${editingSetIndex === index ? 'editing' : ''}" data-action="edit-set" data-index="${index}">
      <span class="set-chip-label">Sett ${index + 1}</span>
      <span class="set-chip-value">${set.w} kg × ${set.r}</span>
      <svg viewBox="0 0 24 24" class="pencil"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>
    </button>`).join('')}
  </div>
  ${editingSetIndex !== null ? `
    <div class="edit-panel" data-edit-index="${editingSetIndex}">
      ${stepper('edit-w', exercise.sets[editingSetIndex].w, 'kg', WEIGHT_STEP)}
      ${stepper('edit-r', exercise.sets[editingSetIndex].r, 'reps', 1)}
      <button class="button secondary wide" data-action="close-edit">Lagre</button>
    </div>` : ''}`;
}

function setDots(exercise) {
  return `<div class="set-dots">${Array.from({ length: SETS_PER_EXERCISE }, (_, i) => {
    const state = i < exercise.sets.length ? 'done' : i === exercise.sets.length && exercise.phase === 'set' ? 'current' : '';
    return `<span class="set-dot ${state}"></span>`;
  }).join('')}</div>`;
}

function renderExercise() {
  const exercise = session.exercise;
  const definition = findExercise(exercise.exerciseId);
  const previous = latestEntry(exercise.exerciseId);
  const header = topbar(definition.name, muscleList([...definition.primary, ...definition.secondary]), false);

  if (exercise.phase === 'rest') {
    return `${header}
      <section class="rest">
        <div class="ring">
          <svg viewBox="0 0 220 220">
            <defs><linearGradient id="ring-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#3ee8ff"/><stop offset="1" stop-color="#b96bff"/></linearGradient></defs>
            <circle class="ring-track" cx="110" cy="110" r="96"/>
            <circle class="ring-progress" data-timer-ring cx="110" cy="110" r="96" pathLength="1"/>
          </svg>
          <div class="ring-center">
            <span class="ring-time" data-timer-text></span>
            <span class="ring-label">Pause før sett ${exercise.sets.length + 1}</span>
          </div>
        </div>
        ${setDots(exercise)}
        ${doneSetChips(exercise)}
        <div class="actions">
          ${isTestMode() ? '<button class="button test wide" data-action="skip-time">⏩ Hopp over tiden</button>' : ''}
          <button class="button secondary wide" data-action="skip-rest">Start sett ${exercise.sets.length + 1} nå</button>
        </div>
      </section>`;
  }

  if (exercise.phase === 'rate') {
    return `${header}
      <section class="exercise">
        <div class="body-stage small"></div>
        <h2 class="center-title">Hvordan gikk det?</h2>
        <div class="faces">${RATINGS.map((rating) => `
          <button class="face" data-action="rate" data-value="${rating.value}" style="--face-color:${rating.color}">
            <svg viewBox="-20 -20 40 40"><circle r="17"/><circle class="eye" cx="-6" cy="-4" r="2.2"/><circle class="eye" cx="6" cy="-4" r="2.2"/><path class="mouth" d="${rating.mouth}"/></svg>
            <span>${rating.label}</span>
          </button>`).join('')}
        </div>
        <div class="rest-inline">${restPill()}</div>
        ${doneSetChips(exercise)}
      </section>`;
  }

  if (exercise.phase === 'result') {
    const recommendation = exercise.recommendation;
    const loadToday = totalLoad(exercise.sets);
    const loadNext = totalLoad(recommendation.sets);
    const previousEntry = entriesFor(exercise.exerciseId)
      .filter((entry) => entry.id !== exercise.entryId)
      .reduce((latest, entry) => (!latest || entry.date > latest.date ? entry : latest), null);
    const loadBefore = previousEntry ? totalLoad(previousEntry.sets) : null;
    const maxLoad = Math.max(loadToday, loadNext, loadBefore ?? 0);
    const bar = (label, value, className) => `
      <div class="load-row"><span>${label}</span>
        <div class="load-track"><div class="load-fill ${className}" style="--fill:${value / maxLoad}"></div></div>
        <strong>${Math.round(value)} kg</strong></div>`;
    const explanation = {
      weight: `${recommendation.targetChange > 0 ? '+' : '−'}${WEIGHT_STEP} kg ga nærmest målet på ${formatPercent(recommendation.targetChange)} total belastning.`,
      reps: `${recommendation.targetChange > 0 ? '1 rep mer' : '1 rep mindre'} per sett ga nærmest målet på ${formatPercent(recommendation.targetChange)} total belastning.`,
      same: 'Hold samme vekt og reps til det kjennes bra.',
    }[recommendation.kind];
    return `${header}
      <section class="exercise">
        <div class="body-stage small"></div>
        <div class="recommendation ${recommendation.kind}">
          <span class="eyebrow">Neste gang</span>
          <div class="recommendation-main">${formatRecommendation(recommendation.sets)}</div>
          <span class="change">${formatPercent(recommendation.change)} total belastning</span>
          <p class="muted">${explanation}</p>
        </div>
        <div class="loads">
          ${loadBefore !== null ? bar('Forrige', loadBefore, 'before') : ''}
          ${bar('I dag', loadToday, 'today')}
          ${bar('Neste', loadNext, 'next')}
        </div>
        <div class="rest-inline">${restPill()}</div>
        <div class="actions">
          <button class="button primary wide" data-action="next-exercise">Neste apparat</button>
          <button class="button secondary wide" data-action="finish-day">Ferdig for i dag</button>
        </div>
      </section>`;
  }

  const setIndex = exercise.sets.length;
  const planned = exercise.plan[setIndex];
  return `${header}
    <section class="exercise">
      <div class="body-stage"></div>
      ${setDots(exercise)}
      <div class="set-label">Sett ${setIndex + 1} av ${SETS_PER_EXERCISE}</div>
      ${stepper('w', exercise.draft.w, 'kg', WEIGHT_STEP)}
      ${stepper('r', exercise.draft.r, 'reps', 1)}
      <p class="hint">${previous?.recommendation && previous.recommendation.kind !== 'same' ? `Mål: ${planned.w} kg × ${planned.r}` : 'Som forrige gang'}${previous ? ` · Sist: ${formatSetsShort(previous.sets)}` : ''}</p>
      <button class="done-button" data-action="complete-set">Ferdig</button>
    </section>`;
}

const appEntries = () => allEntries().filter((entry) => !entry.id.startsWith('seed-'));

const SUMMARY_DATA_POINTS = 5;

function todaysEntries() {
  const today = todayString();
  return allEntries().filter((entry) => entry.date.startsWith(today)).sort((a, b) => a.date.localeCompare(b.date));
}

function sortedHistory(exerciseId) {
  return entriesFor(exerciseId).slice().sort((a, b) => a.date.localeCompare(b.date));
}

/** Change in total load from the second-newest to the newest of the entries. */
function changeChip(entries) {
  const latest = entries.at(-1);
  const previous = entries.at(-2);
  if (!previous) return '<span class="change-chip">Første gang</span>';
  const change = totalLoad(latest.sets) / totalLoad(previous.sets) - 1;
  const direction = change > 0.0005 ? 'up' : change < -0.0005 ? 'down' : 'flat';
  return `<span class="change-chip ${direction}"><span class="arrow">${{ up: '▲', down: '▼', flat: '■' }[direction]}</span>${formatPercent(change)}</span>`;
}

function progressCardHeader(exerciseId, entries, setsLabel) {
  return `
    <header>
      <div>
        <h3>${escapeHtml(findExercise(exerciseId)?.name ?? exerciseId)}</h3>
        <p class="muted">${setsLabel}: ${formatSetsShort(entries.at(-1).sets)}</p>
      </div>
      ${changeChip(entries)}
    </header>`;
}

function renderSummary() {
  const entries = todaysEntries();
  const setCount = entries.reduce((sum, entry) => sum + entry.sets.length, 0);
  const loadToday = entries.reduce((sum, entry) => sum + totalLoad(entry.sets), 0);
  const weekday = currentDate().toLocaleDateString('nb-NO', { weekday: 'long' });

  const cards = entries.map((entry, index) => {
    const history = sortedHistory(entry.exerciseId).filter((other) => other.date <= entry.date).slice(-SUMMARY_DATA_POINTS);
    const delay = 0.25 + index * 0.18;
    return `
      <article class="progress-card" style="animation-delay:${delay}s">
        ${progressCardHeader(entry.exerciseId, history, 'I dag')}
        ${progressChart(history, { delaySeconds: delay + 0.2, today: todayString() })}
      </article>`;
  });

  return `
    ${topbar('Økta er ferdig', `${weekday[0].toUpperCase()}${weekday.slice(1)} ${formatDay(todayString())}`)}
    <section class="summary">
      <div class="summary-stats">
        <div class="stat"><strong>${entries.length}</strong><span>apparater</span></div>
        <div class="stat"><strong>${setCount}</strong><span>sett</span></div>
        <div class="stat"><strong>${Math.round(loadToday).toLocaleString('nb-NO')}</strong><span>kg løftet totalt</span></div>
      </div>
      ${cards.join('')}
      <button class="button primary wide" data-action="home">Til start</button>
    </section>`;
}

// ---------- Statistics ----------

const STATISTICS_WINDOW_SIZES = [5, 10];
let statisticsWindowSize = STATISTICS_WINDOW_SIZES[0];
// Points scrolled back from the newest entry, per exercise.
const statisticsOffsets = new Map();

function statisticsWindow(exerciseId) {
  const history = sortedHistory(exerciseId);
  const maxOffset = Math.max(0, history.length - statisticsWindowSize);
  const offset = Math.min(statisticsOffsets.get(exerciseId) ?? 0, maxOffset);
  const endIndex = history.length - offset;
  const startIndex = Math.max(0, endIndex - statisticsWindowSize);
  return { history, entries: history.slice(startIndex, endIndex), startIndex, endIndex, maxOffset };
}

function statisticsCardContent(exerciseId, { animate, delaySeconds = 0 }) {
  const { history, entries, startIndex, endIndex } = statisticsWindow(exerciseId);
  const thumbLeft = (startIndex / history.length) * 100;
  const thumbWidth = ((endIndex - startIndex) / history.length) * 100;
  return `
    ${progressCardHeader(exerciseId, entries, 'Siste i utvalget')}
    <div class="pan-area" data-pan-exercise="${exerciseId}">
      ${progressChart(entries, { delaySeconds, animate, today: todayString(), scaleEntries: history })}
    </div>
    <div class="window-range">
      <div class="window-track"><div class="window-thumb" style="left:${thumbLeft}%;width:${thumbWidth}%"></div></div>
      <div class="window-labels">
        <span>${formatDay(entries[0].date)} – ${formatDay(entries.at(-1).date)}</span>
        <span>${startIndex + 1}–${endIndex} av ${history.length}</span>
      </div>
    </div>`;
}

const windowSizeControl = () => `
  <div class="segmented" role="group" aria-label="Antall punkter">
    ${STATISTICS_WINDOW_SIZES.map((size) => `
      <button data-action="window-size" data-size="${size}" aria-pressed="${size === statisticsWindowSize}">${size} punkter</button>`).join('')}
  </div>`;

function renderStatistics() {
  const exercisesWithHistory = allExercises()
    .map((exercise) => ({ exercise, latest: latestEntry(exercise.id) }))
    .filter(({ latest }) => latest)
    .sort((a, b) => b.latest.date.localeCompare(a.latest.date));
  const entries = allEntries();
  const setCount = entries.reduce((sum, entry) => sum + entry.sets.length, 0);
  const loadTotal = entries.reduce((sum, entry) => sum + totalLoad(entry.sets), 0);

  const cards = exercisesWithHistory.map(({ exercise }, index) => `
    <article class="progress-card" data-statistics-card="${exercise.id}" style="animation-delay:${0.15 + index * 0.08}s">
      ${statisticsCardContent(exercise.id, { animate: true, delaySeconds: 0.3 + index * 0.08 })}
    </article>`);

  return `
    ${topbar('Statistikk', 'Total belastning per apparat')}
    <section class="summary statistics">
      <div class="summary-stats">
        <div class="stat"><strong>${sessionDates().length}</strong><span>økter</span></div>
        <div class="stat"><strong>${setCount.toLocaleString('nb-NO')}</strong><span>sett</span></div>
        <div class="stat"><strong>${Math.round(loadTotal / 1000).toLocaleString('nb-NO')} tonn</strong><span>løftet totalt</span></div>
      </div>
      <div class="statistics-controls">
        ${windowSizeControl()}
        <p class="muted">Dra et diagram mot høyre for å gå tilbake i tid.</p>
      </div>
      ${cards.join('')}
    </section>`;
}

function updateStatisticsCard(exerciseId) {
  const card = appElement.querySelector(`[data-statistics-card="${exerciseId}"]`);
  if (card) card.innerHTML = statisticsCardContent(exerciseId, { animate: false });
}

// Dragging a statistics chart moves its window one point per point spacing.
let chartPan = null;
// The click that ends a drag arrives right after pointerup; later taps must still work.
const DRAG_CLICK_WINDOW_MS = 400;
let suppressClicksUntil = 0;
appElement.addEventListener('pointerdown', (event) => {
  const area = event.target.closest('[data-pan-exercise]');
  if (!area) return;
  const exerciseId = area.dataset.panExercise;
  const { maxOffset } = statisticsWindow(exerciseId);
  const svgWidth = area.querySelector('svg').getBoundingClientRect().width;
  chartPan = {
    exerciseId,
    maxOffset,
    startX: event.clientX,
    startOffset: statisticsOffsets.get(exerciseId) ?? 0,
    pixelsPerPoint: (svgWidth * PLOT_WIDTH_FRACTION) / Math.max(1, statisticsWindowSize - 1),
    moved: false,
  };
});
appElement.addEventListener('pointermove', (event) => {
  if (!chartPan) return;
  const distance = event.clientX - chartPan.startX;
  if (Math.abs(distance) > 8) chartPan.moved = true;
  const offset = Math.min(chartPan.maxOffset, Math.max(0, chartPan.startOffset + Math.round(distance / chartPan.pixelsPerPoint)));
  if (offset !== (statisticsOffsets.get(chartPan.exerciseId) ?? 0)) {
    statisticsOffsets.set(chartPan.exerciseId, offset);
    updateStatisticsCard(chartPan.exerciseId);
    vibrate(5);
  }
});
const endChartPan = () => {
  if (chartPan?.moved) suppressClicksUntil = performance.now() + DRAG_CLICK_WINDOW_MS;
  chartPan = null;
};
appElement.addEventListener('pointerup', endChartPan);
appElement.addEventListener('pointercancel', endChartPan);

function showChartTooltip(target) {
  const chart = target.closest('.chart');
  const point = JSON.parse(chart.dataset.tooltips)[Number(target.dataset.index)];
  const tooltip = chart.querySelector('.chart-tooltip');
  const crosshair = chart.querySelector('.chart-crosshair');
  const alreadyOpen = !tooltip.hidden && tooltip.dataset.index === target.dataset.index;
  for (const open of appElement.querySelectorAll('.chart-tooltip')) open.hidden = true;
  for (const line of appElement.querySelectorAll('.chart-crosshair')) line.setAttribute('hidden', '');
  if (alreadyOpen) return;
  tooltip.dataset.index = target.dataset.index;
  tooltip.innerHTML = `<strong>${point.date}</strong><span>${formatSetsShort(point.sets)}</span><span>${point.load.toLocaleString('nb-NO')} kg totalt</span>`;
  tooltip.style.left = `${point.x * 100}%`;
  tooltip.style.top = `${point.y * 100}%`;
  tooltip.classList.toggle('flip', point.x > 0.6);
  tooltip.hidden = false;
  crosshair.setAttribute('x1', target.getAttribute('cx'));
  crosshair.setAttribute('x2', target.getAttribute('cx'));
  crosshair.removeAttribute('hidden');
}

// ---------- Menu ----------

const MENU_ICONS = {
  machines: '<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>',
  statistics: '<path d="M4 19h16M5 15l4-5 4 3 6-7"/>',
  export: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  testMode: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9"/>',
};

function renderMenu() {
  const items = [
    { action: 'machines', icon: MENU_ICONS.machines, title: 'Apparater', description: 'Muskler og progresjon per apparat' },
    { action: 'statistics', icon: MENU_ICONS.statistics, title: 'Statistikk', description: 'Progresjon for alle apparater' },
    { action: 'export', icon: MENU_ICONS.export, title: 'Eksporter til logg', description: 'Kopier økter til log.md' },
    ...(isTestMode() ? [] : [{ action: 'test-mode', icon: MENU_ICONS.testMode, title: 'Testmodus', description: 'Prøv en økt uten å lagre' }]),
  ];
  return `
    ${topbar('Meny')}
    <nav class="menu-list">${items.map((item) => `
      <button class="menu-item" data-action="${item.action}">
        <span class="menu-icon"><svg viewBox="0 0 24 24">${item.icon}</svg></span>
        <span class="menu-text"><strong>${item.title}</strong><span>${item.description}</span></span>
        <svg class="menu-chevron" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>
      </button>`).join('')}
    </nav>`;
}

function renderMachines() {
  const cards = sortedExercises().map(({ exercise }) => machineCard(exercise, { action: 'machine' }));
  return `
    ${topbar('Apparater', 'Trykk for muskler og progresjon')}
    <section class="machine-grid machines">${cards.join('')}</section>`;
}

function renderMachine() {
  const exercise = findExercise(selectedMachineId);
  const legendRow = (className, label, muscles) => muscles.length ? `
    <div class="muscle-legend-row"><span class="legend-dot ${className}"></span><span class="muted">${label}</span><span>${muscleList(muscles)}</span></div>` : '';
  const chart = latestEntry(exercise.id)
    ? `
      <div class="statistics-controls">${windowSizeControl()}</div>
      <article class="progress-card" data-statistics-card="${exercise.id}" style="animation-delay:0.15s">
        ${statisticsCardContent(exercise.id, { animate: true, delaySeconds: 0.3 })}
      </article>`
    : '<p class="muted empty-history">Ingen økter registrert på dette apparatet ennå.</p>';
  return `
    ${topbar(exercise.name, muscleList(exercise.primary))}
    <section class="machine-detail">
      <div class="body-stage machine-body"></div>
      <div class="muscle-legend">
        ${legendRow('primary', 'Primær', exercise.primary)}
        ${legendRow('secondary', 'Sekundær', exercise.secondary)}
      </div>
      ${chart}
    </section>`;
}

function exportText(date) {
  const entries = appEntries().filter((entry) => entry.date.startsWith(date)).sort((a, b) => a.date.localeCompare(b.date));
  const [, month, day] = date.split('-').map(Number);
  const lines = entries.map((entry, index) => `${index + 1}. ${findExercise(entry.exerciseId)?.name ?? entry.exerciseId} ${formatSets(entry.sets)}`);
  return `${day} ${MONTHS[month - 1]}\n${lines.join('\n')}`;
}

function renderExport() {
  const dates = [...new Set(appEntries().map((entry) => entry.date.slice(0, 10)))].sort().reverse().slice(0, 8);
  return `
    ${topbar('Eksporter til logg', 'Kopier og lim inn i log.md')}
    <section class="export-list">${dates.length ? '' : '<p class="muted">Ingen økter registrert i appen ennå.</p>'}${dates.map((date) => `
      <article class="export-card">
        <pre>${escapeHtml(exportText(date))}</pre>
        <button class="button secondary" data-action="copy" data-date="${date}">Kopier</button>
      </article>`).join('')}
    </section>`;
}

function renderTestBanner() {
  let banner = document.getElementById('test-banner');
  if (!isTestMode()) return banner?.remove();
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'test-banner';
    document.body.prepend(banner);
    banner.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="exit-test"]')) location.reload();
    });
  }
  const weekday = currentDate().toLocaleDateString('nb-NO', { weekday: 'short' });
  banner.innerHTML = `<span>TEST · ${weekday} ${formatDay(todayString())} · lagres ikke</span><button data-action="exit-test">Avslutt</button>`;
  document.documentElement.style.setProperty('--banner-height', `${banner.offsetHeight}px`);
}

function render() {
  renderTestBanner();
  const renderers = {
    home: renderHome,
    list: renderList,
    exercise: renderExercise,
    export: renderExport,
    summary: renderSummary,
    statistics: renderStatistics,
    menu: renderMenu,
    machines: renderMachines,
    machine: renderMachine,
  };
  if (screen === 'exercise' && !session.exercise) screen = 'list';
  appElement.className = `screen-${screen}`;
  appElement.innerHTML = renderers[screen]();

  const stage = appElement.querySelector('.body-stage, [data-body-stage]');
  if (stage) {
    if (screen === 'home') body.heatmap(weeklyMuscleHeat());
    else {
      const definition = findExercise(screen === 'machine' ? selectedMachineId : session.exercise.exerciseId);
      body.highlight(definition.primary, definition.secondary);
    }
    body.mount(stage, appElement.querySelector('[data-body-frame]') ?? stage);
  } else {
    body.stop();
  }
  tick();
}

function updateValues() {
  const exercise = session.exercise;
  const values = {
    w: exercise.draft?.w,
    r: exercise.draft?.r,
    'edit-w': exercise.sets[editingSetIndex]?.w,
    'edit-r': exercise.sets[editingSetIndex]?.r,
  };
  for (const element of appElement.querySelectorAll('[data-value]')) element.textContent = values[element.dataset.value];
  appElement.querySelectorAll('.set-chip').forEach((chip, index) => {
    chip.querySelector('.set-chip-value').textContent = `${exercise.sets[index].w} kg × ${exercise.sets[index].r}`;
  });
}

function step(field, amount) {
  const exercise = session.exercise;
  const minimum = { w: 0, r: 1 };
  if (field === 'w' || field === 'r') {
    exercise.draft[field] = Math.max(minimum[field], exercise.draft[field] + amount);
  } else {
    const key = field.slice(-1);
    const set = exercise.sets[editingSetIndex];
    set[key] = Math.max(minimum[key], set[key] + amount);
    if (exercise.phase === 'rest' && editingSetIndex === exercise.sets.length - 1) {
      exercise.draft = draftForSet(exercise, exercise.sets.length);
    }
    if (exercise.entryId) {
      if (exercise.rating) exercise.recommendation = recommendNext(exercise.sets, exercise.rating);
      storeExerciseEntry();
    }
  }
  vibrate(8);
  persist();
  updateValues();
}

// ---------- Events ----------

const actions = {
  back: () => goBack(),
  start: () => navigate('list'),
  export: () => navigate('export'),
  choose: (target) => startExercise(target.dataset.id),
  step: (target) => step(target.dataset.field, Number(target.dataset.step)),
  'complete-set': () => completeSet(),
  'skip-rest': () => finishRestEarly(),
  'edit-set': (target) => {
    const index = Number(target.dataset.index);
    editingSetIndex = editingSetIndex === index ? null : index;
    render();
  },
  'close-edit': () => {
    editingSetIndex = null;
    render();
  },
  rate: (target) => rate(Number(target.dataset.value)),
  'next-exercise': () => {
    leaveExercise();
    navigate('list');
  },
  'finish-day': () => {
    if (!leaveExercise()) return;
    navigate(todaysEntries().length ? 'summary' : 'home');
  },
  home: () => navigate('home'),
  statistics: () => navigate('statistics'),
  'home-statistics': () => navigate('statistics', 'home'),
  menu: () => navigate('menu'),
  machines: () => navigate('machines'),
  machine: (target) => {
    selectedMachineId = target.dataset.id;
    navigate('machine');
  },
  'window-size': (target) => {
    statisticsWindowSize = Number(target.dataset.size);
    render();
  },
  'chart-point': (target) => showChartTooltip(target),
  copy: async (target) => {
    await navigator.clipboard.writeText(exportText(target.dataset.date));
    target.textContent = 'Kopiert ✓';
  },
  'add-exercise': () => openNewExerciseDialog(),
  'test-mode': () => openTestModeDialog(),
  // Test mode: behave as if the rest period has run out.
  'skip-time': () => {
    if (session.restEndsAt) session.restEndsAt = Date.now() - 1;
    tick();
  },
};

appElement.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (target) actions[target.dataset.action]?.(target);
});

// Holding a stepper button repeats the step.
let repeatTimer = null;
appElement.addEventListener('pointerdown', (event) => {
  const target = event.target.closest('[data-action="step"]');
  if (!target) return;
  repeatTimer = setTimeout(function repeat() {
    step(target.dataset.field, Number(target.dataset.step));
    target.dataset.repeated = 'true';
    repeatTimer = setTimeout(repeat, 120);
  }, 450);
});
const stopRepeat = () => clearTimeout(repeatTimer);
appElement.addEventListener('pointerup', stopRepeat);
appElement.addEventListener('pointercancel', stopRepeat);
appElement.addEventListener('pointerleave', stopRepeat);
appElement.addEventListener(
  'click',
  (event) => {
    const target = event.target.closest('[data-repeated]');
    if (target) {
      delete target.dataset.repeated;
      event.stopImmediatePropagation();
    }
    // A drag over a chart is not a tap on a point.
    if (performance.now() < suppressClicksUntil) event.stopImmediatePropagation();
  },
  true,
);

function openNewExerciseDialog() {
  const dialog = document.getElementById('new-exercise-dialog');
  const form = dialog.querySelector('form');
  form.reset();
  dialog.querySelector('.muscle-chips').innerHTML = Object.entries(MUSCLE_NAMES)
    .map(([id, name]) => `<label class="chip"><input type="checkbox" name="muscle" value="${id}"/><span>${name}</span></label>`)
    .join('');
  dialog.onclose = () => {
    if (dialog.returnValue !== 'save') return;
    const name = form.elements.name.value.trim();
    const muscles = [...form.querySelectorAll('input[name="muscle"]:checked')].map((input) => input.value);
    if (name) startExercise(addCustomExercise(name, muscles).id);
  };
  dialog.showModal();
}

function openTestModeDialog() {
  const dialog = document.getElementById('test-mode-dialog');
  const input = dialog.querySelector('input[name="date"]');
  const tomorrow = new Date(currentDate().getTime() + 86_400_000);
  input.value = input.min = localDateTimeString(tomorrow).slice(0, 10);
  dialog.onclose = () => {
    if (dialog.returnValue !== 'start' || !input.value) return;
    startTestMode(input.value);
    session.exercise = null;
    session.restEndsAt = null;
    navigate('home');
  };
  dialog.showModal();
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js');
}

render();
