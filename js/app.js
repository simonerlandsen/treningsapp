import { createBodyView } from './body3d.js';
import { MUSCLE_NAMES } from './exercises.js';
import { machineIllustration } from './illustrations.js';
import { rollNumber } from './motion.js';
import { PLOT_WIDTH_FRACTION, progressChart } from './progress-chart.js';
import { recommendNext, totalLoad, totalReps, WEIGHT_STEP } from './progression.js';
import {
  SETS_PER_EXERCISE,
  USERS,
  addCustomExercise,
  allEntries,
  allExercises,
  currentDate,
  currentUser,
  deleteCustomExercise,
  deleteEntry,
  entriesFor,
  exercisesIncludingHidden,
  findEntry,
  findExercise,
  hasActiveExercise,
  isTestMode,
  latestEntry,
  loadActive,
  localDateTimeString,
  plannedSets,
  readUserData,
  saveActive,
  saveEntry,
  saveStartUser,
  selectUser,
  sessionUser,
  settings,
  startTestMode,
  startUser,
  todayString,
  exerciseSettings,
  updateExerciseSettings,
  updateSettings,
} from './store.js';
import { THEMES, applyTheme, currentTheme, saveTheme } from './theme.js';
import { activeTheme } from './themes/index.js';

const MONTHS = ['jan', 'feb', 'mars', 'april', 'mai', 'juni', 'juli', 'aug', 'sept', 'okt', 'nov', 'des'];
const RATINGS = [
  { value: 1, label: 'For tungt' },
  { value: 2, label: 'Tungt' },
  { value: 3, label: 'Passe' },
  { value: 4, label: 'Lett' },
  { value: 5, label: 'For lett' },
];

// A user's theme is in their settings. Their first theme is the one the device shows now.
function userTheme() {
  if (!(settings().theme in THEMES)) updateSettings({ theme: currentTheme() });
  return settings().theme;
}

// Persisted per user so a reload or a killed app does not lose sets or the rest timer.
let session = { exercise: null, restEndsAt: null };
// The user chooser opens first, unless a user was chosen before a reload or the app skips the chooser.
let screen = 'user';
const firstUser = sessionUser() ?? startUser();
if (firstUser) {
  selectUser(firstUser);
  session = loadActive() ?? session;
  screen = session.exercise ? 'exercise' : 'home';
}

// The user chooser shows the theme the device showed last.
const theme = currentUser() ? userTheme() : currentTheme();
applyTheme(theme);
const appElement = document.getElementById('app');
const body = createBodyView(THEMES[theme].body);
activeTheme.mount();
let editingSetIndex = null;
// The machine shown on the machine screen, chosen from the menu's machine list.
let selectedMachineId = null;

const persist = () => saveActive(session);
// The view on screen; a view that a transition animates away is no longer current.
const currentView = () => appElement.querySelector(':scope > .view:not(.leaving)');

// ---------- Formatting ----------

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// A set with no weight is a bodyweight set, shown in reps only.
const hasNoWeight = (sets) => sets.every((set) => set.w === 0);

function formatSets(sets) {
  if (hasNoWeight(sets)) {
    if (sets.every((set) => set.r === sets[0].r)) return `${sets[0].r}x${sets.length}`;
    return sets.map((set) => set.r).join(' + ');
  }
  if (sets.every((set) => set.w === sets[0].w)) {
    const weight = sets[0].w;
    if (sets.every((set) => set.r === sets[0].r)) return `${weight}kgx${sets[0].r}x${sets.length}`;
    return `${weight}kg ${sets.map((set) => set.r).join(' + ')}`;
  }
  return sets.map((set) => `${set.w}kgx${set.r}`).join(' + ');
}

const formatSet = (set) => (set.w === 0 ? `${set.r} reps` : `${set.w} kg × ${set.r}`);

// The reps of each set, separated by commas, so a list of sets does not read as a product.
function formatSetsShort(sets) {
  const reps = sets.map((set) => set.r).join(', ');
  if (hasNoWeight(sets)) return `${reps} reps`;
  if (sets.every((set) => set.w === sets[0].w)) return `${reps} reps på ${sets[0].w} kg`;
  return sets.map((set) => `${set.w} kg × ${set.r}`).join(', ');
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

// The month in a <small>, so a date takes no more room than "I dag".
function formatRecentDayHtml(dateString) {
  const text = formatRecentDay(dateString);
  const [, day, month] = text.match(/^(\d+\.) (.+)$/) ?? [];
  return day ? `${day}<small> ${month}</small>` : text;
}

function daysAgo(dateString) {
  const days = Math.round((new Date(todayString()) - new Date(dateString.slice(0, 10))) / 86_400_000);
  if (days === 0) return 'i dag';
  if (days === 1) return 'i går';
  return `for ${days} dager siden`;
}

function formatRecommendation(sets, setsToday) {
  const uniform = sets.every((set) => set.w === sets[0].w && set.r === sets[0].r);
  if (!uniform) return `<span class="uneven-sets">${formatSetsShort(sets)}</span>`;
  const counted = (value, from) => `<span data-count="${value}" data-count-from="${from}">${value}</span>`;
  if (hasNoWeight(sets)) return `${counted(sets[0].r, setsToday[0].r)}<small>reps</small> <span class="times">×</span> <span>${sets.length}</span>`;
  return `${counted(sets[0].w, setsToday[0].w)}<small>kg</small> <span class="times">×</span> ${counted(sets[0].r, setsToday[0].r)} <span class="times">×</span> <span>${sets.length}</span>`;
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

const isBodyweight = (exerciseId) => Boolean(findExercise(exerciseId)?.bodyweight);
const weightStepFor = (exerciseId) => findExercise(exerciseId)?.weightStep ?? WEIGHT_STEP;
const recommendationOptions = (exerciseId) => {
  const { minReps, maxReps } = exerciseSettings(exerciseId);
  return { bodyweight: isBodyweight(exerciseId), weightStep: weightStepFor(exerciseId), minReps, maxReps };
};
// The number of sets in an exercise, or null when the user ends it. Exercises started before the setting have 3.
const setCountOf = (exercise) => (exercise.setCount === undefined ? SETS_PER_EXERCISE : exercise.setCount);

/** The body weight an entry counts with: the one saved with it, else the current one. Null with no body weight set. */
const bodyWeightFor = (entry) => (settings().bodyWeight ? (entry.bodyWeight ?? settings().bodyWeight) : null);

/** Kilos lifted. A bodyweight exercise counts only when a body weight is set. */
function entryKilos(entry) {
  const exercise = findExercise(entry.exerciseId);
  if (!exercise?.bodyweight) return totalLoad(entry.sets);
  const bodyWeight = bodyWeightFor(entry);
  return bodyWeight ? totalReps(entry.sets) * bodyWeight * (exercise.bodyweightShare ?? 1) : 0;
}

/** What progress is shown in: kilos, or reps for a bodyweight exercise when no body weight is set. */
const progressUnit = (exerciseId) => (isBodyweight(exerciseId) && !settings().bodyWeight ? 'reps' : 'kg');
const entryProgress = (entry) => (progressUnit(entry.exerciseId) === 'reps' ? totalReps(entry.sets) : entryKilos(entry));
const chartOptions = (exerciseId) => ({ measure: entryProgress, unit: progressUnit(exerciseId) });

const restDurationMs = () => settings().restSeconds * 1000;
// A rest keeps the length it started with, even if the setting changes during it.
const restTotalMs = () => session.restTotalMs ?? restDurationMs();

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
  if (!settings().sound) return;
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

// Before the first real tap the browser blocks vibration and logs an error, for example after a reload during rest.
const vibrate = (pattern) => {
  if (!settings().vibration) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate?.(pattern);
};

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

// With a free set count, sets past the plan repeat its last set.
const plannedSet = (exercise, setIndex) => exercise.plan[Math.min(setIndex, exercise.plan.length - 1)];

function draftForSet(exercise, setIndex) {
  const planned = plannedSet(exercise, setIndex);
  if (setIndex === 0) return { ...planned };
  // Keep a weight change from the previous set.
  const previousDone = exercise.sets[setIndex - 1];
  const previousPlanned = plannedSet(exercise, setIndex - 1);
  return { w: Math.max(0, planned.w + previousDone.w - previousPlanned.w), r: planned.r };
}

function startExercise(exerciseId) {
  const setCount = settings().freeSetCount ? null : settings().setCount;
  const plan = plannedSets(exerciseId, setCount);
  session.exercise = { exerciseId, plan, setCount, sets: [], phase: 'set', entryId: null, rating: null, recommendation: null };
  session.exercise.draft = draftForSet(session.exercise, 0);
  editingSetIndex = null;
  persist();
  navigate('exercise');
}

function completeSet() {
  const exercise = session.exercise;
  exercise.sets.push({ ...exercise.draft });
  session.restTotalMs = restDurationMs();
  session.restEndsAt = Date.now() + session.restTotalMs;
  vibrate(40);
  if (setCountOf(exercise) === null || exercise.sets.length < setCountOf(exercise)) {
    exercise.phase = 'rest';
    exercise.draft = draftForSet(exercise, exercise.sets.length);
  } else {
    exercise.phase = 'rate';
    storeExerciseEntry();
  }
  editingSetIndex = null;
  persist();
  show('phase');
}

function storeExerciseEntry() {
  const exercise = session.exercise;
  exercise.entryId ??= `entry-${Date.now()}`;
  const existing = findEntry(exercise.entryId);
  // Saved with the entry, so a later change of body weight leaves old kilos as they were.
  const bodyWeight = existing?.bodyWeight ?? (isBodyweight(exercise.exerciseId) ? settings().bodyWeight : null);
  saveEntry({
    id: exercise.entryId,
    exerciseId: exercise.exerciseId,
    date: existing?.date ?? localDateTimeString(),
    sets: exercise.sets.map((set) => ({ ...set })),
    ...(exercise.rating ? { rating: exercise.rating, recommendation: exercise.recommendation } : {}),
    ...(bodyWeight ? { bodyWeight } : {}),
  });
}

function rate(value, faceButton) {
  faceButton.classList.add('locked');
  faceButton.closest('.faces').classList.add('has-choice');
  const exercise = session.exercise;
  exercise.rating = value;
  exercise.recommendation = recommendNext(exercise.sets, value, recommendationOptions(exercise.exerciseId));
  exercise.phase = 'result';
  storeExerciseEntry();
  vibrate(value >= 4 ? [30, 60, 30] : 30);
  persist();
  show('rate');
}

/** Asks what to do with the sets of an exercise left before the end: 'save', 'discard' or 'cancel'. */
function askLeaveExercise(setCount) {
  const dialog = document.getElementById('leave-exercise-dialog');
  const single = setCount === 1;
  dialog.querySelector('[data-leave-text]').textContent =
    `Du har tatt ${single ? 'ett sett' : `${setCount} sett`}. Vil du lagre ${single ? 'det' : 'dem'} eller forkaste ${single ? 'det' : 'dem'}?`;
  dialog.querySelector('button[value="save"]').textContent = single ? 'Lagre settet' : 'Lagre settene';
  dialog.querySelector('button[value="discard"]').textContent = single ? 'Forkast settet' : 'Forkast settene';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(['save', 'discard'].includes(dialog.returnValue) ? dialog.returnValue : 'cancel');
  });
}

