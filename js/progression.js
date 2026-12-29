export const WEIGHT_STEP = 5;
export const MIN_REPS = 6;
export const MAX_REPS = 12;

// Target change in total load per rating, 1 = very bad … 5 = very good.
const TARGET_CHANGE_BY_RATING = { 1: -0.05, 2: 0, 3: 0, 4: 0.025, 5: 0.05 };

export function totalLoad(sets) {
  return sets.reduce((sum, set) => sum + set.w * set.r, 0);
}

const totalReps = (sets) => sets.reduce((sum, set) => sum + set.r, 0);

/** What progress is measured in: total load, or total reps for a bodyweight exercise. */
export const progressValue = (sets, { bodyweight = false } = {}) => (bodyweight ? totalReps(sets) : totalLoad(sets));

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Picks the next session's sets: either ±1 rep on every set, or one weight step (5 kg by default) with the reps
 * adjusted so the total load (kg × reps) lands as close as possible to the target.
 * Reps stay within minReps and maxReps. A bodyweight exercise only moves ±1 rep, with no upper limit.
 */
export function recommendNext(sets, rating, { bodyweight = false, weightStep = WEIGHT_STEP, minReps = MIN_REPS, maxReps = MAX_REPS } = {}) {
  const targetChange = TARGET_CHANGE_BY_RATING[rating];
  const load = progressValue(sets, { bodyweight });
  if (!targetChange || load === 0) {
    return { sets: sets.map((set) => ({ ...set })), kind: 'same', targetChange: 0, change: 0 };
  }

  const direction = Math.sign(targetChange);
  const targetLoad = load * (1 + targetChange);
  const heaviestWeight = Math.max(...sets.map((set) => set.w));
  const candidates = [];

  const repsAtLimit = direction > 0 ? !bodyweight && sets.some((set) => set.r >= maxReps) : sets.every((set) => set.r <= 1);
  if (!repsAtLimit) {
    candidates.push({ kind: 'reps', sets: sets.map((set) => ({ w: set.w, r: set.r + direction })) });
  }

  const nextWeight = heaviestWeight + direction * weightStep;
  if (!bodyweight && nextWeight > 0) {
    let reps = clamp(Math.round(targetLoad / (sets.length * nextWeight)), minReps, maxReps);
    // The load must move in the rated direction, even when rounding points the other way.
    const movesInDirection = () => direction * (sets.length * nextWeight * reps - load) > 0;
    while (!movesInDirection() && reps + direction >= minReps && reps + direction <= maxReps) reps += direction;
    if (movesInDirection()) candidates.push({ kind: 'weight', sets: sets.map(() => ({ w: nextWeight, r: reps })) });
  }

  if (!candidates.length) {
    return { sets: sets.map((set) => ({ ...set })), kind: 'same', targetChange, change: 0 };
  }

  const best = candidates.reduce((closest, candidate) =>
    Math.abs(progressValue(candidate.sets, { bodyweight }) - targetLoad) < Math.abs(progressValue(closest.sets, { bodyweight }) - targetLoad) ? candidate : closest,
  );
  return { ...best, targetChange, change: progressValue(best.sets, { bodyweight }) / load - 1 };
}
