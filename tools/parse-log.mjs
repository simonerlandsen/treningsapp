// Converts log.md into js/seed.js. Run: node tools/parse-log.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const YEAR = 2026;
const MONTHS = { mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, des: 12 };

// Order matters: the first matching keyword wins.
const EXERCISE_KEYWORDS = [
  ['skrått', 'incline-press'],
  ['peck back (rygg)', 'reverse-pec-deck'],
  ['peck back', 'pec-deck'],
  ['chest supported', 'chest-supported-row'],
  ['pulley row', 'seated-row'],
  ['latteral', 'lateral-raise'],
  ['bryst', 'chest-press'],
  ['pull down', 'lat-pulldown'],
  ['leg curl', 'leg-curl'],
  ['leg extension', 'leg-extension'],
  ['beinpress', 'leg-press'],
  ['crossover', 'triceps-cable'],
  ['triceps station', 'triceps-station'],
  ['curling machine', 'biceps-curl'],
  ['biceps', 'biceps-curl'],
  ['skuldre', 'shoulder-press'],
  ['mage', 'ab-crunch'],
];

function findExerciseId(line) {
  const lower = line.toLowerCase();
  const match = EXERCISE_KEYWORDS.find(([keyword]) => lower.includes(keyword));
  return match ? match[1] : null;
}

function parseSets(text) {
  const compact = text.replace(/\([^)]*\)/g, '').replace(/[\s.]+/g, '').toLowerCase();
  const weightStart = compact.search(/\d+kg/);
  if (weightStart < 0) return null;
  const sets = [];
  let weight = null;
  for (const part of compact.slice(weightStart).split('+')) {
    let m;
    if ((m = part.match(/^(\d+)kgx?(\d+)(?:x(\d+))?$/))) {
      weight = Number(m[1]);
      for (let i = 0; i < Number(m[3] ?? 1); i++) sets.push({ w: weight, r: Number(m[2]) });
    } else if ((m = part.match(/^(\d+)x(\d+)$/))) {
      weight = Number(m[1]);
      sets.push({ w: weight, r: Number(m[2]) });
    } else if ((m = part.match(/^(\d+)$/)) && weight !== null) {
      sets.push({ w: weight, r: Number(m[1]) });
    } else {
      return null;
    }
  }
  // A light first set followed by heavier sets is a warm-up.
  const heaviest = Math.max(...sets.map((s) => s.w));
  if (sets.length > 3 && sets[0].w < heaviest * 0.6) sets.shift();
  return sets;
}

const entries = [];
const unparsed = [];
let date = null;
let order = 0;
for (const rawLine of readFileSync(new URL('../log.md', import.meta.url), 'utf8').split('\n')) {
  const line = rawLine.trim();
  const dateMatch = line.match(/^(\d{1,2})\.?\s+([a-zæøå]+)/i);
  if (dateMatch) {
    const month = MONTHS[dateMatch[2].toLowerCase().slice(0, 3)];
    if (month) {
      date = `${YEAR}-${String(month).padStart(2, '0')}-${dateMatch[1].padStart(2, '0')}`;
      order = 0;
      continue;
    }
  }
  const exerciseMatch = line.match(/^\d+\.\s+(.*)$/);
  if (!exerciseMatch || !date) continue;
  const exerciseId = findExerciseId(exerciseMatch[1]);
  const sets = exerciseId && parseSets(exerciseMatch[1]);
  if (!sets) {
    unparsed.push(`${date}: ${line}`);
    continue;
  }
  order += 1;
  const time = `${String(9 + order).padStart(2, '0')}:00:00`;
  entries.push({ exerciseId, date: `${date}T${time}`, sets });
}

writeFileSync(
  new URL('../js/seed.js', import.meta.url),
  `// Generated from log.md by tools/parse-log.mjs\nexport const SEED_ENTRIES = ${JSON.stringify(entries)};\n`,
);
console.log(`${entries.length} entries`);
if (unparsed.length) console.log('Skipped:\n' + unparsed.join('\n'));