async function leaveExercise() {
  const exercise = session.exercise;
  if (exercise && exercise.sets.length && !exercise.entryId) {
    const choice = await askLeaveExercise(exercise.sets.length);
    if (choice === 'cancel') return false;
    if (choice === 'save') storeExerciseEntry();
    else session.restEndsAt = null;
  }
  session.exercise = null;
  editingSetIndex = null;
  persist();
  return true;
}

/**
 * Removes a set. With a fixed set count, a rated exercise that lacks a set goes back to take it.
 * With no sets left, the exercise starts over and its stored entry is removed.
 */
function deleteSet(setIndex) {
  const exercise = session.exercise;
  exercise.sets.splice(setIndex, 1);
  editingSetIndex = null;
  if (!exercise.sets.length) {
    if (exercise.entryId) deleteEntry(exercise.entryId);
    Object.assign(exercise, { phase: 'set', entryId: null, rating: null, recommendation: null });
    session.restEndsAt = null;
  } else if (['rate', 'result'].includes(exercise.phase) && setCountOf(exercise) !== null && exercise.sets.length < setCountOf(exercise)) {
    Object.assign(exercise, { phase: 'set', rating: null, recommendation: null });
  } else if (exercise.rating) {
    exercise.recommendation = recommendNext(exercise.sets, exercise.rating, recommendationOptions(exercise.exerciseId));
  }
  if (exercise.phase === 'set' || exercise.phase === 'rest') exercise.draft = draftForSet(exercise, exercise.sets.length);
  if (exercise.entryId) storeExerciseEntry();
  vibrate(20);
  persist();
  show('phase');
}

function finishRestEarly() {
  if (session.exercise?.phase === 'rest') {
    session.exercise.phase = 'set';
    session.restEndsAt = null;
    persist();
    show('phase');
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
    element.style.strokeDashoffset = String(1 - (remaining > 0 ? remaining / restTotalMs() : 0));
  }
  for (const element of document.querySelectorAll('[data-rest-dial]')) {
    element.classList.toggle('ending', remaining !== null && remaining > 0 && remaining < 10_000);
    element.classList.toggle('ready', remaining !== null && remaining <= 0);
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
      show('phase');
    }
  }
  if (session.restEndsAt && remaining < -5_000) {
    session.restEndsAt = null;
    persist();
  }
}
setInterval(tick, 250);

// ---------- Navigation ----------

const PARENT_SCREENS = {
  list: 'home',
  summary: 'home',
  menu: 'home',
  machines: 'menu',
  machine: 'machines',
  statistics: 'menu',
  export: 'menu',
  settings: 'menu',
  theme: 'settings',
};
const parentByScreen = { ...PARENT_SCREENS };

// kind tells the theme how to animate; see js/themes/index.js.
function show(kind) {
  activeTheme.transition({
    kind,
    container: appElement,
    update: () => {
      render({ entering: true, kind });
      window.scrollTo(0, 0);
    },
  });
}

function navigate(nextScreen, { parent = PARENT_SCREENS[nextScreen], kind = 'forward' } = {}) {
  if (parent) parentByScreen[nextScreen] = parent;
  screen = nextScreen;
  keepScreenOn(screen === 'exercise' || screen === 'list');
  show(kind);
}

function goBack() {
  if (screen === 'exercise') {
    leaveExercise().then((left) => left && navigate('list', { kind: 'back' }));
  } else if (parentByScreen[screen]) {
    navigate(parentByScreen[screen], { kind: 'back' });
  }
}

