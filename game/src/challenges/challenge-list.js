// The yard's challenges. Each one is data plus three small rules: the terrain and the fixtures
// it starts with, where and with what the player may build, and how it is judged while the yard
// runs (`judge` answers progress, a status line and whether it is won or lost). The last entry
// is the Free Yard: every part, no budget, no goal.

const ALL_TOOLS = ['plank', 'girder', 'brick', 'rivet', 'pivot', 'spring', 'rope', 'wheel', 'motorWheel', 'thruster', 'balloon', 'keg', 'crate', 'ironBall'];
const DEEP = 14;

/** A slab of ground whose top surface runs from x0 to x1 at height `top`. */
function ground(x0, x1, top, look = 'earth') {
  return { x: (x0 + x1) / 2, y: top + DEEP / 2, width: x1 - x0, height: DEEP, look };
}

/** How long a condition has held without a break: a tiny stopwatch the judges share. */
function holdTimer(sim, key, condition, dt) {
  sim.timers ??= {};
  sim.timers[key] = condition ? (sim.timers[key] ?? 0) + dt : 0;
  return sim.timers[key];
}

const gorgeRun = {
  id: 'gorge-run',
  title: 'Gorge Run',
  brief: 'Carry the cargo crate over the gorge to the flag.',
  hint: 'Drag the crate onto a cart with the Hand. Then: a run-up, a ramp, a rocket.',
  terrain: [ground(-44, 6, 0), ground(14.5, 60, -1.2), ground(6, 14.5, 9.5, 'rock')],
  buildZone: { minX: -17, maxX: 5.5, minY: -9, maxY: 0.4 },
  view: { x: -4.5, y: -3.6, width: 31 },
  focusTag: 'cargo',
  budget: 900,
  par: [700, 520],
  tools: ['plank', 'girder', 'rivet', 'pivot', 'spring', 'rope', 'wheel', 'motorWheel', 'thruster', 'balloon'],
  goalZone: { minX: 16.5, maxX: 24, minY: -6, maxY: -1.2 },
  voidY: 9,
  prepare(blueprint) {
    blueprint.dropPart('crate', -8, -0.46, 0, { fixture: true, movable: true, tag: 'cargo' });
  },
  judge(sim, dt) {
    const cargo = sim.bodiesTagged('cargo')[0];
    if (cargo === undefined) return { progress: 0, status: 'The cargo is at the bottom of the gorge.', lost: true };
    const zone = this.goalZone;
    const inside = cargo.x > zone.minX && cargo.x < zone.maxX && cargo.y < zone.maxY + 0.2;
    const settled = holdTimer(sim, 'delivered', inside && cargo.speed < 1.5, dt);
    const progress = Math.max(0, Math.min(1, (cargo.x + 8) / (zone.minX + 8)));
    return { progress, status: `Cargo ${Math.max(0, zone.minX - cargo.x).toFixed(1)} m from the flag`, won: settled > 0.8 };
  },
};

const QUAKE_START = 2;
const QUAKE_END = 10;
const TOWER_HEIGHT = 8;
const TABLE_TOP = -0.6;

