import { SEED_ENTRIES } from './seed.js';
import { BUILT_IN_EXERCISES } from './exercises.js';
import { MAX_REPS, MIN_REPS } from './progression.js';

export const SETS_PER_EXERCISE = 3;

// Each user has their own log, active session and settings. Simon's keys have no user suffix, so data stored before users existed stays his.
export const USERS = {
  simon: { label: 'Simon', dataKey: 'treningsapp.data.v1', activeKey: 'treningsapp.active.v1', settingsKey: 'treningsapp.settings.v1', seeded: true },
  isak: { label: 'Isak', dataKey: 'treningsapp.data.isak.v1', activeKey: 'treningsapp.active.isak.v1', settingsKey: 'treningsapp.settings.isak.v1' },
};

// chartPoints: 'session' draws one point per entry, 'day' one point per day with that day's sets added up.
// freeSetCount: sets are added until the user ends the exercise, instead of setCount sets.
// sound and vibration: the alarm when a rest ends; vibration also covers the small taps.
// bodyWeight: kg, or null. With it, bodyweight exercises are shown in kilos instead of reps.
// theme is filled in when the user is first selected, from the theme the device showed last.
// exercises: settings per exercise id, see DEFAULT_EXERCISE_SETTINGS.
export const DEFAULT_SETTINGS = {
  restSeconds: 120,
  setCount: SETS_PER_EXERCISE,
  freeSetCount: false,
  weeklyGoal: 2,
  bodyWeight: null,
  sound: true,
  vibration: true,
  chartPoints: 'session',
  statisticsPointCount: 5,
  theme: null,
  exercises: {},
};

// The rep range the recommendation keeps to when it changes the weight. hidden: left out when choosing an exercise.
export const DEFAULT_EXERCISE_SETTINGS = { minReps: MIN_REPS, maxReps: MAX_REPS, favorite: false, hidden: false };

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

// In test mode the clock is moved to another day and nothing is written to storage.
let testDayOffsetMs = null;

export const isTestMode = () => testDayOffsetMs !== null;

export function startTestMode(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  testDayOffsetMs = new Date(year, month - 1, day).getTime() - startOfToday;
}

/** Now, or the same time of day on the test day. */
export const currentDate = () => new Date(Date.now() + (testDayOffsetMs ?? 0));

function writeJson(key, value) {
  if (isTestMode()) return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the session still works in memory.
  }
}

function initialData(userId) {
  return {
    entries: USERS[userId].seeded ? SEED_ENTRIES.map((entry, index) => ({ id: `seed-${index}`, ...entry })) : [],
    customExercises: [],
  };
}

/** The stored log of a user, without making it the current user. */
export function readUserData(userId) {
  return readJson(USERS[userId].dataKey) ?? initialData(userId);
}

let userId = null;
let data = null;

export const currentUser = () => userId;

// The user chosen since the app was opened. sessionStorage survives a reload, but not closing the app.
const SESSION_USER_KEY = 'treningsapp.user.v1';

export function sessionUser() {
  try {
    const stored = sessionStorage.getItem(SESSION_USER_KEY);
    return stored in USERS ? stored : null;
  } catch {
    return null;
  }
}

// The user the app opens as without the user chooser, on this device. Renaming the key would drop a stored choice.
const START_USER_KEY = 'treningsapp.lockedUser.v1';

export function startUser() {
  try {
    const stored = localStorage.getItem(START_USER_KEY);
    return stored in USERS ? stored : null;
  } catch {
    return null;
  }
}

/** Sets the user the app opens as, or null to show the user chooser. Saved in test mode too. */
export function saveStartUser(startUserId) {
  try {
    if (startUserId) localStorage.setItem(START_USER_KEY, startUserId);
    else localStorage.removeItem(START_USER_KEY);
  } catch {
    // Blocked storage: the app asks for the user when it opens.
  }
}

export function selectUser(nextUserId) {
  userId = nextUserId;
  try {
    sessionStorage.setItem(SESSION_USER_KEY, userId);
  } catch {
    // Blocked storage: the user is asked again after a reload.
  }
  data = readJson(USERS[userId].dataKey);
  if (!data) {
    data = initialData(userId);
    save();
  }
}
navigator.storage?.persist?.();

const save = () => writeJson(USERS[userId].dataKey, data);

