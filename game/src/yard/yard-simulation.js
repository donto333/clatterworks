// The live yard: a physics world assembled from the blueprint, plus everything that makes parts
// behave like machines rather than shapes. Rockets burn, balloons lift, motors turn, kegs go
// off, planks split, rivets shear, glass shatters; and each of those tells the effects and the
// sounds what just happened.

import { PART_CATALOG } from '../parts/part-catalog.js';
import { RigidBody, boxShape } from '../physics/rigid-body.js';
import { assembleYard, createPartState } from './assemble-yard.js';

export const PHYSICS_STEP = 1 / 120;
const MIN_FRAGMENT_LENGTH = 0.55;
const KEG_IMPACT_FUSE = 7.5;
const GLASS_BREAK_IMPACT = 7.5;
const BALLOON_POP_IMPACT = 5.5;
const SETTLING_SECONDS = 0.35;
const GRAB_STIFFNESS = 90;
const GRAB_DAMPING = 14;

export class YardSimulation {
  /**
   * @param level the challenge being played
   * @param blueprint the design to assemble
   * @param effects the particle effects to tell about impacts (see render/impact-effects.js)
   * @param sounds the sound board (see audio/workshop-sounds.js)
   */
  constructor(level, blueprint, effects, sounds) {
    this.level = level;
    this.effects = effects;
    this.sounds = sounds;
    const yard = assembleYard(level, blueprint);
    this.world = yard.world;
    this.terrain = yard.terrain;
    this.bodyOfPart = yard.bodyOfPart;
    this.jointOfLink = yard.jointOfLink;
    this.time = 0;
    /** The body the player is dragging with the hand, and where on it. */
    this.grab = null;
    /** Tallies a challenge reads: what broke, burst or blew up so far. */
    this.tally = { rivetsSnapped: 0, planksSplit: 0, kegsFired: 0, glassBroken: 0, balloonsPopped: 0 };
    this.pendingSplits = [];
    this.motorDrive = 0;
    if (level.setup) level.setup(this);
  }

  /** Every live body whose part carries the tag. */
  bodiesTagged(tag) {
    return this.world.bodies.filter((body) => body.part !== null && body.part.tag === tag);
  }

  /** Every live body of one part kind. */
  bodiesOfKind(kind) {
    return this.world.bodies.filter((body) => body.part !== null && body.part.kind === kind);
  }

  /** The player's own parts (not terrain, not the challenge's fixtures). */
  playerBodies() {
    return this.world.bodies.filter((body) => body.part !== null && body.part.kind !== 'terrain' && !body.part.fixture);
  }

  /** Advance the yard one physics step under the player's controls: { drive: -1..1, thrust, detonate }. */
  step(controls) {
    const dt = PHYSICS_STEP;
    this.time += dt;
    if (this.level.update) this.level.update(this, dt);
    this.motorDrive = controls.drive;
    this.applyMachineForces(controls, dt);
    this.applyGrab();
    this.world.step(dt);
    this.reactToImpacts();
    this.reactToBrokenJoints();
    this.splitPendingPlanks();
    this.removeFallenBodies();
  }

  applyMachineForces(controls, dt) {
    let burning = 0;
    for (const body of this.world.bodies) {
      const part = body.part;
      if (part === null || part.kind === 'terrain') continue;
      if (part.splitCooldown > 0) part.splitCooldown -= dt;
      if (part.kind === 'thruster') {
        part.burning = controls.thrust && part.fuel > 0;
        if (part.burning) {
          part.fuel -= dt;
          const dx = Math.cos(body.angle);
          const dy = Math.sin(body.angle);
          body.applyForce(dx * part.entry.thrust, dy * part.entry.thrust, body.x, body.y);
          this.effects.rocketFlame(body.x - dx * 0.55, body.y - dy * 0.55, -dx, -dy, body.vx, body.vy);
          burning += 1;
        }
      } else if (part.kind === 'balloon') {
        body.applyForce(0, -part.entry.lift, body.x, body.y);
      } else if (part.kind === 'keg' && part.fuse >= 0) {
        part.fuse -= dt;
        if (this.world.stepCount % 6 === 0) this.effects.fuseSpark(body.x, body.y - part.entry.radius);
        if (part.fuse < 0) this.detonateKeg(body);
      }
    }
    if (controls.detonate) this.lightEveryKeg();
    for (const joint of this.world.joints) {
      const link = joint.link;
      if (link === null || !link.powered) continue;
      const entry = joint.b.part.entry;
      const drive = joint.b.part.autoDrive ?? controls.drive;
      joint.motorEnabled = drive !== 0;
      joint.motorSpeed = drive * entry.motorSpeed;
    }
    this.sounds.setEngineLevels(burning, Math.abs(controls.drive));
  }

