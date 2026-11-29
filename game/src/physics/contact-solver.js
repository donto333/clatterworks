// The contact constraint between two touching bodies: it remembers the impulses it applied last
// step (so stacks settle instead of jittering), stops the bodies sinking into each other and
// applies friction along the surface. Solved by sequential impulses.

const PENETRATION_SLOP = 0.012;
const PUSH_OUT_RATE = 0.2;
const MAX_PUSH_OUT_SPEED = 3.5;
const BOUNCE_THRESHOLD = 1.2;
/** No single contact point pushes harder than this in one step: a backstop against two rigid constraints that cannot both be met. */
const MAX_NORMAL_IMPULSE = 160;

export class ContactConstraint {
  constructor(a, b) {
    this.a = a;
    this.b = b;
    this.nx = 0;
    this.ny = 0;
    this.points = [];
    this.friction = Math.sqrt(a.friction * b.friction);
    this.restitution = Math.max(a.restitution, b.restitution);
    /** The step this contact was last seen overlapping, so stale ones can be dropped. */
    this.lastSeenStep = 0;
    /** True on the first step two bodies touch: an impact rather than a resting contact. */
    this.isNew = true;
  }

  /** Take the fresh manifold, carrying over the accumulated impulses of points that are still the same feature. */
  refresh(manifold) {
    const fresh = [];
    for (const p of manifold.points) {
      let normalImpulse = 0;
      let tangentImpulse = 0;
      for (const old of this.points) {
        if (old.feature === p.feature) {
          normalImpulse = old.normalImpulse;
          tangentImpulse = old.tangentImpulse;
          break;
        }
      }
      fresh.push({
        x: p.x,
        y: p.y,
        depth: p.depth,
        feature: p.feature,
        normalImpulse,
        tangentImpulse,
        normalMass: 0,
        tangentMass: 0,
        bias: 0,
        r1x: 0,
        r1y: 0,
        r2x: 0,
        r2y: 0,
      });
    }
    this.points = fresh;
    this.nx = manifold.nx;
    this.ny = manifold.ny;
  }

  /** Work out each point's effective mass and push-out speed, then re-apply last step's impulses. */
  prepare(invDt) {
    const a = this.a;
    const b = this.b;
    const nx = this.nx;
    const ny = this.ny;
    const tx = -ny;
    const ty = nx;
    for (const p of this.points) {
      p.r1x = p.x - a.x;
      p.r1y = p.y - a.y;
      p.r2x = p.x - b.x;
      p.r2y = p.y - b.y;
      const rn1 = p.r1x * ny - p.r1y * nx;
      const rn2 = p.r2x * ny - p.r2y * nx;
      const kNormal = a.invMass + b.invMass + a.invInertia * rn1 * rn1 + b.invInertia * rn2 * rn2;
      p.normalMass = kNormal > 0 ? 1 / kNormal : 0;
      const rt1 = p.r1x * ty - p.r1y * tx;
      const rt2 = p.r2x * ty - p.r2y * tx;
      const kTangent = a.invMass + b.invMass + a.invInertia * rt1 * rt1 + b.invInertia * rt2 * rt2;
      p.tangentMass = kTangent > 0 ? 1 / kTangent : 0;

      p.bias = Math.min(MAX_PUSH_OUT_SPEED, PUSH_OUT_RATE * invDt * Math.max(0, p.depth - PENETRATION_SLOP));
      const dvx = b.vx - b.omega * p.r2y - a.vx + a.omega * p.r1y;
      const dvy = b.vy + b.omega * p.r2x - a.vy - a.omega * p.r1x;
      const approach = dvx * nx + dvy * ny;
      if (approach < -BOUNCE_THRESHOLD) p.bias = Math.max(p.bias, -this.restitution * approach);

      const px = p.normalImpulse * nx + p.tangentImpulse * tx;
      const py = p.normalImpulse * ny + p.tangentImpulse * ty;
      a.vx -= a.invMass * px;
      a.vy -= a.invMass * py;
      a.omega -= a.invInertia * (p.r1x * py - p.r1y * px);
      b.vx += b.invMass * px;
      b.vy += b.invMass * py;
      b.omega += b.invInertia * (p.r2x * py - p.r2y * px);
    }
  }

  /** One pass of the solver: cancel the approach speed at each point, then rub with friction. */
  solve() {
    const a = this.a;
    const b = this.b;
    const nx = this.nx;
    const ny = this.ny;
    const tx = -ny;
    const ty = nx;
    for (const p of this.points) {
      let dvx = b.vx - b.omega * p.r2y - a.vx + a.omega * p.r1y;
      let dvy = b.vy + b.omega * p.r2x - a.vy - a.omega * p.r1x;
      let impulse = p.normalMass * (p.bias - (dvx * nx + dvy * ny));
      const oldNormal = p.normalImpulse;
      p.normalImpulse = Math.min(MAX_NORMAL_IMPULSE, Math.max(oldNormal + impulse, 0));
      impulse = p.normalImpulse - oldNormal;
      let px = impulse * nx;
      let py = impulse * ny;
      a.vx -= a.invMass * px;
      a.vy -= a.invMass * py;
      a.omega -= a.invInertia * (p.r1x * py - p.r1y * px);
      b.vx += b.invMass * px;
      b.vy += b.invMass * py;
      b.omega += b.invInertia * (p.r2x * py - p.r2y * px);

      dvx = b.vx - b.omega * p.r2y - a.vx + a.omega * p.r1y;
      dvy = b.vy + b.omega * p.r2x - a.vy - a.omega * p.r1x;
      impulse = p.tangentMass * -(dvx * tx + dvy * ty);
      const grip = this.friction * p.normalImpulse;
      const oldTangent = p.tangentImpulse;
      p.tangentImpulse = Math.max(-grip, Math.min(grip, oldTangent + impulse));
      impulse = p.tangentImpulse - oldTangent;
      px = impulse * tx;
      py = impulse * ty;
      a.vx -= a.invMass * px;
      a.vy -= a.invMass * py;
      a.omega -= a.invInertia * (p.r1x * py - p.r1y * px);
      b.vx += b.invMass * px;
      b.vy += b.invMass * py;
      b.omega += b.invInertia * (p.r2x * py - p.r2y * px);
    }
  }

  /** The total normal impulse this contact carried in the latest step: how hard the bodies pressed or hit. */
  totalNormalImpulse() {
    let sum = 0;
    for (const p of this.points) sum += p.normalImpulse;
    return sum;
  }
}
