import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Colours are hex numbers. The tone mapping darkens the background, so it is set lighter than the page behind it.
const DEFAULT_COLORS = {
  background: 0x05060a,
  accent: 0x3ee8ff,
  rimLights: [0x3ee8ff, 0xb96bff],
  restingMuscle: 0xd8d2cc,
  contextTissue: 0xe4e0dc,
  primary: 0xe8101c,
  secondary: 0xffc21a,
  bloom: 0.45,
  stage: true,
  particles: true,
};
let colors, RIM, RESTING_MUSCLE, CONTEXT_TISSUE, PRIMARY_HOT, SECONDARY_HOT;
const PARTICLE_HEIGHT = 7;
const DRAG_RADIANS_PER_PIXEL = 0.022;
const SPIN_FRICTION = 2.5;
const IDLE_SECONDS = 2.5;
const BACK_MUSCLES = new Set(['rearDelts', 'traps', 'upperBack', 'lats', 'lowerBack', 'glutes', 'hamstrings', 'calves', 'triceps']);

// App muscle id → region nodes in models/muscles.glb.
const MODEL_REGIONS_BY_MUSCLE = {
  chest: ['pec_major_upper', 'pec_major_lower'],
  frontDelts: ['anterior_delt'],
  sideDelts: ['lateral_delt'],
  rearDelts: ['posterior_delt'],
  traps: ['upper_traps', 'mid_traps', 'lower_traps'],
  upperBack: ['rhomboids', 'mid_traps', 'teres_major'],
  lats: ['upper_lats', 'lower_lats', 'teres_major'],
  lowerBack: ['erector_spinae'],
  biceps: ['biceps', 'brachialis'],
  triceps: ['triceps_lateral', 'triceps_long', 'triceps_medial'],
  forearms: ['forearm_flexors', 'forearm_extensors', 'brachioradialis'],
  abs: ['rectus_abdominis'],
  obliques: ['obliques', 'serratus_anterior'],
  glutes: ['glute_max', 'glute_med'],
  quads: ['rectus_femoris', 'vastus_group'],
  hamstrings: ['lateral_hamstrings', 'medial_hamstrings'],
  calves: ['gastrocnemius', 'soleus'],
};
const CONTEXT_NODES = new Set(['body_context', 'context_bone', 'context_tendon', 'context_skin']);

function loadFigure(onLoad) {
  new GLTFLoader().load('models/muscles.glb', (gltf) => {
    const figure = gltf.scene;
    figure.position.y = 0.9;
    const materialsByRegion = new Map();

    for (const node of [...figure.children]) {
      const isContext = CONTEXT_NODES.has(node.name);
      const material = new THREE.MeshStandardMaterial({
        color: isContext ? CONTEXT_TISSUE : RESTING_MUSCLE,
        roughness: isContext ? 0.75 : 0.55,
        metalness: 0,
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: node.name === 'context_skin',
        depthWrite: node.name !== 'context_skin',
        emissive: new THREE.Color(0x000000),
      });
      node.traverse((child) => {
        if (child.isMesh) child.material = material;
      });
      if (!isContext) materialsByRegion.set(node.name, material);
    }
    onLoad(figure, materialsByRegion);
  });
}

function buildStage() {
  const stage = new THREE.Group();
  const ringMaterial = (opacity) =>
    new THREE.MeshBasicMaterial({ color: RIM, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const rings = [
    [0.42, 0.432, 0.9],
    [0.55, 0.553, 0.45],
    [0.7, 0.702, 0.25],
  ].map(([inner, outer, opacity]) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128), ringMaterial(opacity));
    ring.rotation.x = -Math.PI / 2;
    stage.add(ring);
    return ring;
  });
  const dashes = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.5, 64, 1, 0, Math.PI * 1.4), ringMaterial(0.35));
  dashes.rotation.x = -Math.PI / 2;
  stage.add(dashes);

  // Tall enough to reach the top of the screen when the figure only fills the bottom part.
  const particleCount = 700;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions.set([(Math.random() - 0.5) * 4.4, Math.random() * PARTICLE_HEIGHT, -2 + Math.random() * 3], i * 3);
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({ color: RIM, size: 0.01, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  stage.add(particles);

  return {
    stage,
    animate(time, delta) {
      dashes.rotation.z = time * 0.4;
      rings[1].scale.setScalar(1 + Math.sin(time * 1.5) * 0.02);
      const array = particleGeometry.attributes.position.array;
      for (let i = 1; i < array.length; i += 3) array[i] = (array[i] + delta * 0.12) % PARTICLE_HEIGHT;
      particleGeometry.attributes.position.needsUpdate = true;
    },
  };
}

// The lights stay fixed while the figure turns, so the rim light sweeps over the body.
function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xc8dcff, 0x1a1410, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(1.2, 2.6, 2.4);
  const fill = new THREE.DirectionalLight(0xffe8d6, 0.6);
  fill.position.set(-2, 1, 1.5);
  const leftRim = new THREE.DirectionalLight(colors.rimLights[0], 3);
  leftRim.position.set(-2.2, 1.8, -2.4);
  const rightRim = new THREE.DirectionalLight(colors.rimLights[1], 2.2);
  rightRim.position.set(2.2, 1.2, -2.2);
  scene.add(key, fill, leftRim, rightRim);
}

