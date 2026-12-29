const CACHE = 'treningsapp-v20';
const NETWORK_TIMEOUT_MS = 3000;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/theme-holo.css',
  'css/theme-aurora.css',
  'fonts/chakra-petch-400.woff2',
  'fonts/chakra-petch-500.woff2',
  'fonts/chakra-petch-600.woff2',
  'fonts/chakra-petch-700.woff2',
  'fonts/jetbrains-mono.woff2',
  'fonts/plus-jakarta-sans.woff2',
  'js/app.js',
  'js/body3d.js',
  'js/exercises.js',
  'js/illustrations.js',
  'js/motion.js',
  'js/progress-chart.js',
  'js/progression.js',
  'js/seed.js',
  'js/store.js',
  'js/theme.js',
  'js/themes/aurora.js',
  'js/themes/base.js',
  'js/themes/holo.js',
  'js/themes/index.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'models/muscles.glb',
  'img/machines/chest-press-start.svg',
  'img/machines/chest-press-end.svg',
  'img/machines/incline-press-start.svg',
  'img/machines/incline-press-end.svg',
  'img/machines/pec-deck-start.svg',
  'img/machines/pec-deck-end.svg',
  'img/machines/reverse-pec-deck-start.svg',
  'img/machines/reverse-pec-deck-end.svg',
  'img/machines/lat-pulldown-start.svg',
  'img/machines/lat-pulldown-end.svg',
  'img/machines/seated-row-start.svg',
  'img/machines/seated-row-end.svg',
  'img/machines/chest-supported-row-start.svg',
  'img/machines/chest-supported-row-end.svg',
  'img/machines/shoulder-press-start.svg',
  'img/machines/shoulder-press-end.svg',
  'img/machines/lateral-raise-start.svg',
  'img/machines/lateral-raise-end.svg',
  'img/machines/biceps-curl-start.svg',
  'img/machines/biceps-curl-end.svg',
  'img/machines/triceps-cable-start.svg',
  'img/machines/triceps-cable-end.svg',
  'img/machines/triceps-station-start.svg',
  'img/machines/triceps-station-end.svg',
  'img/machines/ab-crunch-start.svg',
  'img/machines/ab-crunch-end.svg',
  'img/machines/leg-press-start.svg',
  'img/machines/leg-press-end.svg',
  'img/machines/leg-extension-start.svg',
  'img/machines/leg-extension-end.svg',
  'img/machines/leg-curl-start.svg',
  'img/machines/leg-curl-end.svg',
  'img/machines/sit-up-start.svg',
  'img/machines/sit-up-end.svg',
  'img/machines/push-up-start.svg',
  'img/machines/push-up-end.svg',
  'img/machines/pull-up-start.svg',
  'img/machines/pull-up-end.svg',
  'img/machines/chin-up-start.svg',
  'img/machines/chin-up-end.svg',
  'img/machines/assisted-pull-up-start.svg',
  'img/machines/assisted-pull-up-end.svg',
  'img/machines/assisted-chin-up-start.svg',
  'img/machines/assisted-chin-up-end.svg',
  'img/machines/dumbbell-curl-start.svg',
  'img/machines/dumbbell-curl-end.svg',
  'img/machines/hand-grip-start.svg',
  'img/machines/hand-grip-end.svg',
  'vendor/three/three.module.min.js',
  'vendor/three/addons/loaders/GLTFLoader.js',
  'vendor/three/addons/postprocessing/EffectComposer.js',
  'vendor/three/addons/postprocessing/MaskPass.js',
  'vendor/three/addons/postprocessing/OutputPass.js',
  'vendor/three/addons/postprocessing/Pass.js',
  'vendor/three/addons/postprocessing/RenderPass.js',
  'vendor/three/addons/postprocessing/ShaderPass.js',
  'vendor/three/addons/postprocessing/UnrealBloomPass.js',
  'vendor/three/addons/shaders/CopyShader.js',
  'vendor/three/addons/shaders/LuminosityHighPassShader.js',
  'vendor/three/addons/shaders/OutputShader.js',
  'vendor/three/addons/utils/BufferGeometryUtils.js',
];

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's HTTP cache, so the offline copy never mixes old and new files.
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Network first, so a new version shows on the next load; the cached copy when offline or slow.
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS)),
    ]);
    if (response.ok && new URL(request.url).origin === self.location.origin) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(networkFirst(event.request));
});
