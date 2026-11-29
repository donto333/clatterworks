// The catalogue of everything a player can put in the yard: each kind of part with its name,
// price, material, shape and how it is placed. The toolbar, the build tools, the blueprint and
// the world assembler all read a part's rules from here.

import { boxShape, circleShape } from '../physics/rigid-body.js';

export const BEAM_THICKNESS = 0.4;
export const BEAM_MIN_LENGTH = 0.75;
export const BEAM_MAX_LENGTH = 6;

/**
 * placement:
 *   'beam'   drag from one end to the other; riveted wherever an end lands on another part
 *   'drop'   click to set it down loose
 *   'axle'   click on a part to pin it there on a free-turning axle
 *   'mount'  click on a part to bolt it on rigidly
 *   'tether' click on a part to tie it on with a short rope
 */
export const PART_CATALOG = {
  plank: {
    label: 'Plank',
    blurb: 'Light pine beam. Cheap, springy, and it splits under a hard knock.',
    group: 'Structure',
    placement: 'beam',
    material: 'wood',
    costPerMetre: 12,
    cost: 0,
  },
  girder: {
    label: 'Girder',
    blurb: 'Riveted steel beam. Heavy, but its rivets carry four times the load.',
    group: 'Structure',
    placement: 'beam',
    material: 'steel',
    costPerMetre: 30,
    cost: 0,
  },
  brick: {
    label: 'Granite',
    blurb: 'A granite block: dead weight for towers, ballast and counterweights.',
    group: 'Structure',
    placement: 'drop',
    material: 'stone',
    width: 1.2,
    height: 0.6,
    cost: 18,
  },
  wheel: {
    label: 'Wheel',
    blurb: 'Rubber wheel on a free axle. Click a beam to hang it there.',
    group: 'Motion',
    placement: 'axle',
    material: 'rubber',
    radius: 0.55,
    cost: 40,
  },
  motorWheel: {
    label: 'Motor wheel',
    blurb: 'Driven wheel. Steer its torque with A / D once the yard is live.',
    group: 'Motion',
    placement: 'axle',
    material: 'rubber',
    radius: 0.6,
    cost: 95,
    motorSpeed: 13,
    motorTorque: 46,
  },
  thruster: {
    label: 'Rocket',
    blurb: 'Bolt-on rocket. Hold W to burn; it carries four seconds of fuel.',
    group: 'Power',
    placement: 'mount',
    material: 'iron',
    width: 0.95,
    height: 0.44,
    cost: 120,
    thrust: 62,
    burnSeconds: 4,
  },
  balloon: {
    label: 'Balloon',
    blurb: 'Hot-air balloon on a tether. Each one lifts about a plank and a half.',
    group: 'Power',
    placement: 'tether',
    material: 'balloon',
    radius: 0.62,
    cost: 55,
    lift: 21,
    tether: 1.5,
  },
  keg: {
    label: 'Boomkeg',
    blurb: 'Powder keg. Press X to light every keg, or just hit it hard enough.',
    group: 'Power',
    placement: 'drop',
    material: 'iron',
    radius: 0.42,
    cost: 80,
    blastRadius: 5.2,
    blastImpulse: 17,
  },
  crate: {
    label: 'Crate',
    blurb: 'A loose cargo crate to haul, stack or fling.',
    group: 'Props',
    placement: 'drop',
    material: 'crate',
    width: 0.9,
    height: 0.9,
    cost: 10,
  },
  ironBall: {
    label: 'Iron ball',
    blurb: 'Solid cast iron. Excellent on the end of a rope.',
    group: 'Props',
    placement: 'drop',
    material: 'iron',
    radius: 0.5,
    cost: 35,
  },
  glassOrb: {
    label: 'Glass orb',
    blurb: 'Fragile. Challenges hand you one; it is not for sale.',
    group: null,
    placement: 'drop',
    material: 'glass',
    radius: 0.5,
    cost: 0,
  },
  lantern: {
    label: 'Lantern',
    blurb: 'A brass target lantern. Knock it off its perch.',
    group: null,
    placement: 'drop',
    material: 'crate',
    radius: 0.36,
    cost: 0,
  },
};

/** The tools that make links rather than parts, and the hand that edits. */
export const LINK_TOOLS = {
  rivet: { label: 'Rivet', blurb: 'Click where two parts overlap to lock them rigidly together.', group: 'Joints', cost: 4 },
  pivot: { label: 'Pivot', blurb: 'Click a rivet to free it into a hinge, or an overlap to pin one.', group: 'Joints', cost: 6 },
  spring: { label: 'Spring', blurb: 'Drag between two parts for a coil spring: suspension and launchers.', group: 'Joints', cost: 30 },
  rope: { label: 'Rope', blurb: 'Drag between two parts (or the ground) for a rope that only pulls.', group: 'Joints', costPerMetre: 5, cost: 0 },
};

export const TOOLBAR_GROUPS = ['Structure', 'Joints', 'Motion', 'Power', 'Props'];

/** What a part costs: beams by the metre, everything else a flat price. */
export function partCost(part) {
  const entry = PART_CATALOG[part.kind];
  if (part.fixture) return 0;
  if (entry.placement === 'beam') return Math.round(entry.costPerMetre * part.length);
  return entry.cost;
}

/** What a link costs: rope by the metre, the others a flat price; a part's own built-in links are free. */
export function linkCost(link) {
  if (link.fixture || link.builtIn) return 0;
  const entry = LINK_TOOLS[link.kind];
  if (link.kind === 'rope') return Math.round(entry.costPerMetre * Math.hypot(link.bx - link.ax, link.by - link.ay));
  return entry.cost;
}

/** The collision shape of a part. */
export function partShape(part) {
  const entry = PART_CATALOG[part.kind];
  if (entry.placement === 'beam') return boxShape(part.length, BEAM_THICKNESS);
  if (entry.radius !== undefined) return circleShape(entry.radius);
  return boxShape(entry.width, entry.height);
}

/** Whether other parts can be riveted, pinned or tied onto this kind. */
export function isStructural(kind) {
  return kind === 'plank' || kind === 'girder' || kind === 'brick' || kind === 'crate';
}
