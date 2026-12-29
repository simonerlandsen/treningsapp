// Recolours Everkinetic exercise drawings for the dark theme.
// Run: node tools/make-machine-images.mjs <directory with everkinetic dist/svg files>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LINE_COLOR = '#e6edf7';

// A resistance band in the assisted variants, in the drawing's own coordinates.
// lines: the band. halo: the part in front of the body; the drawing is hidden along it, so the band stands out.
const BAND_BEHIND_BACK_VIEW_PULL_UP = {
  relaxation: { lines: 'M85 73V35Q85 27 92 27Q99 27 99 32V72M84 206V229M93 206V228M76 239Q86 252 98 241' },
  tension: { lines: 'M84 142V160M93 142V160M75 172Q86 184 98 175' },
};

/** A band looped over the bar at barY, hanging in front of the body, with the shins resting in its loop. */
function frontBand(centerX, barY, shinY, loopY) {
  const strands = `M${centerX - 9} ${shinY}L${centerX - 2.5} ${barY}Q${centerX - 2.5} ${barY - 6} ${centerX} ${barY - 6}` +
    `Q${centerX + 2.5} ${barY - 6} ${centerX + 2.5} ${barY}L${centerX + 9} ${shinY}`;
  const loop = `Q${centerX + 10} ${loopY} ${centerX} ${loopY}Q${centerX - 10} ${loopY} ${centerX - 9} ${shinY}`;
  return { halo: strands, lines: strands + loop };
}

const BAND_IN_FRONT_FRONT_VIEW_CHIN_UP = {
  relaxation: frontBand(100, 40, 238, 256),
  tension: frontBand(100, 40, 188, 206),
};

// Exercise id in the app → Everkinetic drawing id, and a band for the assisted variants.
const DRAWINGS_BY_EXERCISE = {
  'chest-press': { everkineticId: '0085' },
  'incline-press': { everkineticId: '0043' },
  'pec-deck': { everkineticId: '0048' },
  'reverse-pec-deck': { everkineticId: '0035' },
  'lat-pulldown': { everkineticId: '0093' },
  'seated-row': { everkineticId: '0025' },
  'chest-supported-row': { everkineticId: '0029' },
  'shoulder-press': { everkineticId: '0004' },
  'lateral-raise': { everkineticId: '0018' },
  'biceps-curl': { everkineticId: '0253' },
  'triceps-cable': { everkineticId: '0205' },
  'triceps-station': { everkineticId: '0171' },
  'ab-crunch': { everkineticId: '0288' },
  'leg-press': { everkineticId: '0127' },
  'leg-extension': { everkineticId: '0142' },
  'leg-curl': { everkineticId: '0119' },
  'sit-up': { everkineticId: '0289' },
  'push-up': { everkineticId: '0077' },
  'pull-up': { everkineticId: '0087' },
  'chin-up': { everkineticId: '0091' },
  'assisted-pull-up': { everkineticId: '0087', bands: BAND_BEHIND_BACK_VIEW_PULL_UP },
  'assisted-chin-up': { everkineticId: '0091', bands: BAND_IN_FRONT_FRONT_VIEW_CHIN_UP },
  'dumbbell-curl': { everkineticId: '0224' },
};

function drawBand(svg, band) {
  const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  let drawing = svg;
  if (band.halo) {
    const mask = `<defs><mask id="band-halo" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">` +
      `<rect width="${width}" height="${height}" fill="#fff"/>` +
      `<path d="${band.halo}" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></mask></defs>`;
    drawing = drawing.replace(/(<svg[^>]*>)([\s\S]*)<\/svg>/, `$1${mask}<g mask="url(#band-halo)">$2</g></svg>`);
  }
  const lines = `<path d="${band.lines}" fill="none" stroke="${LINE_COLOR}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  return drawing.replace('</svg>', `${lines}</svg>`);
}

const sourceDirectory = process.argv[2];
const outputDirectory = new URL('../img/machines/', import.meta.url);
mkdirSync(outputDirectory, { recursive: true });

for (const [exerciseId, { everkineticId, bands }] of Object.entries(DRAWINGS_BY_EXERCISE)) {
  for (const [position, suffix] of [['relaxation', 'start'], ['tension', 'end']]) {
    let svg = readFileSync(join(sourceDirectory, `${everkineticId}-${position}.svg`), 'utf8')
      // The white group is the paper background; only the lines are kept.
      .replace(/<g fill="#FFF">[\s\S]*?<\/g>/, '')
      .replaceAll('#333', LINE_COLOR)
      .replace(/ width="[^"]*" height="[^"]*"/, '');
    if (bands) svg = drawBand(svg, bands[position]);
    writeFileSync(new URL(`${exerciseId}-${suffix}.svg`, outputDirectory), svg);
  }
}