const shakyHeights = {
  id: 'shaky-heights',
  title: 'Shaky Heights',
  brief: `Build a tower ${TOWER_HEIGHT} m tall that is still standing after the quake.`,
  hint: 'Triangles do not fold. Wide feet, light tops.',
  terrain: [{ x: 0, y: TABLE_TOP + 0.5, width: 10, height: 1, look: 'table', quakeTable: true }, ground(-44, 44, 0)],
  buildZone: { minX: -4.8, maxX: 4.8, minY: -12, maxY: TABLE_TOP + 0.3 },
  view: { x: 0, y: -5.6, width: 30 },
  budget: 500,
  par: [320, 240],
  tools: ['plank', 'girder', 'brick', 'rivet', 'pivot', 'rope'],
  heightLine: TABLE_TOP - TOWER_HEIGHT,
  // The table's rivets are weak, and weakest in a twist: a lone pole levers itself off, a braced frame does not.
  rivetStrength: 0.45,
  rivetTwistStrength: 0.6,
  quakeSpeed: 1.6,
  prepare() {},
  update(sim) {
    const table = sim.terrain[0];
    table.isKinematic = true;
    const shaking = sim.time >= QUAKE_START && sim.time < QUAKE_END;
    const t = sim.time - QUAKE_START;
    // Two beats mixed, so the table lurches instead of swinging evenly; the shaking swells in
    // and dies away over a second, since a table that jumped to full speed would be a hammer.
    const swell = Math.max(0, Math.min(1, t / 1.2, (QUAKE_END - sim.time) / 1.2));
    table.vx = shaking ? this.quakeSpeed * swell * (Math.sin(t * 6.5) + 0.55 * Math.sin(t * 3.9)) : 0;
    sim.quaking = shaking;
  },
  judge(sim) {
    let top = 0;
    for (const body of sim.playerBodies()) {
      if (body.speed < 4) top = Math.min(top, body.aabb.minY);
    }
    const height = Math.max(0, TABLE_TOP - top);
    const progress = Math.min(1, height / TOWER_HEIGHT);
    if (sim.time < QUAKE_START) return { progress, status: `Tower ${height.toFixed(1)} m. Quake in ${(QUAKE_START - sim.time).toFixed(1)} s` };
    if (sim.time < QUAKE_END + 1) return { progress, status: `Tower ${height.toFixed(1)} m. Hold on for ${Math.max(0, QUAKE_END - sim.time).toFixed(1)} s` };
    if (height >= TOWER_HEIGHT) return { progress: 1, status: `Still ${height.toFixed(1)} m tall`, won: true };
    return { progress, status: `Only ${height.toFixed(1)} m left standing`, lost: true };
  },
};

const PERCH_TOP = -4;

const lanternSiege = {
  id: 'lantern-siege',
  title: 'Lantern Siege',
  brief: 'Knock all three brass lanterns off the far tower.',
  hint: 'Catapult, battering rocket or flying bomb: anything that gets there.',
  terrain: [ground(-44, 19, 0), ground(19, 27, PERCH_TOP, 'rock'), ground(27, 60, 0)],
  buildZone: { minX: -15, maxX: 7, minY: -10, maxY: 0.4 },
  view: { x: 5, y: -4.6, width: 44 },
  budget: 800,
  par: [500, 330],
  tools: ALL_TOOLS,
  prepare(blueprint, site) {
    const fixture = { fixture: true };
    for (const x of [20.6, 23, 25.4]) {
      blueprint.dropPart('brick', x, PERCH_TOP - 0.3, 0, fixture);
      blueprint.dropPart('brick', x, PERCH_TOP - 0.9, 0, fixture);
    }
    blueprint.placeBeam('plank', 20.2, PERCH_TOP - 1.41, 25.8, PERCH_TOP - 1.41, site, fixture);
    for (const x of [21.4, 23, 24.6]) blueprint.dropPart('lantern', x, PERCH_TOP - 1.98, 0, { fixture: true, tag: 'lantern' });
    blueprint.dropPart('crate', 22.2, PERCH_TOP - 2.07, 0, fixture);
    blueprint.dropPart('crate', 23.8, PERCH_TOP - 2.07, 0, fixture);
  },
  judge(sim) {
    const standing = sim.bodiesTagged('lantern').filter((body) => body.y < PERCH_TOP + 0.6 && body.x > 19 && body.x < 27).length;
    return { progress: (3 - standing) / 3, status: `${3 - standing} of 3 lanterns down`, won: standing === 0 };
  },
};

const DROP_HEIGHT = -11;

