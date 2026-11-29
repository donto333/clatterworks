// The physics world: it owns the bodies and joints, finds which bodies may touch (broad phase),
// builds their contacts, runs the impulse solver and moves everything forward one small step.
// It also reports the events a game wants to react to: hard impacts and joints that snapped.

import { findContactManifold } from './collision-detection.js';
import { ContactConstraint } from './contact-solver.js';

const MAX_SPEED = 90;
const MAX_SPIN = 70;
const PAIR_KEY_BASE = 1048576;

export class PhysicsWorld {
  constructor(options = {}) {
    this.gravity = options.gravity ?? 13;
    this.solverIterations = options.solverIterations ?? 10;
    this.positionIterations = options.positionIterations ?? 3;
    this.bodies = [];
    this.joints = [];
    /** Contact constraints by pair key, kept from step to step so their impulses can warm-start. */
    this.contacts = new Map();
    /** Pairs of bodies that pass through each other (bolted-together parts that overlap by design). */
    this.ignoredPairs = new Set();
    /**
     * An anchored part and the ground it was built into. While its rivets hold, the ground lets
     * it be (a rigid rivet and a contact shoving the same beam out would fight without end);
     * once it is no longer anchored the pair is dropped and the ground pushes it out like any other.
     */
    this.embeddedPairs = new Set();
    this.stepCount = 0;
    this.nextBodyId = 1;
    /** Filled by each step: { a, b, x, y, nx, ny, impulse, isNew } for contacts that pressed hard. */
    this.impacts = [];
    /** Filled by each step: the joints that broke in it (already removed from the world). */
    this.brokenJoints = [];
    this.impactThreshold = options.impactThreshold ?? 0.6;
  }

