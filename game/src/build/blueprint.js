// The blueprint: the player's design as plain data, a list of parts and the links (rivets,
// pivots, springs, ropes) between them. Building edits the blueprint; pressing play assembles a
// fresh physics yard from it, and rewinding throws that yard away and keeps the blueprint. It is
// also what is saved, undone and costed.

import { BEAM_MAX_LENGTH, BEAM_MIN_LENGTH, BEAM_THICKNESS, LINK_TOOLS, PART_CATALOG, isStructural, linkCost, partCost } from '../parts/part-catalog.js';

/** The id a link uses for "the ground" in place of a part. */
export const GROUND = 0;
const JOINT_MERGE_DISTANCE = 0.3;
const MAX_RIVETS_PER_BEAM_END = 3;

/** A world point in a part's own frame. */
export function toPartSpace(part, x, y) {
  const cos = Math.cos(part.angle);
  const sin = Math.sin(part.angle);
  const dx = x - part.x;
  const dy = y - part.y;
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
}

/** Whether a world point lies on a part, with `slack` metres of forgiveness. */
export function partContainsPoint(part, x, y, slack = 0) {
  const entry = PART_CATALOG[part.kind];
  const local = toPartSpace(part, x, y);
  if (entry.placement === 'beam') {
    return Math.abs(local.x) <= part.length / 2 + slack && Math.abs(local.y) <= BEAM_THICKNESS / 2 + slack;
  }
  if (entry.radius !== undefined) return Math.hypot(local.x, local.y) <= entry.radius + slack;
  return Math.abs(local.x) <= entry.width / 2 + slack && Math.abs(local.y) <= entry.height / 2 + slack;
}

/** The two ends of a beam part, in world space. */
export function beamEnds(part) {
  const hx = (Math.cos(part.angle) * part.length) / 2;
  const hy = (Math.sin(part.angle) * part.length) / 2;
  return [
    { x: part.x - hx, y: part.y - hy },
    { x: part.x + hx, y: part.y + hy },
  ];
}

export class Blueprint {
  constructor() {
    this.parts = [];
    this.links = [];
    this.nextId = 1;
  }

  /** A deep copy as plain JSON-ready data: what undo keeps and what is saved. */
  serialize() {
    return JSON.stringify({ parts: this.parts, links: this.links, nextId: this.nextId });
  }

  static deserialize(text) {
    const data = JSON.parse(text);
    const blueprint = new Blueprint();
    blueprint.parts = data.parts ?? [];
    blueprint.links = data.links ?? [];
    blueprint.nextId = data.nextId ?? 1;
    return blueprint;
  }

  partById(id) {
    return this.parts.find((part) => part.id === id) ?? null;
  }

  /** What the player has spent: fixtures the challenge supplied are free. */
  totalCost() {
    let cost = 0;
    for (const part of this.parts) cost += partCost(part);
    for (const link of this.links) cost += linkCost(link);
    return cost;
  }

  /** How many parts the player placed of one kind. */
  countOfKind(kind) {
    return this.parts.filter((part) => part.kind === kind && !part.fixture).length;
  }

  /** The parts under a world point that other things can be fastened to, newest first. */
  structuralPartsAt(x, y, ignoreId = -1) {
    const found = [];
    for (let i = this.parts.length - 1; i >= 0; i -= 1) {
      const part = this.parts[i];
      if (part.id !== ignoreId && isStructural(part.kind) && partContainsPoint(part, x, y)) found.push(part);
    }
    return found;
  }

  /** The newest part of any kind under a world point, or null. */
  partAt(x, y, slack = 0.05) {
    for (let i = this.parts.length - 1; i >= 0; i -= 1) {
      if (partContainsPoint(this.parts[i], x, y, slack)) return this.parts[i];
    }
    return null;
  }

  addPartRecord(kind, x, y, angle, extra = {}) {
    const part = { id: this.nextId, kind, x, y, angle, ...extra };
    this.nextId += 1;
    this.parts.push(part);
    return part;
  }

  addLinkRecord(link) {
    link.id = this.nextId;
    this.nextId += 1;
    this.links.push(link);
    return link;
  }

  /** The rivet or pivot already joining two parts near a point, or null. */
  jointBetween(a, b, x, y) {
    for (const link of this.links) {
      if (link.kind !== 'rivet' && link.kind !== 'pivot') continue;
      const samePair = (link.a === a && link.b === b) || (link.a === b && link.b === a);
      if (samePair && Math.hypot(link.x - x, link.y - y) <= JOINT_MERGE_DISTANCE) return link;
    }
    return null;
  }