export function localDateTimeString(date = currentDate()) {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 19);
}

export const todayString = () => localDateTimeString().slice(0, 10);

// A deleted custom exercise that kept its history stays stored with hidden: true, so its entries keep a name.

/** The exercises to choose from. */
export function allExercises() {
  return [...BUILT_IN_EXERCISES, ...data.customExercises.filter((exercise) => !exercise.hidden)];
}

/** Also the deleted exercises whose history was kept. */
export function exercisesIncludingHidden() {
  return [...BUILT_IN_EXERCISES, ...data.customExercises];
}

export function findExercise(id) {
  return exercisesIncludingHidden().find((exercise) => exercise.id === id);
}

/** A new custom exercise, or the deleted one with the same name, so its kept history comes back. */
export function addCustomExercise(name, primary) {
  const deletedWithSameName = data.customExercises.find((exercise) => exercise.hidden && exercise.name === name);
  if (deletedWithSameName) {
    delete deletedWithSameName.hidden;
    deletedWithSameName.primary = primary;
    save();
    return deletedWithSameName;
  }
  const exercise = { id: `custom-${Date.now()}`, name, primary, secondary: [], custom: true };
  data.customExercises.push(exercise);
  save();
  return exercise;
}

export function deleteCustomExercise(id, { keepHistory }) {
  if (keepHistory) {
    data.customExercises.find((exercise) => exercise.id === id).hidden = true;
  } else {
    data.customExercises = data.customExercises.filter((exercise) => exercise.id !== id);
    data.entries = data.entries.filter((entry) => entry.exerciseId !== id);
  }
  save();
}

export function allEntries() {
  return data.entries;
}

export function entriesFor(exerciseId) {
  return data.entries.filter((entry) => entry.exerciseId === exerciseId);
}

export function latestEntry(exerciseId) {
  const entries = entriesFor(exerciseId);
  return entries.reduce((latest, entry) => (!latest || entry.date > latest.date ? entry : latest), null);
}

export function findEntry(id) {
  return data.entries.find((entry) => entry.id === id);
}

export function saveEntry(entry) {
  const index = data.entries.findIndex((existing) => existing.id === entry.id);
  if (index >= 0) data.entries[index] = entry;
  else data.entries.push(entry);
  save();
}

export function deleteEntry(id) {
  data.entries = data.entries.filter((entry) => entry.id !== id);
  save();
}

/**
 * The sets to aim for next time: the stored recommendation, else a repeat of the last session.
 * setCount null keeps the number of sets from last time.
 */
export function plannedSets(exerciseId, setCount = SETS_PER_EXERCISE) {
  const latest = latestEntry(exerciseId);
  const exercise = findExercise(exerciseId);
  const startWeight = exercise?.bodyweight ? 0 : (exercise?.startWeight ?? 20);
  const source = latest?.recommendation?.sets ?? latest?.sets ?? [{ w: startWeight, r: 10 }];
  return Array.from({ length: setCount ?? source.length }, (_, index) => ({ ...source[Math.min(index, source.length - 1)] }));
}

export function loadActive() {
  return readJson(USERS[userId].activeKey);
}

export function saveActive(active) {
  writeJson(USERS[userId].activeKey, active);
}

/** The user's settings. They are saved in test mode too, because they are not training data. */
export const readUserSettings = (settingsUserId) => ({ ...DEFAULT_SETTINGS, ...readJson(USERS[settingsUserId].settingsKey) });

// The defaults until a user is chosen.
export const settings = () => (userId ? readUserSettings(userId) : { ...DEFAULT_SETTINGS });

export function updateSettings(changes) {
  try {
    localStorage.setItem(USERS[userId].settingsKey, JSON.stringify({ ...settings(), ...changes }));
  } catch {
    // Blocked storage: the change is lost.
  }
}

export const exerciseSettings = (exerciseId) => ({ ...DEFAULT_EXERCISE_SETTINGS, ...settings().exercises[exerciseId] });

export function updateExerciseSettings(exerciseId, changes) {
  updateSettings({ exercises: { ...settings().exercises, [exerciseId]: { ...settings().exercises[exerciseId], ...changes } } });
}

/** Whether the user has an exercise in progress. */
export const hasActiveExercise = (checkedUserId) => Boolean(readJson(USERS[checkedUserId].activeKey)?.exercise);
