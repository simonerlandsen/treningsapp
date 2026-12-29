// The theme the device showed last, for the user chooser. Each user's own theme is in their settings.
const THEME_KEY = 'treningsapp.theme.v1';

export const THEMES = {
  holo: {
    label: 'Holo',
    description: 'Hologram med tynne linjer, roterende ringer og skanning.',
    swatches: ['#02080c', '#38f6ff', '#ff3d6e', '#ffc21a'],
    themeColor: '#02080c',
    body: {
      background: 0x02080c,
      accent: 0x38f6ff,
      rimLights: [0x38f6ff, 0x2f6bff],
      restingMuscle: 0x7f939c,
      contextTissue: 0x9db0b7,
      primary: 0xff3d6e,
      secondary: 0xffc21a,
      bloom: 0.62,
    },
  },
  aurora: {
    label: 'Aurora',
    description: 'Frostet glass over et nordlys som beveger seg sakte.',
    swatches: ['#070b1f', '#4cf2c9', '#a77bff', '#ff7ac6'],
    themeColor: '#070b1f',
    body: {
      background: 0x1c1f3a,
      accent: 0x9fe9ff,
      rimLights: [0x4cf2c9, 0xa77bff],
      restingMuscle: 0xc3cbe4,
      contextTissue: 0xd4d9ea,
      primary: 0xff3d8b,
      secondary: 0x4cf2c9,
      bloom: 0.5,
      stage: false,
    },
  },
};
export const DEFAULT_THEME = 'holo';

export function currentTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored in THEMES ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(name) {
  try {
    localStorage.setItem(THEME_KEY, name);
  } catch {
    // Blocked storage: the theme applies until the next reload.
  }
}

export function applyTheme(name = currentTheme()) {
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[name].themeColor);
}
