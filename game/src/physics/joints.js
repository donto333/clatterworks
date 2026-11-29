// Joints hold two bodies together: a pivot pins them at a point (and can lock their angle into a
// rigid weld, or drive it as a motor), a spring keeps them a springy distance apart and a rope
// stops them drifting further apart than its length. Every joint measures the load it carries, so
// the game can show stress and snap a joint that is overloaded.
//
// Each joint is solved in two parts, as the contacts' solver expects: `solve` cancels the speed
// at which the joint is being pulled apart, and `correctPositions` then nudges the bodies
// themselves back together. Keeping the drift fix out of the velocities is what lets a long
// welded arm stay still instead of pumping itself into a wobble.

/** How fast the stress reading follows the load: slow enough that one jolted step alone does not snap a joint. */
const STRESS_SMOOTHING = 0.14;
const MAX_LINEAR_CORRECTION = 0.25;
const MAX_ANGULAR_CORRECTION = 0.14;
const ROPE_CORRECTION_SPEED = 0.2;

function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Move a joint's local anchor from `oldBody` onto `newBody`, keeping the same world point. */
function reanchor(local, oldBody, newBody) {
  const world = oldBody.localToWorld(local.x, local.y);
  return newBody.worldToLocal(world.x, world.y);
}

/** What every joint shares: its two bodies, a break limit and a smoothed stress reading from 0 (idle) to 1 (about to snap). */
class Joint {
  constructor(a, b) {
    this.a = a;
    this.b = b;
    this.broken = false;
    this.breakForce = Infinity;
    this.breakTorque = Infinity;
    this.stress = 0;
    /** The game link this joint stands for; the physics never reads it. */
    this.link = null;
  }

  /** Fold this step's load into the stress reading; mark the joint broken when it stays over its limit. */
  recordLoad(force, torque) {
    const load = Math.max(force / this.breakForce, torque / this.breakTorque);
    this.stress += (load - this.stress) * STRESS_SMOOTHING;
    if (this.stress >= 1) this.broken = true;
  }
}

/** A pin through both bodies at one world point. `weld` also locks their relative angle; a motor spins it. */
export class PivotJoint extends Joint {
  constructor(a, b, worldX, worldY, options = {}) {
    super(a, b);
    this.kind = options.weld ? 'weld' : 'pivot';
    this.localA = a.worldToLocal(worldX, worldY);
    this.localB = b.worldToLocal(worldX, worldY);
    this.weld = options.weld ?? false;
    this.referenceAngle = b.angle - a.angle;
    this.motorEnabled = false;
    this.motorSpeed = 0;
    this.maxMotorTorque = options.maxMotorTorque ?? 0;
    this.breakForce = options.breakForce ?? Infinity;
    this.breakTorque = options.breakTorque ?? Infinity;
    this.impulseX = 0;
    this.impulseY = 0;
    this.angularImpulse = 0;
    this.motorImpulse = 0;
    this.maxMotorImpulse = 0;
    this.r1x = 0;
    this.r1y = 0;
    this.r2x = 0;
    this.r2y = 0;
    /** The joint's 3-by-3 effective-mass matrix (symmetric): rows for x, y and the angle. */
    this.k11 = 0;
    this.k12 = 0;
    this.k13 = 0;
    this.k22 = 0;
    this.k23 = 0;
    this.k33 = 0;
  }

  /** The joint's anchor in world space, as body `a` carries it. */
  anchor() {
    return this.a.localToWorld(this.localA.x, this.localA.y);
  }

