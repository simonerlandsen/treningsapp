import { SEED_ENTRIES } from './seed.js';
import { BUILT_IN_EXERCISES } from './exercises.js';

const DATA_KEY = 'treningsapp.data.v1';
const ACTIVE_KEY = 'treningsapp.active.v1';
export const SETS_PER_EXERCISE = 3;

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

let data = readJson(DATA_KEY);
if (!data) {
  data = {
    entries: SEED_ENTRIES.map((entry, index) => ({ id: `seed-${index}`, ...entry })),
    customExercises: [],
  };
  writeJson(DATA_KEY, data);
}
navigator.storage?.persist?.();

const save = () => writeJson(DATA_KEY, data);

export function localDateTimeString(date = currentDate()) {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 19);
}

export const todayString = () => localDateTimeString().slice(0, 10);

export function allExercises() {
  return [...BUILT_IN_EXERCISES, ...data.customExercises];
}

export function findExercise(id) {
  return allExercises().find((exercise) => exercise.id === id);
}

export function addCustomExercise(name, primary) {
  const exercise = { id: `custom-${Date.now()}`, name, primary, secondary: [], custom: true };
  data.customExercises.push(exercise);
  save();
  return exercise;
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

/** The sets to aim for next time: the stored recommendation, else a repeat of the last session. */
export function plannedSets(exerciseId) {
  const latest = latestEntry(exerciseId);
  const source = latest?.recommendation?.sets ?? latest?.sets ?? [{ w: 20, r: 10 }];
  return Array.from({ length: SETS_PER_EXERCISE }, (_, index) => ({ ...source[Math.min(index, source.length - 1)] }));
}

export function loadActive() {
  return readJson(ACTIVE_KEY);
}

export function saveActive(active) {
  writeJson(ACTIVE_KEY, active);
}
