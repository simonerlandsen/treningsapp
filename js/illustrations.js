import { BUILT_IN_EXERCISES } from './exercises.js';

const BUILT_IN_IDS = new Set(BUILT_IN_EXERCISES.map((exercise) => exercise.id));

// A dumbbell for exercises added in the app, which have no drawing.
const DUMBBELL =
  '<svg class="machine-fallback" viewBox="0 0 160 120" aria-hidden="true">' +
  '<path d="M40 60H120M30 46V74M40 40V80M120 40V80M130 46V74"/></svg>';

/**
 * Start and end position of the exercise, cross-fading between the two. The drawings are also passed
 * as --drawing-start and --drawing-end, so a theme can use them as masks and colour them.
 */
export function machineIllustration(exerciseId) {
  if (!BUILT_IN_IDS.has(exerciseId)) return DUMBBELL;
  const start = `img/machines/${exerciseId}-start.svg`;
  const end = `img/machines/${exerciseId}-end.svg`;
  // Absolute, because a url() in a custom property may resolve against the stylesheet that uses it.
  const cssUrl = (path) => `url('${new URL(path, document.baseURI).href}')`;
  return `
    <div class="machine-drawing" style="--drawing-start:${cssUrl(start)}; --drawing-end:${cssUrl(end)}">
      <img src="${start}" alt="" />
      <img src="${end}" alt="" class="end-position" />
    </div>`;
}