  /** Start every keg's fuse, a beat apart, so they go off in a ripple. */
  lightEveryKeg() {
    let delay = 0;
    for (const body of this.bodiesOfKind('keg')) {
      if (body.part.fuse < 0) {
        body.part.fuse = delay;
        delay += 0.09;
      }
    }
  }

  /** Blow a keg: shove everything near it away, shear rivets, split planks, light its neighbours. */
  detonateKeg(keg) {
    const { blastRadius, blastImpulse } = keg.part.entry;
    const x = keg.x;
    const y = keg.y;
    this.world.removeBody(keg);
    this.tally.kegsFired += 1;
    for (const body of this.world.bodies.slice()) {
      if (body.invMass === 0) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const distance = Math.max(0.35, Math.hypot(dx, dy));
      if (distance > blastRadius) continue;
      const falloff = 1 - distance / blastRadius;
      const push = blastImpulse * falloff * Math.max(0.25, Math.min(body.mass, 3.5));
      // Push a little off-centre, so debris tumbles instead of gliding.
      body.applyImpulse((dx / distance) * push, (dy / distance) * push - push * 0.25, body.x - dy * 0.12, body.y + dx * 0.12);
      const part = body.part;
      if (part.kind === 'keg' && part.fuse < 0) part.fuse = 0.08 + 0.1 * (1 - falloff);
      if (part.kind === 'plank' && falloff > 0.45) this.pendingSplits.push({ body, x: body.x, y: body.y });
      if (part.kind === 'balloon' && falloff > 0.3) this.popBalloon(body);
      if (part.kind === 'glassOrb' && falloff > 0.3) this.shatterGlass(body);
    }
    for (const joint of this.world.joints) {
      if (joint.breakForce === Infinity && joint.breakTorque === Infinity) continue;
      const anchor = joint.anchor ? joint.anchor() : joint.anchorA();
      const distance = Math.hypot(anchor.x - x, anchor.y - y);
      if (distance < blastRadius * 0.6) joint.stress += 2.2 * (1 - distance / (blastRadius * 0.6));
      if (joint.stress >= 1) joint.broken = true;
    }
    this.effects.explosion(x, y, blastRadius);
    this.sounds.boom();
  }

  popBalloon(body) {
    this.world.removeBody(body);
    this.tally.balloonsPopped += 1;
    this.effects.balloonPop(body.x, body.y, body.part.material.base);
    this.sounds.pop();
  }

  shatterGlass(body) {
    this.world.removeBody(body);
    this.tally.glassBroken += 1;
    this.effects.glassShatter(body.x, body.y, body.vx, body.vy);
    this.sounds.shatter();
  }

