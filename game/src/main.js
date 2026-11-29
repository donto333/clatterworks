// Entry point: build the workshop's pieces, wire them to the page, and run the frame loop.
// With ?shot=<name> in the address it stages one of the fixed screenshot scenes instead.

import { WorkshopSounds } from './audio/workshop-sounds.js';
import { CHALLENGES } from './challenges/challenge-list.js';
import { ProgressStore } from './core/progress-store.js';
import { createRandom } from './core/seeded-random.js';
import { attachPointerAndKeys } from './input/pointer-and-keys.js';
import { Camera } from './render/camera.js';
import { ImpactEffects } from './render/impact-effects.js';
import { YardRenderer } from './render/yard-renderer.js';
import { stageScreenshotScene } from './screenshots/staged-scenes.js';
import { BuildToolbar } from './ui/build-toolbar.js';
import { HeadsUpDisplay } from './ui/heads-up-display.js';
import { WorkshopGame } from './workshop-game.js';

const TOP_BAR_HEIGHT = 64;
const TOOLBAR_WIDTH = 208;
const HINT_BAR_HEIGHT = 30;

const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');

const canvas = document.getElementById('yard-canvas');
const renderer = new YardRenderer(canvas);
const camera = new Camera();
const effects = new ImpactEffects(createRandom(shotName === null ? Date.now() : 7));
const sounds = new WorkshopSounds();
const store = new ProgressStore(shotName === null);
sounds.setMuted(store.muted);

let game = null;
const hud = new HeadsUpDisplay({
  onPlayToggle: () => game.togglePlay(),
  onSlowMo: () => {
    game.slowMo = !game.slowMo;
  },
  onUndo: () => game.undo(),
  onClear: () => game.clearBuild(),
  onMenu: () => game.openMenu(),
  onSound: () => {
    sounds.unlock();
    sounds.setMuted(!sounds.muted);
    store.muted = sounds.muted;
  },
  onPickChallenge: (index) => game.loadChallenge(index),
  onNext: () => game.nextChallenge(),
});
const toolbar = new BuildToolbar(document.getElementById('build-toolbar'), renderer.textures, (tool) => game.selectTool(tool));
game = new WorkshopGame({ renderer, camera, effects, sounds, hud, toolbar, store });

/** Fit the canvas to the window and keep the yard centred in the space the chrome leaves free. */
function layout() {
  renderer.resize();
  camera.setViewport(TOOLBAR_WIDTH, TOP_BAR_HEIGHT, renderer.width - TOOLBAR_WIDTH, renderer.height - TOP_BAR_HEIGHT - HINT_BAR_HEIGHT);
  if (game.mode === 'build' && !game.frozen) camera.frame(game.level.view);
}

layout();
window.addEventListener('resize', layout);
attachPointerAndKeys(canvas, game, toolbar);

if (shotName !== null) {
  stageScreenshotScene(shotName, game);
  game.draw();
  document.documentElement.dataset.shot = 'ready';
} else {
  game.loadChallenge(Math.min(CHALLENGES.length - 1, store.lastChallenge));
  game.openMenu();
}

let lastFrameAt = performance.now();
function onAnimationFrame(now) {
  const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
  lastFrameAt = now;
  game.frame(dt);
  requestAnimationFrame(onAnimationFrame);
}
requestAnimationFrame(onAnimationFrame);

// Handy while play-testing from the console; the game itself never reads it.
window.clatterworks = game;
