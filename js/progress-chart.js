import { progressValue } from './progression.js';

const WIDTH = 340;
const HEIGHT = 170;
const PLOT = { left: 40, right: 296, top: 24, bottom: 136 };
export const PLOT_WIDTH_FRACTION = (PLOT.right - PLOT.left) / WIDTH;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

let chartCount = 0;

const formatKilograms = (value) =>
  value >= 1000 ? `${(value / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 2 })}k` : String(Math.round(value));

function shortDate(dateString) {
  const [, month, day] = dateString.slice(0, 10).split('-').map(Number);
  return `${day}. ${MONTHS[month - 1]}`;
}

/** Three or four round ticks that cover the values. */
function niceTicks(values) {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= Math.max(10, min * 0.1);
    max += Math.max(10, max * 0.1);
  }
  const rawStep = (max - min) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rawStep);
  const ticks = [];
  for (let tick = Math.floor(min / step) * step; tick <= Math.ceil(max / step) * step + step / 2; tick += step) ticks.push(tick);
  return ticks;
}

/**
 * Line chart of total load (kg × reps), or total reps for a bodyweight exercise, for the given entries, oldest first.
 * Animates in after delaySeconds unless animate is false. scaleEntries sets the y-axis range,
 * so the axis stays still while the window moves through a longer history.
 */
export function progressChart(entries, { delaySeconds = 0, animate = true, today = '', scaleEntries = entries, bodyweight = false } = {}) {
  const loads = entries.map((entry) => progressValue(entry.sets, { bodyweight }));
  const ticks = niceTicks(scaleEntries.map((entry) => progressValue(entry.sets, { bodyweight })));
  const unit = bodyweight ? 'reps' : 'kg';
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const x = (index) =>
    entries.length === 1 ? (PLOT.left + PLOT.right) / 2 : PLOT.left + (index / (entries.length - 1)) * (PLOT.right - PLOT.left);
  const y = (value) => PLOT.bottom - ((value - yMin) / (yMax - yMin)) * (PLOT.bottom - PLOT.top);
  const points = loads.map((load, index) => [x(index), y(load)]);
  const linePath = points.map(([px, py], index) => `${index ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
  const areaPath = `${linePath}L${points.at(-1)[0].toFixed(1)} ${PLOT.bottom}L${points[0][0].toFixed(1)} ${PLOT.bottom}Z`;
  const lineDuration = 0.9;
  const dotDelay = (index) => delaySeconds + (entries.length === 1 ? 0 : (index / (entries.length - 1)) * lineDuration);
  const [lastX, lastY] = points.at(-1);

  const grid = ticks.map((tick) => `
    <line class="chart-grid" x1="${PLOT.left}" x2="${PLOT.right}" y1="${y(tick)}" y2="${y(tick)}"/>
    <text class="chart-tick" x="${PLOT.left - 8}" y="${y(tick) + 4}" text-anchor="end">${formatKilograms(tick)}</text>`).join('');

  const isToday = (entry) => today && entry.date.startsWith(today);
  const dateLabel = (entry) => (isToday(entry) ? 'I dag' : shortDate(entry.date));
  // Every other date when the labels would crowd, always keeping the newest.
  const labelEvery = entries.length > 6 ? 2 : 1;
  const xLabels = entries.map((entry, index) => {
    const fromNewest = entries.length - 1 - index;
    if (fromNewest % labelEvery) return '';
    return `
    <text class="chart-tick ${isToday(entry) ? 'today' : ''}" x="${x(index)}" y="${HEIGHT - 12}" text-anchor="middle">${dateLabel(entry)}</text>`;
  }).join('');

  const dots = points.map(([px, py], index) => `
    <circle class="chart-dot ${index === points.length - 1 ? 'latest' : ''}" cx="${px}" cy="${py}" r="${index === points.length - 1 ? 6 : 4}" style="animation-delay:${dotDelay(index)}s"/>`).join('');

  // Hit targets larger than the dots; tapping shows the tooltip.
  const hitTargets = entries.map((entry, index) => `
    <circle class="chart-hit" cx="${points[index][0]}" cy="${points[index][1]}" r="22" data-action="chart-point" data-index="${index}"/>`).join('');

  const tooltips = JSON.stringify(entries.map((entry, index) => ({
    x: points[index][0] / WIDTH,
    y: points[index][1] / HEIGHT,
    date: dateLabel(entry),
    load: Math.round(loads[index]),
    unit,
    sets: entry.sets,
  })));

  chartCount += 1;
  const areaFillId = `chart-area-fill-${chartCount}`;
  const lineGradientId = `chart-line-gradient-${chartCount}`;

  // .chart-reveal is hidden unless a theme uses it to uncover the chart from left to right.
  // A theme may stroke the line with var(--chart-line-gradient), which runs from oldest to newest.
  return `
    <div class="chart ${animate ? '' : 'static'}" data-tooltips='${tooltips}' style="--chart-line-gradient:url(#${lineGradientId})">
      <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${bodyweight ? 'Totalt antall reps' : 'Total belastning'} de siste ${entries.length} gangene">
        <defs><linearGradient id="${areaFillId}" x1="0" y1="0" x2="0" y2="1">
          <stop class="chart-area-top" offset="0"/><stop class="chart-area-bottom" offset="1"/>
        </linearGradient><linearGradient id="${lineGradientId}" gradientUnits="userSpaceOnUse" x1="${PLOT.left}" y1="0" x2="${PLOT.right}" y2="0">
          <stop class="chart-line-start" offset="0"/><stop class="chart-line-end" offset="1"/>
        </linearGradient></defs>
        <text class="chart-tick" x="0" y="8">${bodyweight ? 'reps totalt' : 'kg × reps'}</text>
        ${grid}
        <line class="chart-crosshair" x1="0" x2="0" y1="${PLOT.top}" y2="${PLOT.bottom}" hidden/>
        <path class="chart-area" d="${areaPath}" fill="url(#${areaFillId})" style="animation-delay:${delaySeconds + lineDuration * 0.6}s"/>
        <path class="chart-line" d="${linePath}" pathLength="1" style="animation-delay:${delaySeconds}s;animation-duration:${lineDuration}s"/>
        ${dots}
        <text class="chart-end-label" x="${lastX + 11}" y="${lastY + 4}" style="animation-delay:${delaySeconds + lineDuration}s">${formatKilograms(loads.at(-1))}</text>
        ${xLabels}
        ${hitTargets}
      </svg>
      ${animate ? `<div class="chart-reveal" style="--reveal-delay:${delaySeconds}s; --reveal-duration:${lineDuration * 1.2}s"></div>` : ''}
      <div class="chart-tooltip" hidden></div>
      <div class="visually-hidden">
        <table>
          <tr><th>Dato</th><th>Sett</th><th>${bodyweight ? 'Reps totalt' : 'Total belastning'}</th></tr>
          ${entries.map((entry, index) => `<tr><td>${shortDate(entry.date)}</td><td>${entry.sets.map((set) => (bodyweight ? `${set.r} reps` : `${set.w} kg × ${set.r}`)).join(', ')}</td><td>${Math.round(loads[index])} ${unit}</td></tr>`).join('')}
        </table>
      </div>
    </div>`;
}
