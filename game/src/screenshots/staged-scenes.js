// The screenshot scenes behind ?shot=<name>. Each one builds a contraption through the same
// blueprint calls the build tools make, sets the yard live and plays the real simulation
// forward under scripted keys until its moment comes, then holds the frame. Effects draw from a
// fixed seed, so the same name always gives the same picture.


const FRAME = 1 / 60;
const NO_KEYS = { drive: 0, thrust: false, detonate: false };

/**
 * Play the live yard forward one physics step at a time until `done(game)` says the moment has
 * come (or `maxSteps` pass); `keys(game)` answers the controls held at each step.
 */
function playUntil(game, maxSteps, keys, done) {
  for (let step = 0; step < maxSteps; step += 1) {
    Object.assign(game.controls, keys(game));
    game.stepYard();
    if (step % 2 === 1) {
      game.effects.update(FRAME);
      game.followFocus(FRAME);
      game.time += FRAME;
    }
    if (done(game)) return;
  }
}

/** A rocket cart with the cargo aboard, and a launch ramp at the lip of the gorge. */
function buildRocketCart(blueprint, site) {
  const cargo = blueprint.parts.find((part) => part.tag === 'cargo');
  blueprint.placeBeam('girder', -10, -0.6, -6.5, -0.6, site);
  blueprint.placeAxle('motorWheel', -10, -0.6);
  blueprint.placeAxle('motorWheel', -6.5, -0.6);
  blueprint.placeBeam('plank', -8.85, -0.6, -8.85, -1.6, site);
  blueprint.placeBeam('plank', -7.65, -0.6, -7.65, -1.6, site);
  cargo.x = -8.25;
  cargo.y = -1.26;
  blueprint.placeMount('thruster', -9.4, -0.6, -0.3);
  blueprint.placeMount('thruster', -7.1, -0.6, -0.3);
  blueprint.placeBeam('plank', 1.5, 0.1, 5.4, -1.5, site);
  blueprint.placeBeam('plank', 5.4, -1.5, 5.4, 0.1, site);
  blueprint.placeBeam('plank', 3.5, -0.75, 3.5, 0.1, site);
}

/**
 * The cover's machine, built inside Gorge Run's $900 budget: a girder chassis on two motor
 * wheels, a braced plank cab frame under a plank roof, two rockets on the
 * chassis, a balloon to lighten it and the cargo riding in the middle, with a launch ramp at
 * the lip of the gorge.
 */
function buildRocketTruck(blueprint, site) {
  const cargo = blueprint.parts.find((part) => part.tag === 'cargo');
  const deck = -0.6;
  const roof = -2.5;
  blueprint.placeBeam('girder', -11.6, deck, -5.6, deck, site);
  blueprint.placeAxle('motorWheel', -11.3, deck);
  blueprint.placeAxle('motorWheel', -5.9, deck);
  blueprint.placeBeam('plank', -10.4, deck, -10.4, roof, site);
  blueprint.placeBeam('plank', -6.8, deck, -6.8, roof, site);
  blueprint.placeBeam('plank', -10.8, roof, -6.4, roof, site);
  blueprint.placeBeam('plank', -11.6, deck, -10.4, roof, site);
  blueprint.placeBeam('plank', -5.6, deck, -6.8, roof, site);
  cargo.x = -8.6;
  cargo.y = deck - 0.66;
  blueprint.placeMount('thruster', -11.0, deck, ROCKET_ANGLE);
  blueprint.placeMount('thruster', -7.4, deck, ROCKET_ANGLE);
  blueprint.placeTether('balloon', -8.6, roof);
  blueprint.placeBeam('plank', 1.5, 0.1, 5.4, -1.5, site);
  blueprint.placeBeam('plank', 5.4, -1.5, 5.4, 0.1, site);
  blueprint.placeBeam('plank', 3.5, -0.75, 3.5, 0.1, site);
}

const ROCKET_ANGLE = -0.3;