const featherDrop = {
  id: 'feather-drop',
  title: 'Feather Drop',
  brief: 'The crane lets go of a glass orb. Land it in one piece.',
  hint: 'Glass hates a flat stop. Give it a slope, a spring or a sag to ride.',
  terrain: [ground(-44, 44, 0)],
  buildZone: { minX: -7, maxX: 7, minY: -7, maxY: 0.4 },
  view: { x: 0, y: -6.2, width: 30 },
  focusTag: 'orb',
  budget: 260,
  par: [150, 100],
  tools: ['plank', 'rivet', 'pivot', 'spring', 'rope', 'wheel', 'balloon', 'crate'],
  crane: { x: 0, y: DROP_HEIGHT },
  prepare(blueprint) {
    blueprint.dropPart('glassOrb', 0, DROP_HEIGHT + 0.75, 0, { fixture: true, tag: 'orb' });
  },
  setup(sim) {
    for (const orb of sim.bodiesTagged('orb')) orb.gravityScale = 0;
  },
  update(sim) {
    const released = sim.time >= 1.2;
    for (const orb of sim.bodiesTagged('orb')) {
      orb.gravityScale = released ? 1 : 0;
      if (!released) {
        orb.vx = 0;
        orb.vy = 0;
        orb.omega = 0;
      }
    }
    sim.craneOpen = released;
  },
  judge(sim, dt) {
    if (sim.tally.glassBroken > 0) return { progress: 0, status: 'The orb is in a thousand pieces.', lost: true };
    const orb = sim.bodiesTagged('orb')[0];
    if (orb === undefined) return { progress: 0, status: 'The orb rolled away.', lost: true };
    if (sim.time < 1.2) return { progress: 0, status: `Crane opens in ${(1.2 - sim.time).toFixed(1)} s` };
    const fallen = Math.min(1, (orb.y - DROP_HEIGHT) / -DROP_HEIGHT);
    const resting = holdTimer(sim, 'landed', orb.speed < 0.5 && orb.y > -5, dt);
    return { progress: Math.max(0.05, fallen * 0.8 + Math.min(0.2, resting / 6)), status: resting > 0 ? 'Settling…' : 'Falling…', won: resting > 1.2 };
  },
};

const wagonBridge = {
  id: 'wagon-bridge',
  title: 'Wagon Bridge',
  brief: 'The granite wagon is coming. Get it across the brook.',
  hint: 'A bare plank deck snaps at the banks. Brace it, or spend on steel.',
  terrain: [ground(-44, -6, 0), ground(6, 44, 0), ground(-6, 6, 7, 'rock')],
  buildZone: { minX: -8.5, maxX: 8.5, minY: -5, maxY: 5 },
  view: { x: 0, y: -1.2, width: 30 },
  focusTag: 'wagon',
  budget: 450,
  par: [400, 260],
  tools: ['plank', 'girder', 'rivet', 'pivot', 'rope'],
  water: { minX: -6, maxX: 6, y: 4.6 },
  goalZone: { minX: 10, maxX: 16, minY: -5, maxY: 0 },
  voidY: 6.6,
  prepare(blueprint, site) {
    blueprint.placeBeam('plank', -14.6, -0.6, -11.4, -0.6, site, { fixture: true, tag: 'wagon' });
    blueprint.placeAxle('motorWheel', -14.2, -0.6, { fixture: true, autoDrive: 0 });
    blueprint.placeAxle('motorWheel', -11.8, -0.6, { fixture: true, autoDrive: 0 });
    blueprint.dropPart('brick', -13, -0.98, 0, { fixture: true });
    blueprint.placeJoint('rivet', -13, -0.72, site, { fixture: true, unbreakable: true });
  },
  update(sim) {
    for (const body of sim.bodiesOfKind('motorWheel')) {
      if (body.part.fixture) body.part.autoDrive = sim.time > 1.5 ? 0.55 : 0;
    }
  },
  judge(sim, dt) {
    const wagon = sim.bodiesTagged('wagon')[0];
    if (wagon === undefined) return { progress: 0, status: 'The wagon is in the brook.', lost: true };
    const progress = Math.max(0, Math.min(1, (wagon.x + 13) / 23));
    const across = holdTimer(sim, 'across', wagon.x > this.goalZone.minX, dt);
    if (sim.time > 40) return { progress, status: 'The wagon is stuck.', lost: true };
    return { progress, status: sim.time < 1.5 ? 'The wagon is warming up…' : `Wagon ${Math.max(0, 10 - wagon.x).toFixed(1)} m from the far bank`, won: across > 0.3 };
  },
};

const RUBBLE_LINE = -4;

