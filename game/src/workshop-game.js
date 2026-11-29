// The game itself: it holds the current challenge and blueprint, switches between building
// (yard paused, tools active) and live (physics running, machines under the player's keys),
// judges the challenge, awards stars, and each frame hands the renderer and the HUD what to show.

import { Blueprint } from './build/blueprint.js';
import { BuildTools } from './build/build-tools.js';
import { CHALLENGES, createSite, starsFor } from './challenges/challenge-list.js';
import { PHYSICS_STEP, YardSimulation } from './yard/yard-simulation.js';

const MAX_UNDO = 60;
const MAX_STEPS_PER_FRAME = 5;

const BUILD_HINTS = {
  beam: 'Drag from one end to the other. Ends rivet themselves to whatever they land on. <kbd>Z</kbd> undo',
  drop: 'Click to set it down. <kbd>Q</kbd> <kbd>E</kbd> rotate',
  axle: 'Click on a beam to hang the wheel on an axle there.',
  mount: 'Click on a beam to bolt it on. <kbd>Q</kbd> <kbd>E</kbd> aim the nozzle',
  tether: 'Click on a beam to tie the balloon to it.',
  joint: 'Click where two parts overlap. Click a rivet with Pivot to free it into a hinge.',
  line: 'Drag from one part to another (or to the ground).',
  hand: 'Drag your parts to move a whole assembly. Right-drag pans, wheel zooms. Pick a part on the left to build.',
  erase: 'Click one of your parts, rivets, springs or ropes to remove it. Right-click erases with any tool.',
};

export class WorkshopGame {
  /**
   * @param parts { renderer, camera, effects, sounds, hud, toolbar, store }
   */
  constructor(parts) {
    this.renderer = parts.renderer;
    this.camera = parts.camera;
    this.effects = parts.effects;
    this.sounds = parts.sounds;
    this.hud = parts.hud;
    this.toolbar = parts.toolbar;
    this.store = parts.store;
    this.tools = new BuildTools(this);
    this.levelIndex = 0;
    this.level = CHALLENGES[0];
    this.site = createSite(this.level);
    this.blueprint = new Blueprint();
    this.undoStack = [];
    /** 'build' while the yard is paused on the drawing board, 'live' while the physics runs. */
    this.mode = 'build';
    this.sim = null;
    /** 'won', 'lost' or null while the challenge is still open. */
    this.outcome = null;
    this.verdict = { progress: 0, status: '' };
    this.controls = { drive: 0, thrust: false, detonate: false };
    this.slowMo = false;
    this.time = 0;
    this.stepDebt = 0;
    /** Set while a staged screenshot scene holds the yard still. */
    this.frozen = false;
    this.cameraHeldByPlayer = false;
  }

  // ---- challenges ----

  loadChallenge(index, options = {}) {
    this.levelIndex = index;
    this.level = CHALLENGES[index];
    this.site = createSite(this.level);
    this.store.lastChallenge = index;
    const saved = options.fresh ? null : this.store.buildOf(this.level.id);
    if (saved !== null) {
      this.blueprint = Blueprint.deserialize(saved);
    } else {
      this.blueprint = new Blueprint();
      this.level.prepare(this.blueprint, this.site);
    }
    this.undoStack = [];
    this.toolbar.showTools(this.level.tools);
    this.selectTool(this.level.tools.includes('plank') ? 'plank' : this.level.tools[0]);
    this.hud.hideMenu();
    this.enterBuildMode();
    this.camera.frame(this.level.view);
  }

  nextChallenge() {
    this.loadChallenge(Math.min(CHALLENGES.length - 1, this.levelIndex + 1));
  }

  openMenu() {
    this.hud.showMenu(CHALLENGES, (level) => this.store.starsOf(level.id));
  }

  // ---- building ----

  selectTool(tool) {
    if (this.mode === 'live' && tool !== 'hand') return;
    this.tools.selectTool(tool);
    this.toolbar.markSelected(tool);
  }