history.replaceState({ root: true }, '');
history.pushState({ app: true }, '');
window.addEventListener('popstate', () => {
  if (screen === 'home' || (screen === 'user' && !parentByScreen.user)) {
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

const SKIP_ICON = '<svg class="skip-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 3l6 5-6 5zM8 3l6 5-6 5z"/></svg>';

const restPill = () => isTestMode()
  ? `<button class="rest-pill" data-timer-pill data-action="skip-time" aria-label="Hopp over tiden" hidden><span class="dot"></span><span data-timer-text></span>${SKIP_ICON}</button>`
  : `<div class="rest-pill" data-timer-pill hidden><span class="dot"></span><span data-timer-text></span></div>`;

const topbar = (title, subtitle = '', showRestPill = true, trailing = '') => `
  <header class="topbar">
    <button class="icon-button" data-action="back" aria-label="Tilbake">
      <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>
    </button>
    <div class="topbar-title"><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>
    ${showRestPill ? restPill() : ''}
    ${trailing}
  </header>`;

const HEART_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.3 3.9 4 7.3 4c2 0 3.6 1.1 4.7 2.8C13.1 5.1 14.7 4 16.7 4c3.4 0 5.7 3.3 4.5 6.7C19.5 15.4 12 20 12 20z"/></svg>';

function renderHome() {
  const dates = sessionDates();
  const thisMonday = mondayOf(todayString());
  const sessionsThisWeek = dates.filter((date) => date >= thisMonday).length;
  const since30 = localDateTimeString(new Date(currentDate().getTime() - 30 * 86_400_000)).slice(0, 10);
  const sessionsLast30 = dates.filter((date) => date >= since30).length;
  const lastDate = dates.at(-1);
  const weeklyGoal = settings().weeklyGoal;
  const weekDots = Array.from({ length: Math.max(weeklyGoal, sessionsThisWeek) }, (_, i) =>
    `<span class="week-dot ${i < sessionsThisWeek ? 'filled' : ''}"></span>`).join('');

  return `
    <section class="home">
      <div class="home-top">
        <div class="home-bar">
          <button class="icon-button" data-action="menu" aria-label="Meny">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>
          <button class="home-user" data-action="switch-user" data-parent="home" aria-label="Bytt bruker, ${escapeHtml(USERS[currentUser()].label)} er valgt">${escapeHtml(USERS[currentUser()].label)}</button>
        </div>
        <div class="stats" data-action="home-statistics" role="button" aria-label="Vis statistikk">
          <div class="stat" style="--i:0">
            <div class="week-dots">${weekDots}</div>
            <span>${sessionsThisWeek} av ${weeklyGoal} denne uka</span>
          </div>
          <div class="stat" style="--i:1"><strong data-count="${sessionsLast30}">${sessionsLast30}</strong><span>økter på 30 dager</span></div>
          <div class="stat" style="--i:2"><strong>${lastDate ? formatRecentDayHtml(lastDate) : '–'}</strong><span>siste økt</span></div>
        </div>
      </div>
      <div class="start-zone">${activeTheme.startButton({ sessionsThisWeek, weeklyGoal })}</div>
      <div class="home-figure">
        <div class="figure-canvas" data-body-stage></div>
        <div class="body-frame" data-body-frame></div>
        ${activeTheme.figureOverlay()}
        <div class="hero-caption">
          <p>Muskler trent siste 7 dager</p>
          <div class="heat-legend"><i></i><span>lite → mye</span></div>
        </div>
      </div>
    </section>`;
}

function machineCard(exercise, index, { action, doneToday = false, showTarget = false }) {
  const latest = latestEntry(exercise.id);
  const next = latest?.recommendation;
  const { favorite, hidden } = exerciseSettings(exercise.id);
  const classNames = [doneToday && 'done', favorite && 'favorite', hidden && 'hidden-exercise'].filter(Boolean).join(' ');
  return `
    <button class="machine-card ${classNames}" data-action="${action}" data-id="${exercise.id}" style="--i:${Math.min(index, 11)}">
      <div class="machine-art">${machineIllustration(exercise.id)}</div>
      ${favorite ? `<span class="favorite-mark" title="Favoritt">${HEART_ICON}</span>` : ''}
      <div class="machine-info">
        <h3>${escapeHtml(exercise.name)}</h3>
        ${hidden ? '<span class="tag hidden-tag">Skjult i økta</span>' : ''}
        <p class="machine-last">${latest ? formatSetsShort(latest.sets) : 'Ny'}</p>
        <p class="muted">${latest ? daysAgo(latest.date) : muscleList(exercise.primary)}</p>
        ${showTarget && next && next.kind !== 'same' && !doneToday ? `<span class="tag">Mål: ${formatSet(next.sets[0])}</span>` : ''}
        ${doneToday ? '<span class="tag done-tag">✓ Ferdig i dag</span>' : ''}
      </div>
    </button>`;
}

function renderList() {
  const exercises = sortedExercises().filter(({ exercise }) => !exerciseSettings(exercise.id).hidden);
  const cards = exercises.map(({ exercise, doneToday }, index) => machineCard(exercise, index, { action: 'choose', doneToday, showTarget: true }));
  const doneCount = exercises.filter(({ doneToday }) => doneToday).length;
  return `
    ${topbar('Velg øvelse', doneCount ? `${doneCount} ferdig i dag` : `${exercises.length} øvelser`)}
    <section class="machine-grid">
      ${cards.join('')}
      <button class="machine-card add-card" data-action="add-exercise" style="--i:${Math.min(cards.length, 11)}">
        <span class="add-plus">+</span><span>Ny øvelse</span>
      </button>
    </section>
    <div class="bottom-bar"><button class="button secondary wide" data-action="finish-day">Ferdig for i dag</button></div>`;
}

const stepper = (field, label, value, unit, step, action = 'step') => `
  <div class="stepper" data-stepper="${field}">
    <span class="stepper-label">${label}</span>
    <div class="stepper-row">
      <button class="step-button" data-action="${action}" data-field="${field}" data-step="${-step}" aria-label="${label} ned">
        <svg viewBox="0 0 18 18"><path d="M3 9h12"/></svg>
      </button>
      <div class="step-value"><span data-value="${field}">${value}</span><small>${unit}</small></div>
      <button class="step-button" data-action="${action}" data-field="${field}" data-step="${step}" aria-label="${label} opp">
        <svg viewBox="0 0 18 18"><path d="M3 9h12M9 3v12"/></svg>
      </button>
    </div>
  </div>`;

function doneSetChips(exercise) {
  return `<div class="done-sets">${exercise.sets.map((set, index) => `
    <button class="set-chip ${editingSetIndex === index ? 'editing' : ''}" data-action="edit-set" data-index="${index}" style="--i:${index}">
      <span class="set-chip-label">Sett ${index + 1}</span>
      <span class="set-chip-value">${formatSet(set)}</span>
      <svg viewBox="0 0 24 24" class="pencil"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>
    </button>`).join('')}
  </div>
  ${editingSetIndex !== null ? `
    <div class="edit-panel" data-edit-index="${editingSetIndex}">
      <span class="edit-title">Endre sett ${editingSetIndex + 1}</span>
      <div class="steppers ${isBodyweight(exercise.exerciseId) ? 'single' : ''}">
        ${isBodyweight(exercise.exerciseId) ? '' : stepper('edit-w', 'Vekt', exercise.sets[editingSetIndex].w, 'kg', weightStepFor(exercise.exerciseId))}
        ${stepper('edit-r', 'Reps', exercise.sets[editingSetIndex].r, 'reps', 1)}
      </div>
      <div class="edit-actions">
        <button class="button secondary danger" data-action="delete-set">Slett sett</button>
        <button class="button secondary" data-action="close-edit">Lukk</button>
      </div>
    </div>` : ''}`;
}

function setDots(exercise) {
  // With a free set count, the dots are the sets taken and the one after.
  const dotCount = setCountOf(exercise) ?? exercise.sets.length + 1;
  return `<div class="set-dots">${Array.from({ length: dotCount }, (_, i) => {
    const state = i < exercise.sets.length ? 'done' : i === exercise.sets.length && exercise.phase === 'set' ? 'current' : '';
    return `<span class="set-dot ${state}"></span>`;
  }).join('')}</div>`;
}

function muscleLegend(definition) {
  const row = (className, label, muscles) => muscles.length ? `
    <div class="muscle-legend-row ${className}"><span class="legend-dot"></span><span class="legend-label">${label}</span><span>${muscleList(muscles)}</span></div>` : '';
  return `<div class="muscle-legend">${row('primary', 'Primær', definition.primary)}${row('secondary', 'Sekundær', definition.secondary)}</div>`;
}

// The container the 3D figure is mounted in.
const figureStage = (className, definition = null) => `
  <div class="body-stage ${className}" data-body-stage>
    <div class="body-frame" data-body-frame></div>
    ${definition ? muscleLegend(definition) : ''}
    ${activeTheme.figureOverlay()}
  </div>`;

function changeChip(change, suffix = '') {
  const direction = change > 0.0005 ? 'up' : change < -0.0005 ? 'down' : 'flat';
  return `<span class="change-chip ${direction}"><span class="arrow">${{ up: '▲', down: '▼', flat: '■' }[direction]}</span>${formatPercent(change)}${suffix}</span>`;
}

function renderExercise() {
  const exercise = session.exercise;
  const definition = findExercise(exercise.exerciseId);
  const previous = latestEntry(exercise.exerciseId);
  const header = topbar(definition.name, muscleList([...definition.primary, ...definition.secondary]), false);

  if (exercise.phase === 'rest') {
    return `${header}
      <section class="rest">
        <div class="rest-dial-zone">${activeTheme.restDial({ label: `Pause før sett ${exercise.sets.length + 1}` })}</div>
        <div class="rest-side">
          ${setDots(exercise)}
          ${doneSetChips(exercise)}
          <div class="actions">
            ${isTestMode() ? `<button class="button test wide" data-action="skip-time">${SKIP_ICON}Hopp over tiden</button>` : ''}
            <button class="button primary wide" data-action="skip-rest">Start sett ${exercise.sets.length + 1} nå</button>
            ${setCountOf(exercise) === null ? '<button class="button secondary wide" data-action="finish-exercise">Avslutt øvelsen</button>' : ''}
          </div>
        </div>
      </section>`;
  }

  if (exercise.phase === 'rate') {
    return `${header}
      <section class="exercise rate-phase">
        ${figureStage('small', definition)}
        <div class="exercise-controls">
          <h2 class="center-title">Hvor tungt var det?</h2>
          <div class="faces" role="group" aria-label="Vurdering">${RATINGS.map((rating, index) => `
            <button class="face" data-action="rate" data-value="${rating.value}" style="--face-color:${activeTheme.ratingColor(rating.value)}; --i:${index}">
              <span class="face-icon">${activeTheme.faceIcon(rating.value)}</span>
              <span class="face-label">${rating.label}</span>
            </button>`).join('')}
          </div>
          <div class="rest-inline">${restPill()}</div>
          ${doneSetChips(exercise)}
        </div>
      </section>`;
  }

  if (exercise.phase === 'result') {
    const recommendation = exercise.recommendation;
    const bodyweight = Boolean(definition.bodyweight);
    const countsReps = progressUnit(exercise.exerciseId) === 'reps';
    const measure = (sets) => entryProgress({ exerciseId: exercise.exerciseId, sets, bodyWeight: findEntry(exercise.entryId)?.bodyWeight });
    const loadToday = measure(exercise.sets);
    const loadNext = measure(recommendation.sets);
    const previousEntry = entriesFor(exercise.exerciseId)
      .filter((entry) => entry.id !== exercise.entryId)
      .reduce((latest, entry) => (!latest || entry.date > latest.date ? entry : latest), null);
    const loadBefore = previousEntry ? entryProgress(previousEntry) : null;
    const maxLoad = Math.max(loadToday, loadNext, loadBefore ?? 0);
    const rows = [
      ...(loadBefore !== null ? [['Forrige', loadBefore, 'before']] : []),
      ['I dag', loadToday, 'today'],
      ['Neste', loadNext, 'next'],
    ];
    const bar = ([label, value, className], index) => `
      <div class="load-row"><span>${label}</span>
        <div class="load-track"><div class="load-fill ${className}" style="--fill:${(value / maxLoad).toFixed(4)}; --i:${index}"></div></div>
        <strong><span data-count="${Math.round(value)}">${Math.round(value).toLocaleString('nb-NO')}</span> ${countsReps ? 'reps' : 'kg'}</strong></div>`;
    const explanation = bodyweight ? {
      reps: `${recommendation.targetChange > 0 ? '1 rep mer' : '1 rep mindre'} per sett.`,
      same: 'Hold samme antall reps til det kjennes bra.',
    }[recommendation.kind] : {
      weight: `${recommendation.targetChange > 0 ? '+' : '−'}${weightStepFor(exercise.exerciseId)} kg ga nærmest målet på ${formatPercent(recommendation.targetChange)} total belastning.`,
      reps: `${recommendation.targetChange > 0 ? '1 rep mer' : '1 rep mindre'} per sett ga nærmest målet på ${formatPercent(recommendation.targetChange)} total belastning.`,
      same: 'Hold samme vekt og reps til det kjennes bra.',
    }[recommendation.kind];
    return `${header}
      <section class="exercise result-phase">
        ${figureStage('small')}
        <div class="exercise-controls">
          <div class="recommendation ${recommendation.kind}">
            <span class="eyebrow">Neste gang</span>
            <div class="recommendation-main">${formatRecommendation(recommendation.sets, exercise.sets)}</div>
            ${changeChip(recommendation.change, countsReps ? ' reps' : ' total belastning')}
            <p class="muted">${explanation}</p>
          </div>
          <div class="loads">${rows.map(bar).join('')}</div>
          ${doneSetChips(exercise)}
          <div class="rest-inline">${restPill()}</div>
          <div class="actions">
            <button class="button primary wide" data-action="next-exercise">Neste øvelse</button>
            <button class="button secondary wide" data-action="change-rating">Endre vurdering</button>
            <button class="button secondary wide" data-action="finish-day">Ferdig for i dag</button>
          </div>
        </div>
      </section>`;
  }

  const setIndex = exercise.sets.length;
  const planned = plannedSet(exercise, setIndex);
  const target = !previous ? 'Første gang'
    : previous.recommendation && previous.recommendation.kind !== 'same' ? `<b>Mål: ${formatSet(planned)}</b>` : 'Som forrige gang';
  return `${header}
    <section class="exercise set-phase">
      ${figureStage('', definition)}
      <div class="exercise-controls">
        <div class="set-progress">${setDots(exercise)}<span class="set-label">Sett <b>${setIndex + 1}</b>${setCountOf(exercise) ? ` av ${setCountOf(exercise)}` : ''}</span></div>
        <div class="steppers ${definition.bodyweight ? 'single' : ''}">
          ${definition.bodyweight ? '' : stepper('w', 'Vekt', exercise.draft.w, 'kg', weightStepFor(exercise.exerciseId))}
          ${stepper('r', 'Reps', exercise.draft.r, 'reps', 1)}
        </div>
        <p class="hint">${target}${previous ? ` · Sist: ${formatSetsShort(previous.sets)}` : ''}</p>
        <button class="done-button" data-action="complete-set">Ferdig</button>
        ${setCountOf(exercise) === null && setIndex > 0 ? '<button class="button secondary wide" data-action="finish-exercise">Avslutt øvelsen</button>' : ''}
      </div>
    </section>`;
}

const appEntries = () => allEntries().filter((entry) => !entry.id.startsWith('seed-'));

const SUMMARY_DATA_POINTS = 5;

function todaysEntries() {
  const today = todayString();
  return allEntries().filter((entry) => entry.date.startsWith(today)).sort((a, b) => a.date.localeCompare(b.date));
}

/** The entries oldest first, or one per day with that day's sets together, as the user has chosen. */
function sortedHistory(exerciseId) {
  const entries = entriesFor(exerciseId).slice().sort((a, b) => a.date.localeCompare(b.date));
  if (settings().chartPoints !== 'day') return entries;
  const entryByDay = new Map();
  for (const entry of entries) {
    const sameDay = entryByDay.get(entry.date.slice(0, 10));
    if (sameDay) sameDay.sets = [...sameDay.sets, ...entry.sets];
    else entryByDay.set(entry.date.slice(0, 10), { ...entry, sets: [...entry.sets] });
  }
  return [...entryByDay.values()];
}

/** Change in total load, or total reps, from the second-newest to the newest of the entries. */
function historyChangeChip(exerciseId, entries) {
  const latest = entries.at(-1);
  const previous = entries.at(-2);
  if (!previous) return '<span class="change-chip">Første gang</span>';
  return changeChip(entryProgress(latest) / entryProgress(previous) - 1);
}

function progressCardHeader(exerciseId, entries, setsLabel) {
  return `
    <header>
      <div>
        <h3>${escapeHtml(findExercise(exerciseId)?.name ?? exerciseId)}</h3>
        <p class="muted">${setsLabel}: <span class="no-wrap">${formatSetsShort(entries.at(-1).sets)}</span></p>
      </div>
      ${historyChangeChip(exerciseId, entries)}
    </header>`;
}

function renderSummary() {
  const entries = todaysEntries();
  const setCount = entries.reduce((sum, entry) => sum + entry.sets.length, 0);
  const loadToday = entries.reduce((sum, entry) => sum + entryKilos(entry), 0);
  // A day with only bodyweight exercises and no body weight set lifted no kg, so it counts reps.
  const repsToday = entries.reduce((sum, entry) => sum + totalReps(entry.sets), 0);
  const weekday = currentDate().toLocaleDateString('nb-NO', { weekday: 'long' });

  // With one point per day, an exercise done twice today gets one card.
  const cardEntries = settings().chartPoints === 'day'
    ? entries.filter((entry, index) => entries.findIndex((other) => other.exerciseId === entry.exerciseId) === index)
    : entries;
  const cards = cardEntries.map((entry, index) => {
    const history = sortedHistory(entry.exerciseId).filter((other) => other.date <= entry.date).slice(-SUMMARY_DATA_POINTS);
    const delay = 0.25 + index * 0.18;
    return `
      <article class="progress-card" style="--delay:${delay}s; --i:${index}">
        ${progressCardHeader(entry.exerciseId, history, 'I dag')}
        ${progressChart(history, { delaySeconds: delay + 0.2, today: todayString(), ...chartOptions(entry.exerciseId) })}
      </article>`;
  });

  return `
    ${topbar('Økta er ferdig', `${weekday[0].toUpperCase()}${weekday.slice(1)} ${formatDay(todayString())}`)}
    <section class="summary">
      <div class="summary-stats">
        <div class="stat" style="--i:0"><strong data-count="${cardEntries.length}">${cardEntries.length}</strong><span>øvelser</span></div>
        <div class="stat" style="--i:1"><strong data-count="${setCount}">${setCount}</strong><span>sett</span></div>
        ${loadToday || !repsToday
          ? `<div class="stat" style="--i:2"><strong data-count="${Math.round(loadToday)}">${Math.round(loadToday).toLocaleString('nb-NO')}</strong><span>kg løftet totalt</span></div>`
          : `<div class="stat" style="--i:2"><strong data-count="${repsToday}">${repsToday.toLocaleString('nb-NO')}</strong><span>reps totalt</span></div>`}
      </div>
      ${cards.join('')}
      <button class="button primary wide" data-action="home">Til start</button>
    </section>`;
}

// ---------- Statistics ----------

const STATISTICS_WINDOW_SIZES = [5, 10];
const statisticsWindowSize = () => settings().statisticsPointCount;
// Points scrolled back from the newest entry, per exercise.
const statisticsOffsets = new Map();

function statisticsWindow(exerciseId) {
  const history = sortedHistory(exerciseId);
  const maxOffset = Math.max(0, history.length - statisticsWindowSize());
  const offset = Math.min(statisticsOffsets.get(exerciseId) ?? 0, maxOffset);
  const endIndex = history.length - offset;
  const startIndex = Math.max(0, endIndex - statisticsWindowSize());
  return { history, entries: history.slice(startIndex, endIndex), startIndex, endIndex, maxOffset };
}

function statisticsCardContent(exerciseId, { animate, delaySeconds = 0 }) {
  const { history, entries, startIndex, endIndex } = statisticsWindow(exerciseId);
  const thumbLeft = (startIndex / history.length) * 100;
  const thumbWidth = ((endIndex - startIndex) / history.length) * 100;
  return `
    ${progressCardHeader(exerciseId, entries, 'Siste i utvalget')}
    <div class="pan-area" data-pan-exercise="${exerciseId}">
      ${progressChart(entries, { delaySeconds, animate, today: todayString(), scaleEntries: history, ...chartOptions(exerciseId) })}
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
      <button data-action="window-size" data-size="${size}" aria-pressed="${size === statisticsWindowSize()}">${size} punkter</button>`).join('')}
  </div>`;

function renderStatistics() {
  const exercisesWithHistory = exercisesIncludingHidden()
    .map((exercise) => ({ exercise, latest: latestEntry(exercise.id) }))
    .filter(({ latest }) => latest)
    .sort((a, b) => b.latest.date.localeCompare(a.latest.date));
  const entries = allEntries();
  const setCount = entries.reduce((sum, entry) => sum + entry.sets.length, 0);
  const loadTotal = entries.reduce((sum, entry) => sum + entryKilos(entry), 0);

  const cards = exercisesWithHistory.map(({ exercise }, index) => `
    <article class="progress-card" data-statistics-card="${exercise.id}" style="--delay:${0.15 + index * 0.08}s; --i:${index}">
      ${statisticsCardContent(exercise.id, { animate: true, delaySeconds: 0.3 + index * 0.08 })}
    </article>`);

  return `
    ${topbar('Statistikk', 'Progresjon per øvelse')}
    <section class="summary statistics">
      <div class="summary-stats">
        <div class="stat" style="--i:0"><strong data-count="${sessionDates().length}">${sessionDates().length}</strong><span>økter</span></div>
        <div class="stat" style="--i:1"><strong data-count="${setCount}">${setCount.toLocaleString('nb-NO')}</strong><span>sett</span></div>
        <div class="stat" style="--i:2"><strong><span data-count="${Math.round(loadTotal / 1000)}">${Math.round(loadTotal / 1000).toLocaleString('nb-NO')}</span><small>tonn</small></strong><span>løftet totalt</span></div>
      </div>
      <div class="statistics-controls">
        ${windowSizeControl()}
        <p class="muted">Dra et diagram mot høyre for å gå tilbake i tid.</p>
      </div>
      ${cards.join('')}
    </section>`;
}

function updateStatisticsCard(exerciseId) {
  const card = currentView().querySelector(`[data-statistics-card="${exerciseId}"]`);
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
    pixelsPerPoint: (svgWidth * PLOT_WIDTH_FRACTION) / Math.max(1, statisticsWindowSize() - 1),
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
  tooltip.innerHTML = `<strong>${point.date}</strong><span>${formatSetsShort(point.sets)}</span><span>${point.load.toLocaleString('nb-NO')} ${point.unit} totalt</span>`;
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
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  theme: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 21 9.8C21 6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
};

function startUserStatus() {
  if (!startUser()) return '';
  return startUser() === currentUser() ? ' · uten brukervalg' : ` · appen åpner som ${USERS[startUser()].label}`;
}

function renderMenu() {
  const items = [
    { action: 'machines', icon: MENU_ICONS.machines, title: 'Øvelser', description: 'Muskler og progresjon per øvelse' },
    { action: 'statistics', icon: MENU_ICONS.statistics, title: 'Statistikk', description: 'Progresjon for alle øvelser' },
    { action: 'export', icon: MENU_ICONS.export, title: 'Eksporter til logg', description: 'Kopier økter til log.md' },
    { action: 'settings', icon: MENU_ICONS.settings, title: 'Innstillinger', description: `Pause ${formatClock(restDurationMs())} · ${THEMES[theme].label}` },
    { action: 'switch-user', icon: MENU_ICONS.user, title: 'Bytt bruker', description: `${USERS[currentUser()].label} er valgt${startUserStatus()}` },
    ...(isTestMode() ? [] : [{ action: 'test-mode', icon: MENU_ICONS.testMode, title: 'Testmodus', description: 'Prøv en økt uten å lagre', className: 'test-mode-item' }]),
  ];
  return `
    ${topbar('Meny')}
    <nav class="menu-list">${items.map((item, index) => `
      <button class="menu-item ${item.className ?? ''}" data-action="${item.action}" style="--i:${index}">
        <span class="menu-icon"><svg viewBox="0 0 24 24">${item.icon}</svg></span>
        <span class="menu-text"><strong>${item.title}</strong><span>${item.description}</span></span>
        <svg class="menu-chevron" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>
      </button>`).join('')}
    </nav>`;
}

// Settings changed with a stepper: the settings key, the step, the limits and how the value is shown.
const SETTING_STEPPERS = {
  rest: { key: 'restSeconds', step: 30, min: 30, max: 600, format: (seconds) => formatClock(seconds * 1000) },
  setCount: { key: 'setCount', step: 1, min: 1, max: 10, format: String },
  weeklyGoal: { key: 'weeklyGoal', step: 1, min: 1, max: 7, format: String },
};

const settingStepper = (field, label, unit) => {
  const { key, step, format } = SETTING_STEPPERS[field];
  return stepper(field, label, format(settings()[key]), unit, step, 'setting-step');
};

/** A segmented control that stores one of the values under key, with the given action. */
const choiceControl = (action, key, current, options, label) => `
  <div class="segmented" role="group" aria-label="${label}">${options.map(([value, text]) => `
    <button data-action="${action}" data-key="${key}" data-value='${JSON.stringify(value)}' aria-pressed="${current === value}">${text}</button>`).join('')}
  </div>`;

const ON_OFF = [[true, 'På'], [false, 'Av']];
const BODY_WEIGHT_LIMITS_KG = { min: 20, max: 300 };

const setting = (index, title, description, control, className = '') => `
  <div class="setting ${className}" style="--i:${index}">
    <div class="menu-text"><strong>${title}</strong><span>${description}</span></div>
    ${control}
  </div>`;

function startUserDescription() {
  const label = USERS[currentUser()].label;
  if (startUser() === currentUser()) return `Appen åpner som ${label} uten å spørre. Du kan fortsatt bytte bruker i menyen.`;
  if (startUser()) return `Appen åpner som ${USERS[startUser()].label}. Velg På for å åpne som ${label} i stedet.`;
  return `Åpne appen som ${label} uten å velge bruker.`;
}

function renderSettings() {
  const userSettings = settings();
  return `
    ${topbar('Innstillinger', `Gjelder for ${USERS[currentUser()].label}`)}
    <section class="settings">
      ${setting(0, 'Pause', 'Mellom sett og øvelser', settingStepper('rest', 'Lengde', 'min'))}
      ${setting(1, 'Sett per øvelse', userSettings.freeSetCount ? 'Ta så mange sett du vil, og avslutt øvelsen når du vil.' : 'Øvelsen er ferdig etter dette antallet sett.', `
        ${choiceControl('setting-choice', 'freeSetCount', userSettings.freeSetCount, [[false, 'Fast antall'], [true, 'Fritt antall']], 'Sett per øvelse')}
        ${userSettings.freeSetCount ? '' : settingStepper('setCount', 'Antall sett', 'sett')}`)}
      ${setting(2, 'Ukemål', 'Økter per uke', settingStepper('weeklyGoal', 'Mål', 'økter'))}
      ${setting(3, 'Kroppsvekt', 'Med kroppsvekt viser kroppsvektsøvelser kilo i stedet for reps. Pull-ups og chin-ups regnes med hele kroppsvekten, push-ups med 64 % og sit-ups med 50 %. Strikken trekkes ikke fra.', `
        <label class="number-field">
          <input type="number" inputmode="decimal" min="${BODY_WEIGHT_LIMITS_KG.min}" max="${BODY_WEIGHT_LIMITS_KG.max}" step="0.1" placeholder="Ikke registrert"
            value="${userSettings.bodyWeight ?? ''}" data-setting-input="bodyWeight" aria-label="Kroppsvekt i kilo" />
          <span>kg</span>
        </label>`)}
      ${setting(4, 'Lyd', 'Når pausen er over', choiceControl('setting-choice', 'sound', userSettings.sound, ON_OFF, 'Lyd'), 'inline')}
      ${setting(5, 'Vibrasjon', 'Når pausen er over, og ved trykk', choiceControl('setting-choice', 'vibration', userSettings.vibration, ON_OFF, 'Vibrasjon'), 'inline')}
      ${setting(6, 'Hopp over brukervalg', startUserDescription(), choiceControl('skip-user-choice', 'skipUserChoice', startUser() === currentUser(), ON_OFF, 'Hopp over brukervalg'), 'inline')}
      ${setting(7, 'Datapunkter i grafene', 'Per dag legger sammen settene fra samme dag.', choiceControl('setting-choice', 'chartPoints', userSettings.chartPoints, [['session', 'Per økt'], ['day', 'Per dag']], 'Datapunkter i grafene'))}
      <nav class="menu-list">
        <button class="menu-item" data-action="theme" style="--i:8">
          <span class="menu-icon"><svg viewBox="0 0 24 24">${MENU_ICONS.theme}</svg></span>
          <span class="menu-text"><strong>Tema</strong><span>${THEMES[theme].label} er valgt</span></span>
          <svg class="menu-chevron" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>
        </button>
      </nav>
    </section>`;
}

function renderTheme() {
  const options = Object.entries(THEMES).map(([name, option], index) => `
    <button class="theme-option" data-action="choose-theme" data-theme-name="${name}" aria-pressed="${name === theme}" style="--i:${index}">
      <span class="theme-swatches">${option.swatches.map((color) => `<span style="background:${color}"></span>`).join('')}</span>
      <span class="menu-text"><strong>${option.label}</strong><span>${option.description}</span></span>
      <span class="theme-check" aria-hidden="true"></span>
    </button>`).join('');
  return `
    ${topbar('Tema')}
    <section class="menu-list">${options}</section>`;
}

function userStatus(userId) {
  if (hasActiveExercise(userId)) return 'Økt pågår';
  const entries = userId === currentUser() ? allEntries() : readUserData(userId).entries;
  const lastDate = entries.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), '');
  if (!lastDate) return 'Ingen økter ennå';
  const day = formatRecentDay(lastDate);
  return `Siste økt ${day.startsWith('I ') ? day.toLowerCase() : day}`;
}

// Opens first, and again from the menu or the name on home.
function renderUser() {
  const switching = Boolean(parentByScreen.user);
  const options = Object.entries(USERS).map(([userId, user], index) => `
    <button class="menu-item user-option" data-action="choose-user" data-user-id="${userId}" aria-current="${userId === currentUser()}" style="--i:${index + 1}">
      <span class="menu-icon user-initial" aria-hidden="true">${escapeHtml(user.label[0])}</span>
      <span class="menu-text"><strong>${escapeHtml(user.label)}</strong><span>${userId === currentUser() ? 'Valgt · ' : ''}${userStatus(userId)}</span></span>
      <svg class="menu-chevron" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>
    </button>`).join('');
  return `
    ${switching ? topbar('Bytt bruker', 'Hver bruker har sin egen logg') : ''}
    <section class="user-screen ${switching ? '' : 'first'}">
      ${switching ? '' : '<header class="user-heading" style="--i:0"><h1>Hvem trener?</h1><p>Hver bruker har sin egen logg.</p></header>'}
      <nav class="menu-list">${options}</nav>
    </section>`;
}

function renderMachines() {
  const cards = sortedExercises().map(({ exercise }, index) => machineCard(exercise, index, { action: 'machine' }));
  return `
    ${topbar('Øvelser', 'Trykk for muskler og progresjon')}
    <section class="machine-grid machines">${cards.join('')}</section>`;
}

function renderMachine() {
  const exercise = findExercise(selectedMachineId);
  const chart = latestEntry(exercise.id)
    ? `
      <div class="statistics-controls">${windowSizeControl()}</div>
      <article class="progress-card" data-statistics-card="${exercise.id}" style="--delay:0.15s; --i:0">
        ${statisticsCardContent(exercise.id, { animate: true, delaySeconds: 0.3 })}
      </article>`
    : '<p class="muted empty-history">Ingen økter registrert på denne øvelsen ennå.</p>';
  const canDelete = exercise.custom && session.exercise?.exerciseId !== exercise.id;
  const { favorite, hidden, minReps, maxReps } = exerciseSettings(exercise.id);
  const favoriteButton = `
    <button class="icon-button favorite-button" data-action="toggle-favorite" aria-pressed="${favorite}" aria-label="Favoritt">${HEART_ICON}</button>`;
  return `
    ${topbar(exercise.name, muscleList(exercise.primary), true, favoriteButton)}
    <section class="machine-detail">
      ${figureStage('machine-body', exercise)}
      ${chart}
      <div class="exercise-settings">
        ${setting(1, 'Vis i økta', 'En skjult øvelse vises dempet her, men ikke når du velger øvelse i økta.',
          choiceControl('exercise-choice', 'hidden', hidden, [[false, 'Vises'], [true, 'Skjult']], 'Vis i økta'))}
        ${exercise.bodyweight ? '' : setting(2, 'Repsområde', 'Anbefalingen holder seg innenfor dette når den endrer vekten.', `
          <div class="steppers">
            ${stepper('minReps', 'Minst', minReps, 'reps', 1, 'exercise-step')}
            ${stepper('maxReps', 'Flest', maxReps, 'reps', 1, 'exercise-step')}
          </div>`)}
      </div>
      ${canDelete ? '<button class="button secondary danger delete-machine" data-action="delete-machine">Slett øvelse</button>' : ''}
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
    <section class="export-list">${dates.length ? '' : '<p class="muted">Ingen økter registrert i appen ennå.</p>'}${dates.map((date, index) => `
      <article class="export-card" style="--i:${index}">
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
  banner.innerHTML = `<span>TEST · lagres ikke · ${weekday} ${formatDay(todayString())}</span><button data-action="exit-test">Avslutt</button>`;
  document.documentElement.style.setProperty('--banner-height', `${banner.offsetHeight}px`);
}

// Replaces the current view. A view that a theme transition is animating away keeps its place.
// When the current view came on screen.
let viewShownAt = 0;

function render({ entering = false, kind = 'none' } = {}) {
  if (entering) viewShownAt = performance.now();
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
    theme: renderTheme,
    settings: renderSettings,
    user: renderUser,
  };
  if (screen === 'exercise' && !session.exercise) screen = 'list';
  appElement.className = `screen-${screen}`;
  currentView()?.remove();
  const view = document.createElement('div');
  view.className = `view screen-${screen}${entering ? ' is-entering' : ''}`;
  view.innerHTML = renderers[screen]();
  appElement.append(view);

  // The canvas moves to the new view, so a view that is still animating away keeps a still copy.
  const leavingCanvas = appElement.querySelector('.view.leaving .body-canvas');
  if (leavingCanvas) leavingCanvas.replaceWith(body.snapshot());

  const stage = view.querySelector('[data-body-stage]');
  if (stage) {
    if (screen === 'home') body.heatmap(weeklyMuscleHeat());
    else {
      const definition = findExercise(screen === 'machine' ? selectedMachineId : session.exercise.exerciseId);
      body.highlight(definition.primary, definition.secondary);
    }
    body.mount(stage, view.querySelector('[data-body-frame]') ?? stage);
  } else {
    body.stop();
  }
  tick();
  activeTheme.enter(view, {
    screen,
    phase: screen === 'exercise' ? session.exercise.phase : null,
    kind,
    entering,
    rating: session.exercise?.rating ?? null,
    restRemainingMs: () => (session.restEndsAt ? session.restEndsAt - Date.now() : null),
    restTotalMs: restTotalMs(),
  });
}

function updateValues(direction = 0) {
  const exercise = session.exercise;
  const values = {
    w: exercise.draft?.w,
    r: exercise.draft?.r,
    'edit-w': exercise.sets[editingSetIndex]?.w,
    'edit-r': exercise.sets[editingSetIndex]?.r,
  };
  for (const element of currentView().querySelectorAll('[data-value]')) {
    rollNumber(element, values[element.dataset.value], direction, activeTheme.rollOptions);
  }
  currentView().querySelectorAll('.set-chip').forEach((chip, index) => {
    chip.querySelector('.set-chip-value').textContent = formatSet(exercise.sets[index]);
  });
}

// A stepper shakes when its value is at a limit.
function bumpStepper(field) {
  const stepperElement = currentView().querySelector(`[data-stepper="${field}"]`);
  stepperElement?.classList.remove('bump');
  void stepperElement?.offsetWidth;
  stepperElement?.classList.add('bump');
}

function step(field, amount) {
  const exercise = session.exercise;
  const minimum = { w: 0, r: 1 };
  const key = field.slice(-1);
  const values = field === key ? exercise.draft : exercise.sets[editingSetIndex];
  const nextValue = Math.max(minimum[key], values[key] + amount);
  if (nextValue === values[key]) {
    bumpStepper(field);
    return;
  }
  values[key] = nextValue;
  if (field !== key) {
    if (exercise.phase === 'rest' && editingSetIndex === exercise.sets.length - 1) {
      exercise.draft = draftForSet(exercise, exercise.sets.length);
    }
    if (exercise.entryId) {
      if (exercise.rating) exercise.recommendation = recommendNext(exercise.sets, exercise.rating, recommendationOptions(exercise.exerciseId));
      storeExerciseEntry();
    }
  }
  vibrate(8);
  persist();
  updateValues(Math.sign(amount));
}

// ---------- Events ----------

const actions = {
  back: () => goBack(),
  start: () => navigate('list', { kind: 'start' }),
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
  'delete-set': () => deleteSet(editingSetIndex),
  'change-rating': () => {
    session.exercise.phase = 'rate';
    editingSetIndex = null;
    persist();
    show('phase');
  },
  rate: (target) => rate(Number(target.dataset.value), target),
  'next-exercise': async () => {
    if (await leaveExercise()) navigate('list');
  },
  'finish-day': async () => {
    if (!(await leaveExercise())) return;
    navigate(todaysEntries().length ? 'summary' : 'home');
  },
  home: () => navigate('home', { kind: 'back' }),
  statistics: () => navigate('statistics'),
  'home-statistics': () => navigate('statistics', { parent: 'home' }),
  menu: () => navigate('menu'),
  machines: () => navigate('machines'),
  theme: () => navigate('theme'),
  // The 3D figure is built with the theme's colours, so a new theme needs a reload.
  'choose-theme': (target) => {
    const name = target.dataset.themeName;
    if (name === theme) return;
    updateSettings({ theme: name });
    saveTheme(name);
    location.reload();
  },
  settings: () => navigate('settings'),
  'setting-step': (target) => {
    const { key, min, max, format } = SETTING_STEPPERS[target.dataset.field];
    const value = settings()[key] + Number(target.dataset.step);
    if (value < min || value > max) {
      bumpStepper(target.dataset.field);
      return;
    }
    updateSettings({ [key]: value });
    vibrate(8);
    currentView().querySelector(`[data-value="${target.dataset.field}"]`).textContent = format(value);
  },
  'setting-choice': (target) => {
    updateSettings({ [target.dataset.key]: JSON.parse(target.dataset.value) });
    statisticsOffsets.clear();
    render();
  },
  'skip-user-choice': (target) => {
    if (JSON.parse(target.dataset.value)) saveStartUser(currentUser());
    else if (startUser() === currentUser()) saveStartUser(null);
    render();
  },
  'exercise-choice': (target) => {
    updateExerciseSettings(selectedMachineId, { [target.dataset.key]: JSON.parse(target.dataset.value) });
    render();
  },
  'exercise-step': (target) => {
    const field = target.dataset.field;
    const { minReps, maxReps } = exerciseSettings(selectedMachineId);
    const value = { minReps, maxReps }[field] + Number(target.dataset.step);
    const limits = { minReps: [1, maxReps - 1], maxReps: [minReps + 1, 50] }[field];
    if (value < limits[0] || value > limits[1]) {
      bumpStepper(field);
      return;
    }
    updateExerciseSettings(selectedMachineId, { [field]: value });
    vibrate(8);
    currentView().querySelector(`[data-value="${field}"]`).textContent = String(value);
  },
  'toggle-favorite': (target) => {
    const favorite = !exerciseSettings(selectedMachineId).favorite;
    updateExerciseSettings(selectedMachineId, { favorite });
    target.setAttribute('aria-pressed', String(favorite));
    vibrate(favorite ? [10, 40, 10] : 8);
  },
  'finish-exercise': () => {
    const exercise = session.exercise;
    exercise.phase = 'rate';
    storeExerciseEntry();
    editingSetIndex = null;
    persist();
    show('phase');
  },
  'switch-user': (target) => navigate('user', { parent: target.dataset.parent ?? 'menu' }),
  'choose-user': (target) => {
    const userId = target.dataset.userId;
    if (userId !== currentUser()) {
      selectUser(userId);
      if (userTheme() !== theme) {
        saveTheme(userTheme());
        location.reload();
        return;
      }
      session = loadActive() ?? { exercise: null, restEndsAt: null };
      editingSetIndex = null;
      statisticsOffsets.clear();
    }
    navigate(session.exercise ? 'exercise' : 'home', { kind: parentByScreen.user ? 'back' : 'forward' });
  },
  machine: (target) => {
    selectedMachineId = target.dataset.id;
    navigate('machine');
  },
  'window-size': (target) => {
    updateSettings({ statisticsPointCount: Number(target.dataset.size) });
    render();
  },
  'chart-point': (target) => showChartTooltip(target),
  copy: async (target) => {
    await navigator.clipboard.writeText(exportText(target.dataset.date));
    target.textContent = 'Kopiert ✓';
  },
  'add-exercise': () => openNewExerciseDialog(),
  'delete-machine': () => openDeleteMachineDialog(),
  'test-mode': () => openTestModeDialog(),
  // Test mode: behave as if the rest period has run out.
  'skip-time': () => {
    if (session.restEndsAt) session.restEndsAt = Date.now() - 1;
    tick();
  },
};

// A quick second tap on a button lands on the button in the same place on the next screen.
const ACTIONS_GUARDED_AFTER_SCREEN_CHANGE = new Set(['complete-set', 'skip-rest', 'finish-exercise', 'rate']);
const SCREEN_CHANGE_GUARD_MS = 500;

appElement.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  if (ACTIONS_GUARDED_AFTER_SCREEN_CHANGE.has(target.dataset.action) && performance.now() - viewShownAt < SCREEN_CHANGE_GUARD_MS) return;
  activeTheme.press(target, event);
  actions[target.dataset.action]?.(target);
});

// An empty or out-of-range body weight removes it.
appElement.addEventListener('change', (event) => {
  const input = event.target.closest('[data-setting-input="bodyWeight"]');
  if (!input) return;
  const bodyWeight = Number(input.value);
  const isValid = input.value !== '' && bodyWeight >= BODY_WEIGHT_LIMITS_KG.min && bodyWeight <= BODY_WEIGHT_LIMITS_KG.max;
  updateSettings({ bodyWeight: isValid ? Math.round(bodyWeight * 10) / 10 : null });
  input.value = settings().bodyWeight ?? '';
});

// .is-pressed works like :active, which mobile browsers apply late or not at all.
let pressedElement = null;
document.addEventListener('pointerdown', (event) => {
  pressedElement = event.target.closest('button, [role="button"], .chip');
  pressedElement?.classList.add('is-pressed');
});
const releasePress = () => {
  pressedElement?.classList.remove('is-pressed');
  pressedElement = null;
};
for (const type of ['pointerup', 'pointercancel', 'dragstart']) document.addEventListener(type, releasePress);
document.addEventListener('pointerout', (event) => {
  if (event.target === pressedElement && !pressedElement.contains(event.relatedTarget)) releasePress();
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

function openDeleteMachineDialog() {
  const dialog = document.getElementById('delete-machine-dialog');
  const exercise = findExercise(selectedMachineId);
  const sessionCount = entriesFor(exercise.id).length;
  dialog.querySelector('h2').textContent = `Slette ${exercise.name}?`;
  dialog.querySelector('[data-delete-text]').textContent = sessionCount
    ? `${sessionCount === 1 ? 'Én økt' : `${sessionCount} økter`} med denne øvelsen ligger i loggen. Beholder du historikken, vises den fortsatt i Statistikk, og den kommer tilbake hvis du legger til en øvelse med nøyaktig samme navn.`
    : 'Ingen økter med denne øvelsen ligger i loggen.';
  dialog.querySelector('button[value="keep"]').hidden = !sessionCount;
  dialog.querySelector('button[value="all"]').textContent = sessionCount ? 'Slett øvelse og historikk' : 'Slett øvelse';
  dialog.onclose = () => {
    if (dialog.returnValue !== 'all' && dialog.returnValue !== 'keep') return;
    deleteCustomExercise(exercise.id, { keepHistory: dialog.returnValue === 'keep' });
    statisticsOffsets.delete(exercise.id);
    navigate('machines', { kind: 'back' });
  };
  dialog.returnValue = '';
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

show('none');