  /**
   * Lay a beam from one point to another and rivet it wherever it meets what is already there:
   * each of its ends to the parts (or the ground) under it, and the ends of older beams that
   * now rest on it. `site.groundAt(x, y)` says where the ground is solid.
   */
  placeBeam(kind, x1, y1, x2, y2, site, extra = {}) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < BEAM_MIN_LENGTH || length > BEAM_MAX_LENGTH + 1e-6) return null;
    const beam = this.addPartRecord(kind, (x1 + x2) / 2, (y1 + y2) / 2, Math.atan2(y2 - y1, x2 - x1), { length, ...extra });
    for (const end of beamEnds(beam)) {
      const hosts = this.structuralPartsAt(end.x, end.y, beam.id).slice(0, MAX_RIVETS_PER_BEAM_END);
      for (const host of hosts) {
        this.addLinkRecord({ kind: 'rivet', a: host.id, b: beam.id, x: end.x, y: end.y, builtIn: true, fixture: extra.fixture });
      }
      if (hosts.length === 0 && site.groundAt(end.x, end.y)) {
        this.addLinkRecord({ kind: 'rivet', a: GROUND, b: beam.id, x: end.x, y: end.y, builtIn: true, fixture: extra.fixture });
      }
    }
    for (const other of this.parts) {
      if (other === beam || PART_CATALOG[other.kind].placement !== 'beam') continue;
      for (const end of beamEnds(other)) {
        if (partContainsPoint(beam, end.x, end.y) && this.jointBetween(other.id, beam.id, end.x, end.y) === null) {
          this.addLinkRecord({ kind: 'rivet', a: beam.id, b: other.id, x: end.x, y: end.y, builtIn: true, fixture: extra.fixture });
        }
      }
    }
    return beam;
  }

  /** Set a loose part down. A keg set on a beam is strapped to it. */
  dropPart(kind, x, y, angle = 0, extra = {}) {
    const part = this.addPartRecord(kind, x, y, angle, extra);
    if (kind === 'keg') {
      const host = this.structuralPartsAt(x, y, part.id)[0];
      if (host !== undefined) this.addLinkRecord({ kind: 'rivet', a: host.id, b: part.id, x, y, builtIn: true, fixture: extra.fixture });
    }
    return part;
  }

  /** Hang a wheel on an axle through the part under it (or leave it loose where there is none). */
  placeAxle(kind, x, y, extra = {}) {
    const wheel = this.addPartRecord(kind, x, y, 0, extra);
    const host = this.structuralPartsAt(x, y, wheel.id)[0];
    if (host !== undefined) {
      this.addLinkRecord({ kind: 'pivot', a: host.id, b: wheel.id, x, y, builtIn: true, powered: kind === 'motorWheel', fixture: extra.fixture });
    }
    return wheel;
  }

  /** Bolt a part (a rocket) rigidly onto the part under it; null where there is nothing to bolt to. */
  placeMount(kind, x, y, angle, extra = {}) {
    const host = this.structuralPartsAt(x, y)[0];
    if (host === undefined) return null;
    const mounted = this.addPartRecord(kind, x, y, angle, extra);
    this.addLinkRecord({ kind: 'rivet', a: host.id, b: mounted.id, x, y, builtIn: true, unbreakable: true, fixture: extra.fixture });
    return mounted;
  }

  /** Tie a balloon to the part under the point; it floats a tether's length above. */
  placeTether(kind, x, y, extra = {}) {
    const host = this.structuralPartsAt(x, y)[0];
    if (host === undefined) return null;
    const entry = PART_CATALOG[kind];
    const floater = this.addPartRecord(kind, x, y - entry.tether - entry.radius, 0, extra);
    this.addLinkRecord({ kind: 'rope', a: host.id, b: floater.id, ax: x, ay: y, bx: x, by: y - entry.tether, builtIn: true, fixture: extra.fixture });
    return floater;
  }

  /**
   * Fasten two overlapping parts (or a part and the ground) at a point with a rivet or a pivot.
   * Where that pair is already joined there, the joint just changes kind. Null when nothing overlaps.
   */
  placeJoint(kind, x, y, site, extra = {}) {
    const under = this.structuralPartsAt(x, y);
    let a;
    let b;
    if (under.length >= 2) {
      a = under[1].id;
      b = under[0].id;
    } else if (under.length === 1 && site.groundAt(x, y)) {
      a = GROUND;
      b = under[0].id;
    } else {
      return null;
    }
    const existing = this.jointBetween(a, b, x, y);
    if (existing !== null) {
      if (existing.kind === kind || existing.powered || existing.unbreakable) return null;
      existing.kind = kind;
      return existing;
    }
    return this.addLinkRecord({ kind, a, b, x, y, ...extra });
  }

  /** Stretch a spring or a rope between what lies under two points; one end may be the ground. */
  placeLine(kind, ax, ay, bx, by, site, extra = {}) {
    const partA = this.partAt(ax, ay);
    const partB = this.partAt(bx, by);
    const a = partA !== null ? partA.id : site.groundAt(ax, ay) ? GROUND : null;
    const b = partB !== null ? partB.id : site.groundAt(bx, by) ? GROUND : null;
    if (a === null || b === null || a === b) return null;
    if (Math.hypot(bx - ax, by - ay) < 0.4) return null;
    return this.addLinkRecord({ kind, a, b, ax, ay, bx, by, ...extra });
  }

  /** Remove a part with every link on it, and whatever was bolted or tied to it alone. */
  removePart(id) {
    const dependents = [];
    for (const link of this.links) {
      if (!link.builtIn) continue;
      const other = link.a === id ? link.b : link.b === id ? link.a : null;
      if (other === null || other === GROUND) continue;
      const kind = this.partById(other)?.kind;
      if (kind === 'thruster' || kind === 'balloon') dependents.push(other);
    }
    this.parts = this.parts.filter((part) => part.id !== id);
    this.links = this.links.filter((link) => link.a !== id && link.b !== id);
    for (const dependent of dependents) this.removePart(dependent);
  }

  removeLink(id) {
    this.links = this.links.filter((link) => link.id !== id);
  }

  /** The link (joint, spring or rope) nearest a world point within `reach`, or null. */
  linkNear(x, y, reach = 0.3) {
    let best = null;
    let bestDistance = reach;
    for (const link of this.links) {
      let distance;
      if (link.kind === 'rivet' || link.kind === 'pivot') {
        distance = Math.hypot(link.x - x, link.y - y);
      } else {
        const dx = link.bx - link.ax;
        const dy = link.by - link.ay;
        const t = Math.max(0, Math.min(1, ((x - link.ax) * dx + (y - link.ay) * dy) / (dx * dx + dy * dy || 1)));
        distance = Math.hypot(link.ax + t * dx - x, link.ay + t * dy - y);
      }
      if (distance < bestDistance) {
        bestDistance = distance;
        best = link;
      }
    }
    return best;
  }

  /** The ids of every part joined, directly or through others, to the given one. */
  assemblyOf(id) {
    const group = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const link of this.links) {
        if (link.a === GROUND || link.b === GROUND) continue;
        if (group.has(link.a) !== group.has(link.b)) {
          group.add(link.a);
          group.add(link.b);
          grew = true;
        }
      }
    }
    return group;
  }

  /** Slide a whole assembly by (dx, dy); rivets into the ground let go where the ground is no longer under them. */
  moveAssembly(id, dx, dy, site) {
    const group = this.assemblyOf(id);
    for (const part of this.parts) {
      if (group.has(part.id)) {
        part.x += dx;
        part.y += dy;
      }
    }
    const kept = [];
    for (const link of this.links) {
      const touches = group.has(link.a) || group.has(link.b);
      if (touches) {
        if (link.x !== undefined) {
          link.x += dx;
          link.y += dy;
          if (link.a === GROUND && !site.groundAt(link.x, link.y)) continue;
        } else {
          if (group.has(link.a)) {
            link.ax += dx;
            link.ay += dy;
          }
          if (group.has(link.b)) {
            link.bx += dx;
            link.by += dy;
          }
        }
      }
      kept.push(link);
    }
    this.links = kept;
  }

  /** Remove everything the player built, keeping the challenge's fixtures. */
  clearPlayerWork() {
    const doomed = this.parts.filter((part) => !part.fixture).map((part) => part.id);
    for (const id of doomed) this.removePart(id);
    this.links = this.links.filter((link) => link.fixture);
  }
}

/** The name a tool shows for itself: a part's label or a link tool's. */
export function toolLabel(tool) {
  return (PART_CATALOG[tool] ?? LINK_TOOLS[tool])?.label ?? tool;
}
