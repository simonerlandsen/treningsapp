import { BUILT_IN_EXERCISES } from './exercises.js';

const BUILT_IN_IDS = new Set(BUILT_IN_EXERCISES.map((exercise) => exercise.id));

// A dumbbell for exercises added in the app, which have no drawing.
const DUMBBELL =
  '<svg class="machine-fallback" viewBox="0 0 160 120" aria-hidden="true">' +
  '<path d="M40 60H120M30 46V74M40 40V80M120 40V80M130 46V74"/></svg>';

/** Start and end position of the exercise, cross-fading between the two. */
export function machineIllustration(exerciseId) {
  if (!BUILT_IN_IDS.has(exerciseId)) return DUMBBELL;
  return `
    <div class="machine-drawing">
      <img src="img/machines/${exerciseId}-start.svg" alt="" />
      <img src="img/machines/${exerciseId}-end.svg" alt="" class="end-position" />
    </div>`;
}