  /** Recompute the lever arms and the effective-mass matrix from where the bodies are now. */
  measure() {
    const a = this.a;
    const b = this.b;
    let cos = Math.cos(a.angle);
    let sin = Math.sin(a.angle);
    this.r1x = this.localA.x * cos - this.localA.y * sin;
    this.r1y = this.localA.x * sin + this.localA.y * cos;
    cos = Math.cos(b.angle);
    sin = Math.sin(b.angle);
    this.r2x = this.localB.x * cos - this.localB.y * sin;
    this.r2y = this.localB.x * sin + this.localB.y * cos;
    const massSum = a.invMass + b.invMass;
    this.k11 = massSum + a.invInertia * this.r1y * this.r1y + b.invInertia * this.r2y * this.r2y;
    this.k12 = -a.invInertia * this.r1x * this.r1y - b.invInertia * this.r2x * this.r2y;
    this.k22 = massSum + a.invInertia * this.r1x * this.r1x + b.invInertia * this.r2x * this.r2x;
    this.k13 = -a.invInertia * this.r1y - b.invInertia * this.r2y;
    this.k23 = a.invInertia * this.r1x + b.invInertia * this.r2x;
    this.k33 = a.invInertia + b.invInertia;
  }

  prepare(invDt) {
    this.measure();
    if (!this.weld) this.angularImpulse = 0;
    this.maxMotorImpulse = this.motorEnabled ? this.maxMotorTorque / invDt : 0;
    if (!this.motorEnabled) this.motorImpulse = 0;
    // Warm start: re-apply last step's impulses, which are nearly this step's answer.
    this.applyToVelocities(this.impulseX, this.impulseY, this.angularImpulse + this.motorImpulse);
  }

  applyToVelocities(px, py, spin) {
    const a = this.a;
    const b = this.b;
    a.vx -= a.invMass * px;
    a.vy -= a.invMass * py;
    a.omega -= a.invInertia * (this.r1x * py - this.r1y * px + spin);
    b.vx += b.invMass * px;
    b.vy += b.invMass * py;
    b.omega += b.invInertia * (this.r2x * py - this.r2y * px + spin);
  }

  /** The impulse (x, y, spin) that cancels the error (ex, ey, ez): the inverse of the 3-by-3 matrix by Cramer's rule. */
  solveLocked(ex, ey, ez) {
    const cx = this.k22 * this.k33 - this.k23 * this.k23;
    const cy = this.k23 * this.k13 - this.k12 * this.k33;
    const cz = this.k12 * this.k23 - this.k22 * this.k13;
    let det = this.k11 * cx + this.k12 * cy + this.k13 * cz;
    if (det === 0) return { x: 0, y: 0, spin: 0 };
    det = 1 / det;
    const mixed = this.k13 * this.k12 - this.k11 * this.k23;
    return {
      x: det * (ex * cx + ey * cy + ez * cz),
      y: det * (ex * cy + ey * (this.k11 * this.k33 - this.k13 * this.k13) + ez * mixed),
      spin: det * (ex * cz + ey * mixed + ez * (this.k11 * this.k22 - this.k12 * this.k12)),
    };
  }

  /** The impulse (x, y) that cancels the error (ex, ey) when the angle is free. */
  solvePinned(ex, ey) {
    const det = this.k11 * this.k22 - this.k12 * this.k12;
    if (det === 0) return { x: 0, y: 0, spin: 0 };
    return { x: (this.k22 * ex - this.k12 * ey) / det, y: (this.k11 * ey - this.k12 * ex) / det, spin: 0 };
  }

  solve() {
    const a = this.a;
    const b = this.b;
    if (this.motorEnabled && this.k33 > 0) {
      const impulse = -(b.omega - a.omega - this.motorSpeed) / this.k33;
      const old = this.motorImpulse;
      this.motorImpulse = Math.max(-this.maxMotorImpulse, Math.min(this.maxMotorImpulse, old + impulse));
      const applied = this.motorImpulse - old;
      a.omega -= a.invInertia * applied;
      b.omega += b.invInertia * applied;
    }
    const ex = -(b.vx - b.omega * this.r2y - a.vx + a.omega * this.r1y);
    const ey = -(b.vy + b.omega * this.r2x - a.vy - a.omega * this.r1x);
    const impulse = this.weld ? this.solveLocked(ex, ey, -(b.omega - a.omega)) : this.solvePinned(ex, ey);
    this.impulseX += impulse.x;
    this.impulseY += impulse.y;
    this.angularImpulse += impulse.spin;
    this.applyToVelocities(impulse.x, impulse.y, impulse.spin);
  }

