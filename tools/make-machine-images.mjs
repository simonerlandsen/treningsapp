// Recolours Everkinetic exercise drawings for the dark theme.
// Run: node tools/make-machine-images.mjs <directory with everkinetic dist/svg files>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LINE_COLOR = '#e6edf7';

// Exercise id in the app → Everkinetic drawing id.
const EVERKINETIC_ID_BY_EXERCISE = {
  'chest-press': '0085',
  'incline-press': '0043',
  'pec-deck': '0048',
  'reverse-pec-deck': '0035',
  'lat-pulldown': '0093',
  'seated-row': '0025',
  'chest-supported-row': '0029',
  'shoulder-press': '0004',
  'lateral-raise': '0018',
  'biceps-curl': '0253',
  'triceps-cable': '0205',
  'triceps-station': '0171',
  'ab-crunch': '0288',
  'leg-press': '0127',
  'leg-extension': '0142',
  'leg-curl': '0119',
};

const sourceDirectory = process.argv[2];
const outputDirectory = new URL('../img/machines/', import.meta.url);
mkdirSync(outputDirectory, { recursive: true });

for (const [exerciseId, everkineticId] of Object.entries(EVERKINETIC_ID_BY_EXERCISE)) {
  for (const [position, suffix] of [['relaxation', 'start'], ['tension', 'end']]) {
    const svg = readFileSync(join(sourceDirectory, `${everkineticId}-${position}.svg`), 'utf8')
      // The white group is the paper background; only the lines are kept.
      .replace(/<g fill="#FFF">[\s\S]*?<\/g>/, '')
      .replaceAll('#333', LINE_COLOR)
      .replace(/ width="[^"]*" height="[^"]*"/, '');
    writeFileSync(new URL(`${exerciseId}-${suffix}.svg`, outputDirectory), svg);
  }
}
