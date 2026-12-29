// Draws the hand gripper for Kraftgrep, open (start) and squeezed (end), in the line style of the other drawings.
// Run: node tools/make-hand-grip-images.mjs
import { writeFileSync } from 'node:fs';
const LINE = '#e6edf7';
const WIDTH = 200, HEIGHT = 260;
const interpolate = (from, to, fraction) => from + (to - from) * fraction;
function drawing({ spread }) {
  const spring = { x: 100, y: 46 };
  // Handle centre lines: from the spring legs down to the handle ends.
  const left = { top: [86, 72], bottom: [100 - spread, 216] };
  const right = { top: [114, 72], bottom: [100 + spread, 216] };
  const xOnHandle = (handle, y) => interpolate(handle.top[0], handle.bottom[0], (y - handle.top[1]) / (handle.bottom[1] - handle.top[1]));
  const handleWidth = 14;
  const fingerYs = [140, 160, 180, 199];
  const fingerHeight = 18;
  const fingers = fingerYs.map((y, fingerIndex) => {
    const x1 = xOnHandle(left, y) - 6;
    const x2 = xOnHandle(right, y) + handleWidth / 2 + 7 - fingerIndex * 1.5;
    return { y, x1, x2 };
  });
  const capsule = (x1, x2, y, h) => `M${x1} ${y - h / 2}H${x2 - h / 2}A${h / 2} ${h / 2} 0 0 1 ${x2 - h / 2} ${y + h / 2}H${x1}`;
  const palmRight = xOnHandle(left, 170) + 4;
  const palm = `M${palmRight} 126C${palmRight - 16} 120 ${palmRight - 40} 124 ${palmRight - 46} 146C${palmRight - 52} 168 ${palmRight - 48} 196 ${palmRight - 36} 210C${palmRight - 26} 220 ${palmRight - 8} 218 ${palmRight} 210`;
  // A fist's thumb lies across the index finger.
  const thumbEnd = xOnHandle(right, 128) - 4;
  const thumb = `M${palmRight - 40} 136C${palmRight - 34} 122 ${palmRight - 10} 120 ${thumbEnd - 8} 121A8 8 0 0 1 ${thumbEnd - 6} 137C${palmRight - 4} 138 ${palmRight - 24} 142 ${palmRight - 36} 148`;
  const forearm = `M${palmRight - 44} 200L${palmRight - 58} ${HEIGHT}M${palmRight - 8} 216L${palmRight - 16} ${HEIGHT}`;
  const handlePath = (handle) => `M${handle.top[0]} ${handle.top[1]}L${handle.bottom[0]} ${handle.bottom[1]}`;
  // The hand covers the handles: a mask hides the handle lines under the palm, thumb and fingers.
  const handArea = `${palm}Z ${thumb}Z ${fingers.map((finger) => capsule(finger.x1, finger.x2, finger.y, fingerHeight) + 'Z').join(' ')}`;
  const knurls = [left, right].flatMap((handle) => [100, 116].map((y) => { const x = xOnHandle(handle, y); return `M${x - 4} ${y + 3}L${x + 4} ${y - 3}`; })).join('');
  const coil = `M${spring.x - 9} ${spring.y + 15}C${spring.x - 22} ${spring.y + 6} ${spring.x - 18} ${spring.y - 16} ${spring.x} ${spring.y - 16}C${spring.x + 18} ${spring.y - 16} ${spring.x + 22} ${spring.y + 6} ${spring.x + 9} ${spring.y + 15}`
    + `M${spring.x - 12} ${spring.y + 4}C${spring.x - 12} ${spring.y - 8} ${spring.x + 12} ${spring.y - 8} ${spring.x + 12} ${spring.y + 4}`
    + `M${spring.x - 6} ${spring.y - 13}L${spring.x - 3} ${spring.y - 5}M${spring.x + 1} ${spring.y - 15}L${spring.x + 3} ${spring.y - 7}M${spring.x + 8} ${spring.y - 12}L${spring.x + 8} ${spring.y - 4}`
    + `M${spring.x - 9} ${spring.y + 15}L${left.top[0]} ${left.top[1]}M${spring.x + 9} ${spring.y + 15}L${right.top[0]} ${right.top[1]}`;
  const stroke = `fill="none" stroke="${LINE}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;
  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
<defs>
<mask id="handles" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}">
<path d="${handlePath(left)}${handlePath(right)}" stroke="#fff" stroke-width="${handleWidth + 3}" stroke-linecap="round"/>
<path d="${handlePath(left)}${handlePath(right)}" stroke="#000" stroke-width="${handleWidth - 2}" stroke-linecap="round"/>
<path d="${knurls}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
<path d="${handArea}" fill="#000" stroke="#000" stroke-width="3"/>
</mask>
<mask id="fingers" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}">
<rect width="${WIDTH}" height="${HEIGHT}" fill="#fff"/>
<path d="${palm}Z ${thumb}Z" fill="#000" stroke="#000" stroke-width="3"/>
</mask>
</defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="${LINE}" mask="url(#handles)"/>
<path d="${coil}" ${stroke}/>
<g mask="url(#fingers)">${fingers.map((finger) => `<path d="${capsule(finger.x1, finger.x2, finger.y, fingerHeight)}" ${stroke}/><path d="M${finger.x2 - 12} ${finger.y - 4}q3 4 0 8" fill="none" stroke="${LINE}" stroke-width="1.8" stroke-linecap="round"/>`).join('')}</g>
<path d="${palm}" ${stroke}/>
<path d="${thumb}" ${stroke}/>
<path d="${forearm}" ${stroke}/>
</svg>
`;
}
const outputDirectory = new URL('../img/machines/', import.meta.url);
const roundNumbers = (svg) => svg.replace(/\d+\.\d+/g, (number) => String(Math.round(Number(number) * 10) / 10));
writeFileSync(new URL('hand-grip-start.svg', outputDirectory), roundNumbers(drawing({ spread: 46 })));
writeFileSync(new URL('hand-grip-end.svg', outputDirectory), roundNumbers(drawing({ spread: 15 })));