const cleanSweep = {
  id: 'clean-sweep',
  title: 'Clean Sweep',
  brief: 'Condemned tower. Bring every beam below the red line.',
  hint: 'Kegs strap to whatever they touch. Press X. Fewer kegs, more stars.',
  terrain: [ground(-44, 44, 0)],
  buildZone: { minX: -5, maxX: 5, minY: -12.5, maxY: 0.4 },
  view: { x: 0, y: -5.4, width: 30 },
  budget: 320,
  par: [240, 160],
  tools: ['keg'],
  rubbleLine: RUBBLE_LINE,
  rivetStrength: 2.2,
  prepare(blueprint, site) {
    const condemned = { fixture: true, tag: 'condemned' };
    const floorHeight = 2.5;
    for (let floor = 0; floor < 4; floor += 1) {
      const base = -floor * floorHeight + (floor === 0 ? 0.12 : 0);
      const top = -(floor + 1) * floorHeight;
      const post = floor < 2 ? 'girder' : 'plank';
      blueprint.placeBeam(post, -1.7, base, -1.7, top + 0.1, site, condemned);
      blueprint.placeBeam(post, 1.7, base, 1.7, top + 0.1, site, condemned);
      blueprint.placeBeam('plank', -2.2, top, 2.2, top, site, condemned);
      const lean = floor % 2 === 0 ? 1 : -1;
      blueprint.placeBeam('plank', -1.7 * lean, base - 0.2, 1.7 * lean, top + 0.05, site, condemned);
      // Ballast on every floor but the attic, where the rafters leave no room for it.
      if (floor < 3) blueprint.dropPart('brick', -0.7 * lean, top - 0.51, 0, condemned);
    }
    blueprint.placeBeam('plank', -1.7, -10, 0, -11.6, site, condemned);
    blueprint.placeBeam('plank', 1.7, -10, 0, -11.6, site, condemned);
  },
  judge(sim, dt) {
    const pieces = sim.bodiesTagged('condemned');
    let standing = 0;
    for (const body of pieces) if (body.aabb.minY < RUBBLE_LINE) standing += 1;
    const total = Math.max(1, pieces.length);
    const fired = sim.tally.kegsFired > 0;
    const cleared = holdTimer(sim, 'cleared', standing === 0, dt);
    const waited = holdTimer(sim, 'afterBlast', fired && sim.bodiesOfKind('keg').length === 0, dt);
    if (cleared > 1) return { progress: 1, status: 'Flat as a pancake.', won: true };
    if (waited > 9) return { progress: 1 - standing / total, status: `${standing} pieces still above the line`, lost: true };
    return { progress: fired ? 1 - standing / total : 0, status: fired ? `${standing} pieces above the line` : 'Place kegs, press Play, then X' };
  },
};

const freeYard = {
  id: 'free-yard',
  title: 'Free Yard',
  brief: 'No goal, no budget. Build whatever rattles.',
  hint: 'Grab anything with the mouse while the yard is live.',
  terrain: [
    ground(-60, 14, 0),
    ground(22, 70, 0),
    ground(14, 22, 6, 'rock'),
    { x: 8.6, y: -0.55, width: 7.5, height: 0.5, angle: -0.3, look: 'table' },
    { x: 31, y: -2, width: 1.2, height: 4, look: 'rock' },
  ],
  buildZone: { minX: -40, maxX: 60, minY: -30, maxY: 6 },
  view: { x: 0, y: -4.4, width: 32 },
  budget: Infinity,
  par: [Infinity, Infinity],
  tools: ALL_TOOLS,
  sandbox: true,
  prepare() {},
  judge(sim) {
    const tally = sim.tally;
    return { progress: 0, status: `${tally.rivetsSnapped} rivets sheared · ${tally.planksSplit} planks split · ${tally.kegsFired} kegs fired` };
  },
};

export const CHALLENGES = [gorgeRun, shakyHeights, lanternSiege, featherDrop, wagonBridge, cleanSweep, freeYard];

/** What a challenge's ground looks like to the build tools: whether a point is inside solid terrain. */
export function createSite(level) {
  return {
    groundAt(x, y) {
      for (const slab of level.terrain) {
        const cos = Math.cos(slab.angle ?? 0);
        const sin = Math.sin(slab.angle ?? 0);
        const dx = x - slab.x;
        const dy = y - slab.y;
        if (Math.abs(dx * cos + dy * sin) <= slab.width / 2 && Math.abs(-dx * sin + dy * cos) <= slab.height / 2) return true;
      }
      return false;
    },
  };
}

/** Stars for a finished challenge: one for winning, more for spending less. */
export function starsFor(level, cost) {
  if (level.sandbox) return 0;
  return 1 + (cost <= level.par[0] ? 1 : 0) + (cost <= level.par[1] ? 1 : 0);
}