/** themeColors: any keys of DEFAULT_COLORS. Create one view per page. */
export function createBodyView(themeColors = {}) {
  colors = { ...DEFAULT_COLORS, ...themeColors };
  RIM = new THREE.Color(colors.accent);
  RESTING_MUSCLE = new THREE.Color(colors.restingMuscle);
  CONTEXT_TISSUE = new THREE.Color(colors.contextTissue);
  PRIMARY_HOT = new THREE.Color(colors.primary);
  SECONDARY_HOT = new THREE.Color(colors.secondary);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.className = 'body-canvas';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(colors.background);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  addLights(scene);

  const { stage, animate: animateStage } = buildStage();
  const pivot = new THREE.Group();
  scene.add(pivot);
  if (colors.stage) scene.add(stage);
  stage.children.at(-1).visible = colors.particles;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), colors.bloom, 0.35, 0.82));
  composer.addPass(new OutputPass());

  let materialsByRegion = new Map();
  let regionTargets = new Map();
  loadFigure((figure, materials) => {
    pivot.add(figure);
    materialsByRegion = materials;
  });

  let mode = 'heatmap';
  let baseYaw = 0;
  // Rotation added by the finger, and the spin it keeps after a flick (radians per second).
  let manualYaw = 0;
  let spinVelocity = 0;
  let dragging = false;
  let lastInteraction = -Infinity;
  let container = null;
  let frameElement = null;
  let frameRequest = null;
  const clock = new THREE.Clock();
  const targetColor = new THREE.Color();

  function setMuscleTargets(targetsByMuscle) {
    regionTargets = new Map();
    for (const [muscle, target] of Object.entries(targetsByMuscle)) {
      for (const region of MODEL_REGIONS_BY_MUSCLE[muscle] ?? []) {
        const existing = regionTargets.get(region);
        if (!existing || target.heat > existing.heat) regionTargets.set(region, target);
      }
    }
  }

  // The canvas fills the container, and the figure is framed inside frameElement.
  function resize() {
    if (!container) return;
    const canvasRect = container.getBoundingClientRect();
    const frameRect = frameElement.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height || !frameRect.width || !frameRect.height) return;
    renderer.setSize(canvasRect.width, canvasRect.height, false);
    composer.setSize(canvasRect.width, canvasRect.height);
    camera.aspect = frameRect.width / frameRect.height;
    // Fit 1.92 m of height, or 0.9 m of width on narrow frames.
    const halfFieldOfView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(0.96 / halfFieldOfView, 0.45 / (halfFieldOfView * camera.aspect));
    camera.position.set(0, 1.0, distance);
    camera.lookAt(0, 0.9, 0);
    if (frameElement === container) camera.clearViewOffset();
    else {
      camera.setViewOffset(
        frameRect.width,
        frameRect.height,
        canvasRect.left - frameRect.left,
        canvasRect.top - frameRect.top,
        canvasRect.width,
        canvasRect.height,
      );
    }
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  window.addEventListener('resize', resize);

  function frame() {
    frameRequest = requestAnimationFrame(frame);
    const delta = Math.min(clock.getDelta(), 0.1);
    const time = clock.elapsedTime;
    const blend = Math.min(1, delta * 4);

    for (const [region, material] of materialsByRegion) {
      const target = regionTargets.get(region);
      const heat = target?.heat ?? 0;
      const hot = target?.hot ?? PRIMARY_HOT;
      const pulse = target?.pulse ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
      material.color.lerp(targetColor.copy(RESTING_MUSCLE).lerp(hot, heat), blend);
      material.emissive.lerp(targetColor.copy(hot).multiplyScalar(heat * 0.35 * pulse), blend);
    }

    if (!dragging && spinVelocity) {
      manualYaw += spinVelocity * delta;
      spinVelocity *= Math.exp(-SPIN_FRICTION * delta);
      if (Math.abs(spinVelocity) < 0.05) spinVelocity = 0;
      lastInteraction = time;
    }
    if (!dragging && time - lastInteraction > IDLE_SECONDS) {
      if (mode === 'heatmap') baseYaw += delta * 0.35;
      else {
        // Turn back to the side that shows the muscles, without unwinding whole turns.
        const wrappedYaw = Math.atan2(Math.sin(manualYaw), Math.cos(manualYaw));
        pivot.rotation.y += wrappedYaw - manualYaw;
        manualYaw = wrappedYaw * (1 - Math.min(1, delta * 1.5));
      }
    }
    const sway = mode === 'highlight' ? Math.sin(time * 0.5) * 0.45 : 0;
    const targetYaw = baseYaw + sway + manualYaw;
    // Follow the finger exactly; ease only the automatic turns.
    if (dragging || spinVelocity) pivot.rotation.y = targetYaw;
    else pivot.rotation.y += (targetYaw - pivot.rotation.y) * Math.min(1, delta * 3);

    animateStage(time, delta);
    composer.render(delta);
  }

  let lastPointerX = 0;
  let lastPointerTime = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    spinVelocity = 0;
    lastPointerX = event.clientX;
    lastPointerTime = performance.now();
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const now = performance.now();
    const yawChange = (event.clientX - lastPointerX) * DRAG_RADIANS_PER_PIXEL;
    manualYaw += yawChange;
    const seconds = Math.max(0.008, (now - lastPointerTime) / 1000);
    spinVelocity = spinVelocity * 0.5 + (yawChange / seconds) * 0.5;
    lastPointerX = event.clientX;
    lastPointerTime = now;
    lastInteraction = clock.elapsedTime;
  });
  const endDrag = () => {
    dragging = false;
    // A finger that stopped before lifting should not fling the figure.
    if (performance.now() - lastPointerTime > 80) spinVelocity = 0;
    lastInteraction = clock.elapsedTime;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  return {
    mount(element, frameTarget = element) {
      if (container !== element || frameElement !== frameTarget) {
        resizeObserver.disconnect();
        container = element;
        frameElement = frameTarget;
        element.appendChild(canvas);
        resizeObserver.observe(element);
        resizeObserver.observe(frameTarget);
      }
      resize();
      if (frameRequest === null) {
        clock.getDelta();
        frame();
      }
    },
    stop() {
      if (frameRequest !== null) cancelAnimationFrame(frameRequest);
      frameRequest = null;
    },
    // A still 2D copy of the figure. It renders first, because WebGL clears its buffer after each frame is shown.
    snapshot() {
      const copy = document.createElement('canvas');
      copy.className = canvas.className;
      copy.width = canvas.width;
      copy.height = canvas.height;
      if (canvas.width && canvas.height) {
        composer.render(0);
        copy.getContext('2d').drawImage(canvas, 0, 0);
      }
      return copy;
    },
    highlight(primary, secondary) {
      mode = 'highlight';
      setMuscleTargets({
        ...Object.fromEntries(secondary.map((name) => [name, { heat: 0.85, hot: SECONDARY_HOT, pulse: false }])),
        ...Object.fromEntries(primary.map((name) => [name, { heat: 1, hot: PRIMARY_HOT, pulse: true }])),
      });
      const backCount = primary.filter((name) => BACK_MUSCLES.has(name)).length;
      const facesBack = backCount * 2 > primary.length;
      const onlySides = primary.every((name) => name === 'sideDelts');
      const yaw = onlySides ? 0.9 : facesBack ? Math.PI : 0;
      // Turn the shortest way to the new side.
      baseYaw += Math.atan2(Math.sin(yaw - baseYaw), Math.cos(yaw - baseYaw));
    },
    heatmap(heatByMuscle) {
      mode = 'heatmap';
      setMuscleTargets(Object.fromEntries(Object.entries(heatByMuscle).map(([name, heat]) => [
        name,
        { heat: 0.35 + heat * 0.65, hot: SECONDARY_HOT.clone().lerp(PRIMARY_HOT, heat), pulse: false },
      ])));
    },
  };
}