  /** Pull the two anchors (and, for a weld, the two angles) back together by moving the bodies themselves. */
  correctPositions() {
    const a = this.a;
    const b = this.b;
    this.measure();
    let ex = -(b.x + this.r2x - a.x - this.r1x);
    let ey = -(b.y + this.r2y - a.y - this.r1y);
    const drift = Math.hypot(ex, ey);
    if (drift > MAX_LINEAR_CORRECTION) {
      ex *= MAX_LINEAR_CORRECTION / drift;
      ey *= MAX_LINEAR_CORRECTION / drift;
    }
    let push;
    if (this.weld) {
      const twist = wrapAngle(b.angle - a.angle - this.referenceAngle);
      push = this.solveLocked(ex, ey, -Math.max(-MAX_ANGULAR_CORRECTION, Math.min(MAX_ANGULAR_CORRECTION, twist)));
    } else {
      push = this.solvePinned(ex, ey);
    }
    a.x -= a.invMass * push.x;
    a.y -= a.invMass * push.y;
    a.angle -= a.invInertia * (this.r1x * push.y - this.r1y * push.x + push.spin);
    b.x += b.invMass * push.x;
    b.y += b.invMass * push.y;
    b.angle += b.invInertia * (this.r2x * push.y - this.r2y * push.x + push.spin);
  }

  finish(invDt) {
    this.recordLoad(Math.hypot(this.impulseX, this.impulseY) * invDt, Math.abs(this.angularImpulse) * invDt);
  }

  /** Move this joint from `oldBody` onto `newBody` (a fragment of it), keeping the same world anchor. */
  rebind(oldBody, newBody) {
    if (this.a === oldBody) {
      this.localA = reanchor(this.localA, oldBody, newBody);
      this.a = newBody;
    }
    if (this.b === oldBody) {
      this.localB = reanchor(this.localB, oldBody, newBody);
      this.b = newBody;
    }
    this.referenceAngle = this.b.angle - this.a.angle;
  }
}

/** Shared by spring and rope: two anchors, one on each body, and the line between them. */
class LineJoint extends Joint {
  constructor(a, b, ax, ay, bx, by) {
    super(a, b);
    this.localA = a.worldToLocal(ax, ay);
    this.localB = b.worldToLocal(bx, by);
    this.impulse = 0;
    this.ux = 0;
    this.uy = 0;
    this.r1x = 0;
    this.r1y = 0;
    this.r2x = 0;
    this.r2y = 0;
    this.mass = 0;
    this.length = Math.hypot(bx - ax, by - ay);
  }

  anchorA() {
    return this.a.localToWorld(this.localA.x, this.localA.y);
  }

  anchorB() {
    return this.b.localToWorld(this.localB.x, this.localB.y);
  }

  /** Update the lever arms and the unit line between the anchors; answers the line's inverse effective mass. */
  measureLine() {
    const a = this.a;
    const b = this.b;
    let cos = Math.cos(a.angle);
    let sin = Math.sin(a.angle);
    this.r1x = this.localA.x * cos - this.localA.y * sin;
    this.r1y = this.localA.x * sin + this.localA.y * cos;
    cos = Math.cos(b.angle);
    sin = Math.sin(b.angle);
    this.r2x = this.localB.x * cos - this.localB.y * sin;
    this.r2y = this.localB.x * sin + this.localB.y * cos;
    const dx = b.x + this.r2x - a.x - this.r1x;
    const dy = b.y + this.r2y - a.y - this.r1y;
    this.length = Math.hypot(dx, dy);
    this.ux = this.length > 1e-6 ? dx / this.length : 0;
    this.uy = this.length > 1e-6 ? dy / this.length : 1;
    const crossA = this.r1x * this.uy - this.r1y * this.ux;
    const crossB = this.r2x * this.uy - this.r2y * this.ux;
    return a.invMass + b.invMass + a.invInertia * crossA * crossA + b.invInertia * crossB * crossB;
  }