  /** Turn each hard contact into dust, sparks and sound, and into damage where a part is fragile. */
  reactToImpacts() {
    // For the first moments parts are only settling onto each other: nothing breaks from that.
    const settling = this.time < SETTLING_SECONDS;
    for (const hit of this.world.impacts) {
      const partA = hit.a.part;
      const partB = hit.b.part;
      if (partA === null || partB === null) continue;
      for (const [body, part] of settling ? [] : [[hit.a, partA], [hit.b, partB]]) {
        if (part.kind === 'plank' && part.splitCooldown <= 0 && hit.impulse > part.material.splitImpact * Math.max(body.mass, 0.3)) {
          this.pendingSplits.push({ body, x: hit.x, y: hit.y });
        } else if (part.kind === 'keg' && part.fuse < 0 && hit.impulse > KEG_IMPACT_FUSE) {
          part.fuse = 0.02;
        } else if (part.kind === 'glassOrb' && hit.impulse > GLASS_BREAK_IMPACT) {
          this.shatterGlass(body);
        } else if (part.kind === 'balloon' && hit.impulse > BALLOON_POP_IMPACT) {
          this.popBalloon(body);
        }
      }
      if (!hit.isNew || hit.impulse < 1.1) continue;
      const strength = Math.min(1, hit.impulse / 14);
      const metal = isMetal(partA) || isMetal(partB);
      const earth = partA.kind === 'terrain' || partB.kind === 'terrain';
      if (metal && hit.impulse > 2.4) this.effects.sparks(hit.x, hit.y, hit.nx, hit.ny, 3 + Math.round(strength * 9));
      if (earth) this.effects.dust(hit.x, hit.y, 2 + Math.round(strength * 7), strength);
      else if (!metal) this.effects.chips(hit.x, hit.y, (partA.kind === 'terrain' ? partB : partA).material, 1 + Math.round(strength * 4));
      if (hit.impulse > 9) this.effects.impactFlash(hit.x, hit.y, strength);
      this.sounds.impact(metal ? 'metal' : earth ? 'earth' : 'wood', strength);
    }
  }

  reactToBrokenJoints() {
    for (const joint of this.world.brokenJoints) {
      this.tally.rivetsSnapped += 1;
      const anchor = joint.anchor ? joint.anchor() : joint.anchorB();
      const material = (joint.b.part ?? joint.a.part).material;
      if (joint.kind === 'rope' || joint.kind === 'spring') this.effects.chips(anchor.x, anchor.y, material, 4);
      else this.effects.rivetSnap(anchor.x, anchor.y, material);
      this.sounds.snap(joint.kind === 'rope' ? 'rope' : material.name === 'Pine' ? 'wood' : 'metal');
    }
    // Whatever just lost its last hold on the ground is pushed out of it again like any loose part.
    if (this.world.brokenJoints.length > 0) this.world.refreshEmbeddedPairs();
  }

  /** Split the planks that were hit too hard this step, each into two jagged halves at the blow. */
  splitPendingPlanks() {
    for (const split of this.pendingSplits) {
      const body = split.body;
      if (!this.world.bodies.includes(body) || body.part.splitCooldown > 0) continue;
      const length = body.part.length;
      if (length < MIN_FRAGMENT_LENGTH * 2) continue;
      const local = body.worldToLocal(split.x, split.y);
      const cut = Math.max(-length / 2 + MIN_FRAGMENT_LENGTH, Math.min(length / 2 - MIN_FRAGMENT_LENGTH, local.x));
      const left = this.createPlankFragment(body, -length / 2, cut, 2);
      const right = this.createPlankFragment(body, cut, length / 2, 1);
      for (const joint of this.world.joints) {
        if (joint.a !== body && joint.b !== body) continue;
        const anchorLocal = joint.a === body ? joint.localA : joint.localB;
        joint.rebind(body, anchorLocal.x < cut ? left : right);
      }
      if (this.grab !== null && this.grab.body === body) {
        const fragment = this.grab.localX < cut ? left : right;
        const world = body.localToWorld(this.grab.localX, this.grab.localY);
        const moved = fragment.worldToLocal(world.x, world.y);
        this.grab = { ...this.grab, body: fragment, localX: moved.x, localY: moved.y };
      }
      this.world.removeBody(body);
      const at = body.localToWorld(cut, 0);
      this.effects.plankSplit(at.x, at.y, body.angle, body.part.material, body.vx, body.vy);
      this.sounds.snap('wood');
      this.tally.planksSplit += 1;
    }
    this.pendingSplits.length = 0;
  }