  addBody(body) {
    body.id = this.nextBodyId;
    this.nextBodyId += 1;
    body.updateTransform();
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const index = this.bodies.indexOf(body);
    if (index !== -1) this.bodies.splice(index, 1);
    for (const [key, contact] of this.contacts) {
      if (contact.a === body || contact.b === body) this.contacts.delete(key);
    }
    this.joints = this.joints.filter((joint) => joint.a !== body && joint.b !== body);
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  removeJoint(joint) {
    const index = this.joints.indexOf(joint);
    if (index !== -1) this.joints.splice(index, 1);
  }

  pairKey(a, b) {
    return a.id < b.id ? a.id * PAIR_KEY_BASE + b.id : b.id * PAIR_KEY_BASE + a.id;
  }

  /** Let two bodies pass through each other from now on. */
  ignoreCollisionBetween(a, b) {
    this.ignoredPairs.add(this.pairKey(a, b));
  }

  collisionIgnored(a, b) {
    return this.ignoredPairs.has(this.pairKey(a, b));
  }

  /** Give `fragment` the same pass-through and embedded pairs `original` had (used when a beam splits). */
  inheritIgnoredPairs(original, fragment) {
    for (const other of this.bodies) {
      if (other === original || other === fragment) continue;
      const key = this.pairKey(original, other);
      if (this.ignoredPairs.has(key)) this.ignoredPairs.add(this.pairKey(fragment, other));
      if (this.embeddedPairs.has(key)) this.embeddedPairs.add(this.pairKey(fragment, other));
    }
  }

  /** Every dynamic body held, directly or through other bodies, by a weld or pivot to a static one. */
  anchoredBodies() {
    const anchored = new Set();
    let grew = true;
    while (grew) {
      grew = false;
      for (const joint of this.joints) {
        if (joint.kind !== 'weld' && joint.kind !== 'pivot') continue;
        const holdsA = joint.a.invMass === 0 || anchored.has(joint.a);
        const holdsB = joint.b.invMass === 0 || anchored.has(joint.b);
        if (holdsA && !holdsB) {
          anchored.add(joint.b);
          grew = true;
        } else if (holdsB && !holdsA && joint.a.invMass !== 0) {
          anchored.add(joint.a);
          grew = true;
        }
      }
    }
    return anchored;
  }

  /** Mark where anchored bodies overlap static ones as embedded, and free the pairs of bodies no longer anchored. */
  refreshEmbeddedPairs(minDepth) {
    const anchored = this.anchoredBodies();
    const statics = this.bodies.filter((body) => body.invMass === 0);
    for (const body of this.bodies) {
      if (body.invMass === 0) continue;
      for (const ground of statics) {
        const key = this.pairKey(body, ground);
        if (!anchored.has(body)) this.embeddedPairs.delete(key);
        else if (minDepth !== undefined && this.overlapDepth(body, ground) > minDepth) this.embeddedPairs.add(key);
      }
    }
  }

  /** The topmost dynamic body under a world point, or null. */
  bodyAtPoint(x, y, includeStatic = false) {
    for (let i = this.bodies.length - 1; i >= 0; i -= 1) {
      const body = this.bodies[i];
      if (body.isStatic && !includeStatic) continue;
      const box = body.aabb;
      if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
      if (body.containsPoint(x, y)) return body;
    }
    return null;
  }

  /** Every body whose shape contains the world point. */
  bodiesAtPoint(x, y) {
    const found = [];
    for (const body of this.bodies) {
      const box = body.aabb;
      if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
      if (body.containsPoint(x, y)) found.push(body);
    }
    return found;
  }

  /** Whether two bodies overlap right now, and how deeply (0 when they do not). */
  overlapDepth(a, b) {
    const manifold = findContactManifold(a, b);
    if (manifold === null) return 0;
    let depth = 0;
    for (const p of manifold.points) depth = Math.max(depth, p.depth);
    return depth;
  }

  /** Broad phase: sweep along x over the bodies' bounding boxes and refresh the contact of every overlapping pair. */
  findContacts() {
    const sorted = this.bodies.slice().sort((p, q) => p.aabb.minX - q.aabb.minX);
    for (let i = 0; i < sorted.length; i += 1) {
      const a = sorted[i];
      const boxA = a.aabb;
      for (let j = i + 1; j < sorted.length; j += 1) {
        const b = sorted[j];
        const boxB = b.aabb;
        if (boxB.minX > boxA.maxX) break;
        if (a.invMass === 0 && b.invMass === 0) continue;
        if (boxB.minY > boxA.maxY || boxB.maxY < boxA.minY) continue;
        const key = this.pairKey(a, b);
        if (this.ignoredPairs.has(key) || this.embeddedPairs.has(key)) continue;
        const first = a.id < b.id ? a : b;
        const second = a.id < b.id ? b : a;
        const manifold = findContactManifold(first, second);
        if (manifold === null) continue;
        let contact = this.contacts.get(key);
        if (contact === undefined) {
          contact = new ContactConstraint(first, second);
          this.contacts.set(key, contact);
        } else {
          contact.isNew = false;
        }
        contact.refresh(manifold);
        contact.lastSeenStep = this.stepCount;
      }
    }
    for (const [key, contact] of this.contacts) {
      if (contact.lastSeenStep !== this.stepCount) this.contacts.delete(key);
    }
  }

  /** Advance the world by `dt` seconds. */
  step(dt) {
    this.stepCount += 1;
    const invDt = 1 / dt;
    this.impacts.length = 0;
    this.brokenJoints.length = 0;

    for (const body of this.bodies) {
      body.impact = 0;
      if (body.invMass === 0) continue;
      body.vx += dt * body.forceX * body.invMass;
      body.vy += dt * (this.gravity * body.gravityScale + body.forceY * body.invMass);
      body.omega += dt * body.torque * body.invInertia;
      body.vx *= 1 / (1 + dt * body.linearDamping);
      body.vy *= 1 / (1 + dt * body.linearDamping);
      body.omega *= 1 / (1 + dt * body.angularDamping);
    }

    this.findContacts();
    for (const joint of this.joints) joint.prepare(invDt);
    for (const contact of this.contacts.values()) contact.prepare(invDt);
    // Joints are swept forward and then backward around the contacts: a correction at one end of
    // a welded chain reaches the other end within one iteration, which keeps long builds stiff.
    const joints = this.joints;
    for (let i = 0; i < this.solverIterations; i += 1) {
      for (let j = 0; j < joints.length; j += 1) joints[j].solve();
      for (const contact of this.contacts.values()) contact.solve();
      for (let j = joints.length - 1; j >= 0; j -= 1) joints[j].solve();
    }

    for (const body of this.bodies) {
      body.forceX = 0;
      body.forceY = 0;
      body.torque = 0;
      if (body.invMass === 0 && !body.isKinematic) continue;
      if (!Number.isFinite(body.vx + body.vy + body.omega)) {
        body.vx = 0;
        body.vy = 0;
        body.omega = 0;
      }
      const speed = Math.hypot(body.vx, body.vy);
      if (speed > MAX_SPEED) {
        body.vx *= MAX_SPEED / speed;
        body.vy *= MAX_SPEED / speed;
      }
      body.omega = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, body.omega));
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.omega * dt;
    }
    for (let i = 0; i < this.positionIterations; i += 1) {
      for (let j = 0; j < joints.length; j += 1) joints[j].correctPositions();
      for (let j = joints.length - 1; j >= 0; j -= 1) joints[j].correctPositions();
    }
    for (const body of this.bodies) {
      if (body.invMass !== 0 || body.isKinematic) body.updateTransform();
    }

    for (const contact of this.contacts.values()) {
      const impulse = contact.totalNormalImpulse();
      if (impulse > contact.a.impact) contact.a.impact = impulse;
      if (impulse > contact.b.impact) contact.b.impact = impulse;
      if (impulse >= this.impactThreshold && contact.points.length > 0) {
        const p = contact.points[0];
        this.impacts.push({ a: contact.a, b: contact.b, x: p.x, y: p.y, nx: contact.nx, ny: contact.ny, impulse, isNew: contact.isNew });
      }
    }

    let anyBroken = false;
    for (const joint of this.joints) {
      joint.finish(invDt);
      if (joint.broken) {
        anyBroken = true;
        this.brokenJoints.push(joint);
      }
    }
    if (anyBroken) this.joints = this.joints.filter((joint) => !joint.broken);
  }
}