/** A plank deck over the brook, carried on a plank arch sprung from both banks. */
function buildArchBridge(blueprint, site) {
  blueprint.placeBeam('plank', -6.5, 0.2, -0.5, 0.2, site);
  blueprint.placeBeam('plank', -0.5, 0.2, 5.5, 0.2, site);
  blueprint.placeBeam('plank', 5.5, 0.2, 6.5, 0.2, site);
  blueprint.placeBeam('plank', -6.2, 3, -3, 1.2, site);
  blueprint.placeBeam('plank', -3, 1.2, 0, 0.6, site);
  blueprint.placeBeam('plank', 0, 0.6, 3, 1.2, site);
  blueprint.placeBeam('plank', 3, 1.2, 6.2, 3, site);
  blueprint.placeBeam('plank', -3, 1.2, -3, 0.2, site);
  blueprint.placeBeam('plank', 3, 1.2, 3, 0.2, site);
  blueprint.placeBeam('plank', 0, 0.75, 0, 0.2, site);
}

/** An A-frame tower on the quake table with one side of its spire still to place. */
function buildHalfTower(blueprint, site) {
  blueprint.placeBeam('plank', -3, -0.5, -1, -5, site);
  blueprint.placeBeam('plank', 3, -0.5, 1, -5, site);
  blueprint.placeBeam('plank', -1, -5, 1, -5, site);
  blueprint.placeBeam('plank', -1, -5, 0, -8.9, site);
}

const SCENES = {
  /** Mid-flight: the rocket cart has left the ramp and is over the gorge with both rockets burning. */
  flight: {
    challenge: 'gorge-run',
    build: buildRocketTruck,
    live: true,
    maxSteps: 900,
    keys(game) {
      const cargo = game.sim.bodiesTagged('cargo')[0];
      return { drive: 1, thrust: cargo !== undefined && cargo.x > 1.5 && cargo.x < 16, detonate: false };
    },
    done(game) {
      const cargo = game.sim.bodiesTagged('cargo')[0];
      return cargo === undefined || cargo.x > (game.shotTargetX ?? 8.8);
    },
    finish(game) {
      // Frame the truck close, a little ahead of it, so the machine fills the cover.
      const cargo = game.sim.bodiesTagged('cargo')[0];
      const x = cargo === undefined ? 7.2 : cargo.x + 1.5;
      const y = cargo === undefined ? -3.1 : Math.min(-2.2, cargo.y + 0.4);
      game.camera.frame({ x, y, width: game.shotWidth ?? 20 });
    },
  },
  /** Mid-collapse: three kegs have just gone off inside the condemned tower. */
  collapse: {
    challenge: 'clean-sweep',
    build(blueprint) {
      blueprint.dropPart('keg', -1.7, -0.7, 0);
      blueprint.dropPart('keg', 1.7, -0.7, 0);
      blueprint.dropPart('keg', 0, -5.2, 0);
    },
    live: true,
    maxSteps: 400,
    keys(game) {
      return { ...NO_KEYS, detonate: game.sim.time > 0.6 && game.sim.tally.kegsFired === 0 };
    },
    done(game) {
      return game.sim.time > 1.2;
    },
    finish(game) {
      game.camera.frame({ x: 0, y: -5.6, width: 25 });
    },
  },
  /** The drawing board: a tower half built, with the next plank being dragged into place. */
  build: {
    challenge: 'shaky-heights',
    build: buildHalfTower,
    live: false,
    finish(game) {
      game.selectTool('plank');
      game.tools.dragStart = { x: 1, y: -5, snapped: true };
      game.tools.pointer = { x: 0.06, y: -8.84 };
    },
  },
  /** The result: the wagon has crossed the propped bridge and the challenge is won. */
  result: {
    challenge: 'wagon-bridge',
    build: buildArchBridge,
    live: true,
    maxSteps: 2400,
    keys() {
      return NO_KEYS;
    },
    done(game) {
      // Hold the frame a third of a second after the verdict, with the wagon just off the deck.
      if (game.outcome !== null) this.decidedAt ??= game.sim.time;
      return this.decidedAt !== undefined && game.sim.time > this.decidedAt + 0.33;
    },
    finish(game) {
      game.camera.frame({ x: 2.4, y: -1.2, width: 30 });
    },
  },
};

/** Stage the named scene on `game` and hold it still. An unknown name stages the first scene. */
function stageScreenshotScene(name, game) {
  const scene = SCENES[name] ?? SCENES.flight;
  game.loadChallenge(CHALLENGES.findIndex((level) => level.id === scene.challenge), { fresh: true });
  scene.build(game.blueprint, game.site);
  game.assembleYard();
  if (scene.live) {
    game.enterLiveMode();
    playUntil(game, scene.maxSteps, (live) => scene.keys(live), (live) => scene.done(live));
  }
  if (scene.finish) scene.finish(game);
  game.frozen = true;
}
