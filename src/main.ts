import './style.css';
import { SoundEngine } from './audio';
import { COPY, detectInitialLang } from './i18n';
import { WorldRenderer } from './renderer';
import type { Lang, ToolMode } from './types';
import { World2D } from './world';

const canvas = document.getElementById('world') as HTMLCanvasElement;
const appRoot = document.getElementById('app') as HTMLElement;

const statusDot = document.getElementById('status-dot') as HTMLElement;
const dimReadout = document.getElementById('dim-readout') as HTMLElement;
const bodyCountEl = document.getElementById('body-count') as HTMLElement;
const gravityLabel = document.getElementById('gravity-label') as HTMLElement;
const viewLabel = document.getElementById('view-label') as HTMLElement;
const flattenBtn = document.getElementById('btn-flatten') as HTMLButtonElement;
const soundBtn = document.getElementById('btn-sound') as HTMLButtonElement;
const soundIcon = document.getElementById('sound-icon') as HTMLElement;
const langLabel = document.getElementById('lang-label') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const hintEl = document.getElementById('tool-hint') as HTMLElement;
const dockButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.dock-btn'));

const sound = new SoundEngine();
let toastTimeout: number | undefined;

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimeout) window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2600);
}

const initialLang: Lang = detectInitialLang();
const renderer = new WorldRenderer(canvas);

const world = new World2D(
  sound,
  {
    onToast: showToast,
    onStateChange: syncUI,
  },
  initialLang
);

function syncUI() {
  const copy = COPY[world.lang];
  appRoot.setAttribute('data-view', world.viewMode);

  statusDot.classList.toggle('broken', world.broken);
  dimReadout.textContent = world.flattened ? copy.dimFlat : copy.dimNormal;
  bodyCountEl.textContent = `${world.entities.size} ${copy.objUnit}`;

  gravityLabel.textContent = copy.gravityLabels[world.gravityMode];
  viewLabel.textContent = copy.viewLabels[world.viewMode];
  langLabel.textContent = copy.langBtn;

  flattenBtn.classList.toggle('active', world.flattened);
  soundIcon.textContent = sound.enabled ? '🔊' : '🔇';
  soundBtn.setAttribute('aria-pressed', String(sound.enabled));

  // Dock active state & i18n labels
  for (const btn of dockButtons) {
    const tool = btn.dataset.tool as ToolMode;
    btn.classList.toggle('active', world.tool === tool);
    const txt = btn.querySelector<HTMLElement>('.dock-txt');
    if (txt) {
      const key = txt.dataset.i18n as keyof typeof copy;
      if (key && typeof copy[key] === 'string') {
        txt.textContent = copy[key] as string;
      }
    }
  }

  // Contextual hint text
  hintEl.textContent = world.broken ? copy.hints[world.tool] : copy.hintInitial;

  // Cursor style
  canvas.classList.remove('cursor-grabbing', 'cursor-crosshair');
  if (world.tool !== 'grab') {
    canvas.classList.add('cursor-crosshair');
  } else if (world.pointerDown && world.grabbedBody) {
    canvas.classList.add('cursor-grabbing');
  }
}

function handleResize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  world.resize(w, h);
  syncUI();
}

// Pointer coordinate helper
function getCanvasPoint(e: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  canvas.setPointerCapture(e.pointerId);
  world.onPointerDown(getCanvasPoint(e));
  syncUI();
});

canvas.addEventListener('pointermove', (e) => {
  world.onPointerMove(getCanvasPoint(e));
});

canvas.addEventListener('pointerup', (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
  world.onPointerUp(getCanvasPoint(e));
  syncUI();
});

canvas.addEventListener('pointercancel', (e) => {
  world.onPointerUp(getCanvasPoint(e));
  syncUI();
});

// Top HUD buttons
document.getElementById('brand-btn')!.addEventListener('click', () => {
  sound.unlock();
  if (!world.broken) {
    world.breakThePlane('btn', { x: world.width * 0.5, y: world.height * 0.3 });
  } else {
    world.triggerShockwave(
      { x: world.width * 0.5, y: world.height * 0.45 },
      280,
      0.08,
      '#FF3B1F'
    );
  }
});

document.getElementById('btn-gravity')!.addEventListener('click', () => {
  sound.unlock();
  world.cycleGravity();
});

document.getElementById('btn-view')!.addEventListener('click', () => {
  sound.unlock();
  world.cycleView();
});

flattenBtn.addEventListener('click', () => {
  sound.unlock();
  world.toggleFlatten();
});

soundBtn.addEventListener('click', () => {
  sound.setEnabled(!sound.enabled);
  if (sound.enabled) {
    sound.unlock();
    sound.playTick(true);
  }
  syncUI();
});

document.getElementById('btn-lang')!.addEventListener('click', () => {
  sound.unlock();
  sound.playTick(false);
  world.setLang(world.lang === 'en' ? 'zh' : 'en');
});

document.getElementById('btn-snap')!.addEventListener('click', () => {
  sound.unlock();
  sound.playTick(true);
  const dataUrl = renderer.exportSnapshot(world);
  const link = document.createElement('a');
  link.download = `2d-wtf-${Date.now()}.png`;
  link.href = dataUrl;
  link.click();
  showToast(COPY[world.lang].toasts.snapshot);
});

document.getElementById('btn-reset')!.addEventListener('click', () => {
  sound.unlock();
  world.reset(false);
});

// Dock tool buttons
for (const btn of dockButtons) {
  btn.addEventListener('click', () => {
    sound.unlock();
    const tool = btn.dataset.tool as ToolMode;
    world.setTool(tool);
  });
}

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  const toolKeys: Record<string, ToolMode> = {
    '1': 'grab',
    '2': 'draw',
    '3': 'slice',
    '4': 'vortex',
    '5': 'spawn',
    '6': 'boom',
  };
  if (toolKeys[key]) {
    sound.unlock();
    world.setTool(toolKeys[key]);
  } else if (key === 'g') {
    sound.unlock();
    world.cycleGravity();
  } else if (key === 'v') {
    sound.unlock();
    world.cycleView();
  } else if (key === 'f') {
    sound.unlock();
    world.toggleFlatten();
  } else if (key === 'r') {
    sound.unlock();
    world.reset(false);
  } else if (key === ' ') {
    e.preventDefault();
    sound.unlock();
    if (!world.broken) {
      world.breakThePlane('btn', { x: world.width * 0.5, y: world.height * 0.5 });
    } else {
      world.triggerShockwave({ x: world.width * 0.5, y: world.height * 0.5 }, 320, 0.09);
    }
  }
});

// Initialize world & animation loop
window.addEventListener('resize', handleResize);
handleResize();
world.reset(true);

let lastTime = performance.now();
function loop(now: number) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  world.step(dt);
  renderer.render(world, false);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