  /**
   * Run an edit on the blueprint. When the edit answers true it is kept (and can be undone);
   * otherwise the blueprint is put back exactly as it was.
   */
  commit(edit, options = {}) {
    if (this.mode !== 'build') return false;
    const before = this.blueprint.serialize();
    const kept = Boolean(edit(this.blueprint));
    if (!kept) {
      this.blueprint = Blueprint.deserialize(before);
      return false;
    }
    if (!options.mergeUndo) {
      this.undoStack.push(before);
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    }
    if (!options.quiet) this.sounds.place();
    this.store.recordBuild(this.level.id, this.blueprint.serialize());
    this.assembleYard();
    return true;
  }

  refuse(message) {
    this.hud.flash(message);
    this.sounds.refuse();
    return false;
  }

  undo() {
    if (this.mode !== 'build' || this.undoStack.length === 0) return;
    this.blueprint = Blueprint.deserialize(this.undoStack.pop());
    this.store.recordBuild(this.level.id, this.blueprint.serialize());
    this.assembleYard();
  }

  clearBuild() {
    this.commit((blueprint) => {
      blueprint.clearPlayerWork();
      return true;
    });
  }

  /** Assemble a fresh, paused yard from the blueprint: what the drawing board shows. */
  assembleYard() {
    this.sim = new YardSimulation(this.level, this.blueprint, this.effects, this.sounds);
    this.verdict = this.level.judge(this.sim, 0);
  }

  // ---- live ----

  enterBuildMode() {
    this.mode = 'build';
    this.outcome = null;
    this.effects.clear();
    this.sounds.setEngineLevels(0, 0);
    this.controls = { drive: 0, thrust: false, detonate: false };
    this.assembleYard();
    this.toolbar.setLive(false);
    this.hud.hideResult();
    this.cameraHeldByPlayer = false;
    this.cameraFollowing = false;
    this.camera.frame(this.level.view);
  }

  enterLiveMode() {
    if (this.blueprint.totalCost() > this.level.budget) {
      this.refuse('Over budget: remove something first');
      return;
    }
    this.assembleYard();
    this.mode = 'live';
    this.outcome = null;
    this.stepDebt = 0;
    this.tools.selectTool('hand');
    this.toolbar.markSelected('hand');
    this.toolbar.setLive(true);
    this.cameraHeldByPlayer = false;
  }

  togglePlay() {
    if (this.mode === 'build') this.enterLiveMode();
    else this.enterBuildMode();
  }

  /** Advance the live yard by one physics step and judge the challenge. */
  stepYard() {
    this.sim.step(this.controls);
    this.controls.detonate = false;
    if (this.outcome !== null) return;
    this.verdict = this.level.judge(this.sim, PHYSICS_STEP);
    if (this.verdict.won) this.finish(true);
    else if (this.verdict.lost) this.finish(false);
  }

  finish(won) {
    this.outcome = won ? 'won' : 'lost';
    const cost = this.blueprint.totalCost();
    if (won) {
      const stars = starsFor(this.level, cost);
      this.store.recordStars(this.level.id, stars);
      const nextStar = stars < 3 ? ` Spend $${this.level.par[stars - 1]} or less for another star.` : ' A perfect build.';
      this.hud.showResult(true, 'CHALLENGE COMPLETE', stars, `Built for $${cost}.${nextStar}`, this.levelIndex < CHALLENGES.length - 1);
      this.sounds.win();
    } else {
      this.hud.showResult(false, 'BACK TO THE DRAWING BOARD', 0, `${this.verdict.status} ${this.level.hint}`, false);
      this.sounds.lose();
    }
  }

  // ---- pointer, as the input layer reports it in world coordinates ----

  pointerDown(x, y, button) {
    if (this.hud.menuOpen) return;
    if (this.mode === 'live') {
      if (button === 0) this.sim.grabAt(x, y);
      return;
    }
    if (button === 2) this.tools.eraseAt(x, y);
    else if (button === 0) this.tools.pointerDown(x, y);
  }

