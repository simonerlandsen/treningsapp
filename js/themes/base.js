// Plain implementations of the theme interface. A theme spreads this object and overrides what it styles.

const FACE_MOUTHS = {
  1: 'M-9 8Q0 0 9 8',
  2: 'M-9 7Q0 3 9 7',
  3: 'M-9 5H9',
  4: 'M-9 3Q0 9 9 3',
  5: 'M-10 2Q0 14 10 2Z',
};
const FACE_COLORS = { 1: '#ff4d5e', 2: '#ff9a3d', 3: '#ffd84d', 4: '#9be15d', 5: '#3dffa8' };

export const baseTheme = {
  mount() {},

  startButton() {
    return '<button class="start-button" data-action="start"><span class="start-label">START</span></button>';
  },

  restDial({ label }) {
    return `
      <div class="rest-dial" data-rest-dial>
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle class="rest-track" cx="110" cy="110" r="96"/>
          <circle class="rest-progress" data-timer-ring cx="110" cy="110" r="96" pathLength="1"/>
        </svg>
        <div class="rest-center">
          <span class="rest-time" data-timer-text></span>
          <span class="rest-label">${label}</span>
        </div>
      </div>`;
  },

  faceIcon(value) {
    return `
      <svg viewBox="-20 -20 40 40" aria-hidden="true">
        <circle class="face-outline" r="17"/><circle class="face-eye" cx="-6" cy="-4" r="2.2"/><circle class="face-eye" cx="6" cy="-4" r="2.2"/>
        <path class="face-mouth ${value === 5 ? 'filled' : ''}" d="${FACE_MOUTHS[value]}"/>
      </svg>`;
  },

  ratingColor(value) {
    return FACE_COLORS[value];
  },

  figureOverlay() {
    return '';
  },

  rollOptions: {},

  transition({ update }) {
    update();
  },

  enter() {},

  press() {},
};
