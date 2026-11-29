// Turns a challenge's terrain and a blueprint into a live physics world: one rigid body per
// part, one joint per link, with rivet strength taken from the weaker material and parts that
// are bolted together (or overlap inside one assembly) set to pass through each other.

import { GROUND } from '../build/blueprint.js';
import { MATERIALS } from '../parts/materials.js';
import { PART_CATALOG, partShape } from '../parts/part-catalog.js';
import { PivotJoint, RopeJoint, SpringJoint } from '../physics/joints.js';
import { PhysicsWorld } from '../physics/physics-world.js';
import { RigidBody, boxShape } from '../physics/rigid-body.js';

const ROPE_BREAK_FORCE = 520;
const SPRING_BREAK_FORCE = 430;
const ROPE_SLACK = 1.03;
const OVERLAP_TO_IGNORE = 0.012;
const EMBED_DEPTH = 0.004;
export const GRAVITY = 13;

/** The live record the simulation keeps for one part: its catalogue entry, material and changing state. */
export function createPartState(part) {
  const entry = PART_CATALOG[part.kind];
  return {
    id: part.id,
    kind: part.kind,
    entry,
    material: MATERIALS[entry.material],
    length: part.length ?? 0,
    fixture: part.fixture ?? false,
    tag: part.tag ?? null,
    tint: part.tint ?? 0,
    fuel: entry.burnSeconds ?? 0,
    burning: false,
    /** A fixture's motor drives itself at this throttle; the player's motors (undefined) follow the keys. */
    autoDrive: part.autoDrive,
    fuse: -1,
    /** 0 whole, 1 jagged at its left end, 2 at its right, 3 at both: a plank that has split. */
    jagged: 0,
    splitCooldown: 0,
    design: part,
  };
}

/** A static slab of terrain as a body. */
function createTerrainBody(slab) {
  const body = new RigidBody(boxShape(slab.width, slab.height), {
    x: slab.x,
    y: slab.y,
    angle: slab.angle ?? 0,
    isStatic: true,
    friction: slab.friction ?? 0.9,
    restitution: 0.02,
  });
  body.part = { kind: 'terrain', slab, material: MATERIALS.stone };
  return body;
}

/** The body for one blueprint part, at rest where the blueprint has it. */
export function createPartBody(part) {
  const state = createPartState(part);
  const body = new RigidBody(partShape(part), {
    x: part.x,
    y: part.y,
    angle: part.angle,
    density: state.material.density,
    friction: state.material.friction,
    restitution: state.material.restitution,
    linearDamping: part.kind === 'balloon' ? 1.6 : 0.02,
    angularDamping: part.kind === 'balloon' ? 2.5 : 0.06,
  });
  body.part = state;
  return body;
}

/** How much force and torque the joint for `link` carries before it shears. */
function jointStrength(link, partA, partB, level) {
  if (link.unbreakable) return { force: Infinity, torque: Infinity };
  const scale = level.rivetStrength ?? 1;
  const twistScale = scale * (level.rivetTwistStrength ?? 1);
  let force = Infinity;
  let torque = Infinity;
  for (const part of [partA, partB]) {
    if (part === null) continue;
    const material = MATERIALS[PART_CATALOG[part.kind].material];
    if (material.rivetForce > 0) force = Math.min(force, material.rivetForce);
    if (material.rivetTorque > 0) torque = Math.min(torque, material.rivetTorque);
  }
  return { force: force * scale, torque: link.kind === 'pivot' ? Infinity : torque * twistScale };
}

/**
 * Build the yard. Answers the world, the terrain bodies, a map from part id to body and a map
 * from link id to joint.
 */
export function assembleYard(level, blueprint) {
  const world = new PhysicsWorld({ gravity: GRAVITY });
  const terrain = [];
  for (const slab of level.terrain) terrain.push(world.addBody(createTerrainBody(slab)));

  const bodyOfPart = new Map();
  for (const part of blueprint.parts) bodyOfPart.set(part.id, world.addBody(createPartBody(part)));

  /** The terrain body a ground rivet at (x, y) bites into: the slab under the point, else the first slab. */
  const groundBodyAt = (x, y) => terrain.find((body) => body.containsPoint(x, y)) ?? terrain[0];

  const jointOfLink = new Map();
  const assemblyRoot = new Map();
  const rootOf = (id) => {
    let root = id;
    while (assemblyRoot.has(root) && assemblyRoot.get(root) !== root) root = assemblyRoot.get(root);
    return root;
  };

  for (const link of blueprint.links) {
    const partA = link.a === GROUND ? null : blueprint.partById(link.a);
    const partB = link.b === GROUND ? null : blueprint.partById(link.b);
    const anchorX = link.x ?? link.ax;
    const anchorY = link.y ?? link.ay;
    const bodyA = partA === null ? groundBodyAt(anchorX, anchorY) : bodyOfPart.get(partA.id);
    const bodyB = partB === null ? groundBodyAt(link.x ?? link.bx, link.y ?? link.by) : bodyOfPart.get(partB.id);
    if (bodyA === undefined || bodyB === undefined || bodyA === bodyB) continue;
    let joint;
    if (link.kind === 'rivet' || link.kind === 'pivot') {
      const strength = jointStrength(link, partA, partB, level);
      joint = new PivotJoint(bodyA, bodyB, link.x, link.y, {
        weld: link.kind === 'rivet',
        breakForce: strength.force,
        breakTorque: strength.torque,
        maxMotorTorque: link.powered ? PART_CATALOG[partB.kind].motorTorque : 0,
      });
      if (partA !== null && partB !== null) {
        world.ignoreCollisionBetween(bodyA, bodyB);
        assemblyRoot.set(rootOf(partA.id), rootOf(partB.id));
      }
    } else if (link.kind === 'spring') {
      joint = new SpringJoint(bodyA, bodyB, link.ax, link.ay, link.bx, link.by, { breakForce: SPRING_BREAK_FORCE });
    } else {
      joint = new RopeJoint(bodyA, bodyB, link.ax, link.ay, link.bx, link.by, {
        breakForce: link.builtIn ? Infinity : ROPE_BREAK_FORCE,
        maxLength: Math.hypot(link.bx - link.ax, link.by - link.ay) * ROPE_SLACK,
      });
    }
    joint.link = link;
    world.addJoint(joint);
    jointOfLink.set(link.id, joint);
  }

  // Parts of one bolted assembly that overlap on the drawing board are meant to: let them.
  const parts = blueprint.parts;
  for (let i = 0; i < parts.length; i += 1) {
    for (let j = i + 1; j < parts.length; j += 1) {
      if (rootOf(parts[i].id) !== rootOf(parts[j].id)) continue;
      const a = bodyOfPart.get(parts[i].id);
      const b = bodyOfPart.get(parts[j].id);
      if (!world.collisionIgnored(a, b) && world.overlapDepth(a, b) > OVERLAP_TO_IGNORE) world.ignoreCollisionBetween(a, b);
    }
  }
  // A part riveted down while it sits in the ground stays where it was drawn: the ground does
  // not shove it out until its rivets go.
  world.refreshEmbeddedPairs(EMBED_DEPTH);
  return { world, terrain, bodyOfPart, jointOfLink };
}