  pointerMove(x, y) {
    if (this.mode === 'live') this.sim.moveGrab(x, y);
    else this.tools.pointerMove(x, y);
  }

  pointerUp(x, y, button) {
    if (this.mode === 'live') this.sim.releaseGrab();
    else if (button === 0) this.tools.pointerUp(x, y);
  }

  // ---- the frame ----

  /** Advance by `dt` seconds of real time and draw. */
  frame(dt) {
    this.time += dt;
    if (this.mode === 'live' && !this.frozen) {
      this.stepDebt += (this.slowMo ? 0.25 : 1) * dt;
      let steps = 0;
      while (this.stepDebt >= PHYSICS_STEP && steps < MAX_STEPS_PER_FRAME) {
        this.stepYard();
        this.stepDebt -= PHYSICS_STEP;
        steps += 1;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.stepDebt = 0;
      this.effects.update((this.slowMo ? 0.25 : 1) * dt);
      this.followFocus(dt);
    }
    this.draw();
  }

  /** Keep the challenge's subject (the cargo, the wagon, the orb) in view once the yard is live. */
  followFocus(dt) {
    if (this.cameraHeldByPlayer || !this.level.focusTag) return;
    const focus = this.sim.bodiesTagged(this.level.focusTag)[0];
    if (focus === undefined) return;
    const view = this.level.view;
    const farEnough = Math.abs(focus.x - view.x) > view.width * 0.22 || Math.abs(focus.y - view.y) > view.width * 0.14;
    if (farEnough || this.cameraFollowing) {
      this.cameraFollowing = true;
      this.camera.follow(focus.x, Math.min(focus.y, -1.5), focus.vx, focus.vy, dt);
    }
  }

  draw() {
    const hovered = this.mode === 'build' && (this.tools.tool === 'hand' || this.tools.tool === 'erase') ? this.tools.hoveredPart() : null;
    this.renderer.draw({
      level: this.level,
      sim: this.sim,
      mode: this.mode,
      time: this.time,
      camera: this.camera,
      effects: this.effects,
      ghost: this.mode === 'build' ? this.tools.ghost() : null,
      hoverPart: hovered?.id ?? -1,
      hoverColour: this.tools.tool === 'erase' ? '#ff6b5e' : '#ffffff',
    });
    this.updateHud();
  }

  updateHud() {
    const hud = this.hud;
    const live = this.mode === 'live';
    hud.showChallenge(this.level, this.levelIndex + 1, this.store.starsOf(this.level.id));
    hud.showBudget(this.blueprint.totalCost(), this.level.budget);
    hud.showGoal(live ? this.verdict.progress ?? 0 : 0, live ? this.verdict.status : this.level.sandbox ? 'Free play' : 'Build, then press ▶ Play');
    hud.showMode(live, this.slowMo, this.undoStack.length > 0);
    hud.showSound(this.sounds.muted);
    hud.showFuel(live ? this.sim.fuelLevel() : null);
    this.toolbar.showYardStats(this.sim.gaugeReadings());
    if (live) {
      const lines = [];
      if (this.blueprint.parts.some((part) => part.kind === 'motorWheel' && !part.fixture)) lines.push('<kbd>A</kbd> <kbd>D</kbd> drive the motor wheels');
      if (this.blueprint.parts.some((part) => part.kind === 'thruster')) lines.push('<kbd>W</kbd> fire the rockets');
      if (this.blueprint.parts.some((part) => part.kind === 'keg')) lines.push('<kbd>X</kbd> light the kegs');
      hud.showLiveControls(lines);
      hud.showHint('LIVE · drag anything with the mouse · <kbd>T</kbd> slow-mo · <kbd>Space</kbd> or <kbd>R</kbd> rewinds to the drawing board');
    } else {
      hud.showLiveControls([]);
      const blurb = this.toolbar.blurbOf(this.tools.tool);
      hud.showHint(`<b>${blurb}</b>&nbsp;&nbsp;${BUILD_HINTS[this.tools.toolStyle()]} · <kbd>Space</kbd> play`);
    }
  }
}