  /** One half of a split plank, spanning local x from `from` to `to` of the original body. */
  createPlankFragment(original, from, to, jaggedEnd) {
    const length = to - from;
    const centre = original.localToWorld((from + to) / 2, 0);
    const state = createPartState({ ...original.part.design, length });
    state.fixture = original.part.fixture;
    state.tag = original.part.tag;
    state.jagged = (original.part.jagged & (jaggedEnd === 2 ? 1 : 2)) | jaggedEnd;
    state.splitCooldown = 0.3;
    const fragment = new RigidBody(boxShape(length, original.shape.vertices[2].y * 2), {
      x: centre.x,
      y: centre.y,
      angle: original.angle,
      density: state.material.density,
      friction: original.friction,
      restitution: original.restitution,
    });
    const velocity = original.velocityAt(centre.x, centre.y);
    fragment.vx = velocity.x;
    fragment.vy = velocity.y;
    fragment.omega = original.omega;
    fragment.part = state;
    this.world.addBody(fragment);
    this.world.inheritIgnoredPairs(original, fragment);
    return fragment;
  }

  /** Bodies that fall out of the bottom of the yard are gone for good. */
  removeFallenBodies() {
    const floor = this.level.voidY ?? 40;
    for (const body of this.world.bodies.slice()) {
      if (body.invMass !== 0 && body.y > floor) {
        if (this.grab !== null && this.grab.body === body) this.grab = null;
        body.part.lost = true;
        this.world.removeBody(body);
      }
    }
  }

  /** Take hold of the dynamic body under a world point, if there is one. */
  grabAt(x, y) {
    const body = this.world.bodyAtPoint(x, y);
    if (body === null) return false;
    const local = body.worldToLocal(x, y);
    this.grab = { body, localX: local.x, localY: local.y, targetX: x, targetY: y };
    return true;
  }

  moveGrab(x, y) {
    if (this.grab !== null) {
      this.grab.targetX = x;
      this.grab.targetY = y;
    }
  }

  releaseGrab() {
    this.grab = null;
  }

  /** Pull the grabbed body toward the pointer like a strong, damped spring. */
  applyGrab() {
    const grab = this.grab;
    if (grab === null) return;
    const body = grab.body;
    if (!this.world.bodies.includes(body)) {
      this.grab = null;
      return;
    }
    const point = body.localToWorld(grab.localX, grab.localY);
    const velocity = body.velocityAt(point.x, point.y);
    const pull = Math.min(body.mass, 6) + 0.4;
    body.applyForce(
      (GRAB_STIFFNESS * (grab.targetX - point.x) - GRAB_DAMPING * velocity.x) * pull,
      (GRAB_STIFFNESS * (grab.targetY - point.y) - GRAB_DAMPING * velocity.y) * pull,
      point.x,
      point.y,
    );
  }

  /** Readings for the yard gauge: the player's part count, joints, mass, fastest part and most loaded joint. */
  gaugeReadings() {
    let mass = 0;
    let speed = 0;
    const bodies = this.playerBodies();
    for (const body of bodies) {
      mass += body.mass;
      speed = Math.max(speed, body.speed);
    }
    let stress = 0;
    let joints = 0;
    for (const joint of this.world.joints) {
      if (joint.link !== null && joint.link.fixture) continue;
      joints += 1;
      if (joint.breakForce !== Infinity) stress = Math.max(stress, joint.stress);
    }
    return { parts: bodies.length, joints, mass, speed, stress };
  }

  /** How full the fuel tanks are, 0 to 1, across every rocket; null when the yard has none. */
  fuelLevel() {
    let fuel = 0;
    let capacity = 0;
    for (const body of this.bodiesOfKind('thruster')) {
      fuel += Math.max(0, body.part.fuel);
      capacity += PART_CATALOG.thruster.burnSeconds;
    }
    return capacity > 0 ? fuel / capacity : null;
  }
}

function isMetal(part) {
  return part.kind === 'girder' || part.kind === 'ironBall' || part.kind === 'thruster' || part.kind === 'keg';
}
