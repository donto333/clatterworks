// A rigid body: one convex shape (circle or polygon) with mass, velocity and a cached world-space
// outline. Everything in the yard that can fall, roll or be bolted together is one of these.

/** A circle shape of the given radius, in metres. */
export function circleShape(radius) {
  return { kind: 'circle', radius };
}

/** A box shape, centred on the body, `width` by `height` metres. */
export function boxShape(width, height) {
  const hw = width / 2;
  const hh = height / 2;
  return polygonShape([
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ]);
}

/** A convex polygon shape. Vertices are local, wound so each edge's outward normal is (edge.y, -edge.x). */
export function polygonShape(vertices) {
  const normals = [];
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const length = Math.hypot(ex, ey) || 1;
    normals.push({ x: ey / length, y: -ex / length });
  }
  let radius = 0;
  for (const v of vertices) radius = Math.max(radius, Math.hypot(v.x, v.y));
  return { kind: 'polygon', vertices, normals, radius };
}

/** Area and moment of inertia (about the origin, per unit density) of a shape. */
function shapeMassProperties(shape) {
  if (shape.kind === 'circle') {
    const area = Math.PI * shape.radius * shape.radius;
    return { area, inertia: 0.5 * area * shape.radius * shape.radius };
  }
  let area = 0;
  let inertia = 0;
  const verts = shape.vertices;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = a.x * b.y - a.y * b.x;
    area += cross / 2;
    inertia += (cross / 12) * (a.x * a.x + a.x * b.x + b.x * b.x + a.y * a.y + a.y * b.y + b.y * b.y);
  }
  return { area: Math.abs(area), inertia: Math.abs(inertia) };
}

export class RigidBody {
  /**
   * @param shape a shape from circleShape, boxShape or polygonShape
   * @param options x, y, angle, density, friction, restitution, isStatic
   */
  constructor(shape, options = {}) {
    this.id = 0;
    this.shape = shape;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.angle = options.angle ?? 0;
    this.vx = 0;
    this.vy = 0;
    this.omega = 0;
    this.forceX = 0;
    this.forceY = 0;
    this.torque = 0;
    this.friction = options.friction ?? 0.6;
    this.restitution = options.restitution ?? 0.1;
    this.linearDamping = options.linearDamping ?? 0.02;
    this.angularDamping = options.angularDamping ?? 0.06;
    this.gravityScale = options.gravityScale ?? 1;
    this.isStatic = options.isStatic ?? false;
    /** A static body that still moves on a script (a quake table): it pushes, and is never pushed. */
    this.isKinematic = false;
    /** The game part this body stands for; the physics never reads it. */
    this.part = null;
    /** The hardest normal impulse this body took in the latest step. */
    this.impact = 0;
    this.mass = 0;
    this.invMass = 0;
    this.inertia = 0;
    this.invInertia = 0;
    this.worldVertices = [];
    this.worldNormals = [];
    this.aabb = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    if (shape.kind === 'polygon') {
      for (let i = 0; i < shape.vertices.length; i += 1) {
        this.worldVertices.push({ x: 0, y: 0 });
        this.worldNormals.push({ x: 0, y: 0 });
      }
    }
    this.setDensity(options.density ?? 1);
    this.updateTransform();
  }

  /** Give the body the mass and inertia of its shape at `density`; a static body weighs nothing to the solver. */
  setDensity(density) {
    const { area, inertia } = shapeMassProperties(this.shape);
    this.mass = area * density;
    this.inertia = inertia * density;
    if (this.isStatic || this.mass <= 0) {
      this.invMass = 0;
      this.invInertia = 0;
    } else {
      this.invMass = 1 / this.mass;
      this.invInertia = 1 / this.inertia;
    }
  }

  /** Recompute the world-space vertices, normals and bounding box from position and angle. */
  updateTransform() {
    const shape = this.shape;
    const box = this.aabb;
    if (shape.kind === 'circle') {
      box.minX = this.x - shape.radius;
      box.maxX = this.x + shape.radius;
      box.minY = this.y - shape.radius;
      box.maxY = this.y + shape.radius;
      return;
    }
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < shape.vertices.length; i += 1) {
      const local = shape.vertices[i];
      const world = this.worldVertices[i];
      world.x = this.x + local.x * cos - local.y * sin;
      world.y = this.y + local.x * sin + local.y * cos;
      if (world.x < minX) minX = world.x;
      if (world.x > maxX) maxX = world.x;
      if (world.y < minY) minY = world.y;
      if (world.y > maxY) maxY = world.y;
      const n = shape.normals[i];
      const wn = this.worldNormals[i];
      wn.x = n.x * cos - n.y * sin;
      wn.y = n.x * sin + n.y * cos;
    }
    box.minX = minX;
    box.minY = minY;
    box.maxX = maxX;
    box.maxY = maxY;
  }

  /** A point given in the body's own frame, in world coordinates. */
  localToWorld(lx, ly) {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    return { x: this.x + lx * cos - ly * sin, y: this.y + lx * sin + ly * cos };
  }

  /** A world point, in the body's own frame. */
  worldToLocal(wx, wy) {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const dx = wx - this.x;
    const dy = wy - this.y;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  }

  /** The velocity of the body's material at a world point. */
  velocityAt(wx, wy) {
    return { x: this.vx - this.omega * (wy - this.y), y: this.vy + this.omega * (wx - this.x) };
  }

  /** Whether a world point lies inside the body's shape. */
  containsPoint(wx, wy) {
    if (this.shape.kind === 'circle') {
      return Math.hypot(wx - this.x, wy - this.y) <= this.shape.radius;
    }
    for (let i = 0; i < this.worldVertices.length; i += 1) {
      const v = this.worldVertices[i];
      const n = this.worldNormals[i];
      if ((wx - v.x) * n.x + (wy - v.y) * n.y > 0) return false;
    }
    return true;
  }

  /** Push the body with an instant impulse at a world point. */
  applyImpulse(ix, iy, wx, wy) {
    if (this.invMass === 0) return;
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    this.omega += ((wx - this.x) * iy - (wy - this.y) * ix) * this.invInertia;
  }

  /** Add a force for the coming step, acting at a world point. */
  applyForce(fx, fy, wx, wy) {
    this.forceX += fx;
    this.forceY += fy;
    this.torque += (wx - this.x) * fy - (wy - this.y) * fx;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }
}