  applyAlongLine(impulse) {
    const a = this.a;
    const b = this.b;
    const px = impulse * this.ux;
    const py = impulse * this.uy;
    a.vx -= a.invMass * px;
    a.vy -= a.invMass * py;
    a.omega -= a.invInertia * (this.r1x * py - this.r1y * px);
    b.vx += b.invMass * px;
    b.vy += b.invMass * py;
    b.omega += b.invInertia * (this.r2x * py - this.r2y * px);
  }

  /** How fast the anchors are separating along the line. */
  separationSpeed() {
    const a = this.a;
    const b = this.b;
    const dvx = b.vx - b.omega * this.r2y - a.vx + a.omega * this.r1y;
    const dvy = b.vy + b.omega * this.r2x - a.vy - a.omega * this.r1x;
    return dvx * this.ux + dvy * this.uy;
  }

  correctPositions() {}

  finish(invDt) {
    this.recordLoad(Math.abs(this.impulse) * invDt, 0);
  }

  rebind(oldBody, newBody) {
    if (this.a === oldBody) {
      this.localA = reanchor(this.localA, oldBody, newBody);
      this.a = newBody;
    }
    if (this.b === oldBody) {
      this.localB = reanchor(this.localB, oldBody, newBody);
      this.b = newBody;
    }
  }
}

/** A coil spring: it pulls and pushes toward its rest length, with a bounce frequency and damping. */
export class SpringJoint extends LineJoint {
  constructor(a, b, ax, ay, bx, by, options = {}) {
    super(a, b, ax, ay, bx, by);
    this.kind = 'spring';
    this.restLength = options.restLength ?? this.length;
    this.frequency = options.frequency ?? 3.2;
    this.dampingRatio = options.dampingRatio ?? 0.35;
    this.breakForce = options.breakForce ?? Infinity;
    this.softness = 0;
    this.bias = 0;
  }

  prepare(invDt) {
    const dt = 1 / invDt;
    let invMass = this.measureLine();
    const mass = invMass > 0 ? 1 / invMass : 0;
    const stretch = this.length - this.restLength;
    const angular = 2 * Math.PI * this.frequency;
    const damping = 2 * mass * this.dampingRatio * angular;
    const stiffness = mass * angular * angular;
    const gamma = dt * (damping + dt * stiffness);
    this.softness = gamma > 0 ? 1 / gamma : 0;
    this.bias = stretch * dt * stiffness * this.softness;
    invMass += this.softness;
    this.mass = invMass > 0 ? 1 / invMass : 0;
    this.applyAlongLine(this.impulse);
  }

  solve() {
    const impulse = -this.mass * (this.separationSpeed() + this.bias + this.softness * this.impulse);
    this.impulse += impulse;
    this.applyAlongLine(impulse);
  }
}

/** A rope: slack until its anchors are a rope's length apart, then it only ever pulls. */
export class RopeJoint extends LineJoint {
  constructor(a, b, ax, ay, bx, by, options = {}) {
    super(a, b, ax, ay, bx, by);
    this.kind = 'rope';
    this.maxLength = options.maxLength ?? this.length;
    this.breakForce = options.breakForce ?? Infinity;
    this.taut = false;
    this.bias = 0;
  }

  prepare(invDt) {
    const invMass = this.measureLine();
    this.mass = invMass > 0 ? 1 / invMass : 0;
    const overshoot = this.length - this.maxLength;
    this.taut = overshoot >= 0;
    if (!this.taut) {
      this.impulse = 0;
      return;
    }
    this.bias = Math.min(4, ROPE_CORRECTION_SPEED * invDt * overshoot);
    this.applyAlongLine(this.impulse);
  }

  solve() {
    if (!this.taut) return;
    const impulse = -this.mass * (this.separationSpeed() + this.bias);
    const old = this.impulse;
    this.impulse = Math.min(0, old + impulse);
    this.applyAlongLine(this.impulse - old);
  }
}
