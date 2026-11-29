// The build tools: what the pointer does while the yard is paused. Each tool turns clicks and
// drags into blueprint edits (lay a beam, hang a wheel, rivet an overlap, stretch a spring, move
// an assembly, erase), snapping to a quarter-metre grid and to the ends of beams, and offers a
// ghost preview so the player sees exactly what a click will build and what it will cost.

import { BEAM_MAX_LENGTH, BEAM_MIN_LENGTH, LINK_TOOLS, PART_CATALOG, linkCost, partCost } from '../parts/part-catalog.js';
import { beamEnds } from './blueprint.js';

const GRID = 0.25;
const SNAP_REACH = 0.34;
const ROTATE_STEP = Math.PI / 12;

function snapToGrid(value) {
  return Math.round(value / GRID) * GRID;
}

export class BuildTools {
  /**
   * @param host the game: { blueprint, level, site, commit(edit), refuse(message) }
   */
  constructor(host) {
    this.host = host;
    /** The selected tool: a part kind, a link tool, 'hand' or 'erase'. */
    this.tool = 'hand';
    /** The angle a dropped or mounted part will be set down at. */
    this.rotation = 0;
    this.pointer = { x: 0, y: 0 };
    /** Where a drag began (a beam's first end, a line's first anchor), or null. */
    this.dragStart = null;
    /** The assembly being moved by the hand: { partId, lastX, lastY }. */
    this.moving = null;
  }

  selectTool(tool) {
    this.tool = tool;
    this.dragStart = null;
    this.moving = null;
  }

  rotate(direction) {
    this.rotation += direction * ROTATE_STEP;
  }

  /** The placement style of the selected tool: 'beam', 'drop', 'axle', 'mount', 'tether', 'joint', 'line', 'hand' or 'erase'. */
  toolStyle() {
    if (this.tool === 'hand' || this.tool === 'erase') return this.tool;
    if (this.tool === 'rivet' || this.tool === 'pivot') return 'joint';
    if (this.tool === 'spring' || this.tool === 'rope') return 'line';
    return PART_CATALOG[this.tool].placement;
  }

  /** The handy points a new part can snap to: beam ends and middles, and wheel hubs. */
  snapPoints() {
    const points = [];
    for (const part of this.host.blueprint.parts) {
      if (PART_CATALOG[part.kind].placement === 'beam') {
        const ends = beamEnds(part);
        points.push(ends[0], ends[1], { x: part.x, y: part.y });
      } else {
        points.push({ x: part.x, y: part.y });
      }
    }
    return points;
  }

  /** Snap a world point to the nearest handy point within reach, else to the grid. */
  snap(x, y) {
    let best = null;
    let bestDistance = SNAP_REACH;
    for (const point of this.snapPoints()) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = point;
      }
    }
    if (best !== null) return { x: best.x, y: best.y, snapped: true };
    return { x: snapToGrid(x), y: snapToGrid(y), snapped: false };
  }

  inBuildZone(x, y) {
    const zone = this.host.level.buildZone;
    return x >= zone.minX && x <= zone.maxX && y >= zone.minY && y <= zone.maxY;
  }

  affordable(cost) {
    return this.host.blueprint.totalCost() + cost <= this.host.level.budget;
  }

  /** The far end of a beam being dragged: snapped, and pulled in to the longest beam allowed. */
  beamEnd() {
    const start = this.dragStart;
    let end = this.snap(this.pointer.x, this.pointer.y);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length > BEAM_MAX_LENGTH) {
      const scale = BEAM_MAX_LENGTH / length;
      end = { x: start.x + (end.x - start.x) * scale, y: start.y + (end.y - start.y) * scale, snapped: false };
    }
    return end;
  }

  /** What a click or release would build right now, for the renderer: null when the tool shows nothing. */
  ghost() {
    const style = this.toolStyle();
    const blueprint = this.host.blueprint;
    const p = this.pointer;
    if (style === 'beam') {
      if (this.dragStart === null) {
        const at = this.snap(p.x, p.y);
        return { type: 'joint', kind: 'rivet', x: at.x, y: at.y, valid: this.inBuildZone(at.x, at.y), snaps: at.snapped ? [at] : [] };
      }
      const start = this.dragStart;
      const end = this.beamEnd();
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const part = { kind: this.tool, x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, angle: Math.atan2(end.y - start.y, end.x - start.x), length: Math.max(length, 0.05) };
      const cost = partCost(part);
      const valid = length >= BEAM_MIN_LENGTH && this.inBuildZone(end.x, end.y) && this.affordable(cost);
      return { type: 'part', part, valid, label: `${length.toFixed(2)} m · $${cost}`, snaps: [start, end].filter((point) => point.snapped) };
    }
    if (style === 'drop' || style === 'axle' || style === 'mount' || style === 'tether') {
      const at = style === 'drop' ? { x: snapToGrid(p.x), y: snapToGrid(p.y), snapped: false } : this.snap(p.x, p.y);
      const entry = PART_CATALOG[this.tool];
      const needsHost = style === 'mount' || style === 'tether';
      const hasHost = blueprint.structuralPartsAt(at.x, at.y).length > 0;
      const angle = style === 'axle' || style === 'tether' ? 0 : this.rotation;
      const y = style === 'tether' ? at.y - entry.tether - entry.radius : at.y;
      const valid = this.inBuildZone(at.x, at.y) && this.affordable(entry.cost) && (!needsHost || hasHost);
      const label = needsHost && !hasHost ? 'Click on a beam' : `$${entry.cost}`;
      const ghost = { type: 'part', part: { kind: this.tool, x: at.x, y, angle }, valid, label, snaps: at.snapped ? [at] : [] };
      if (style === 'tether') ghost.snaps.push({ x: at.x, y: at.y });
      return ghost;
    }
    if (style === 'joint') {
      const under = blueprint.structuralPartsAt(p.x, p.y).length;
      const valid = (under >= 2 || (under === 1 && this.host.site.groundAt(p.x, p.y))) && this.affordable(LINK_TOOLS[this.tool].cost);
      return { type: 'joint', kind: this.tool, x: p.x, y: p.y, valid };
    }
    if (style === 'line') {
      if (this.dragStart === null) return { type: 'joint', kind: 'pivot', x: p.x, y: p.y, valid: blueprint.partAt(p.x, p.y) !== null || this.host.site.groundAt(p.x, p.y) };
      const cost = linkCost({ kind: this.tool, ax: this.dragStart.x, ay: this.dragStart.y, bx: p.x, by: p.y });
      const endOk = blueprint.partAt(p.x, p.y) !== null || this.host.site.groundAt(p.x, p.y);
      return { type: 'line', kind: this.tool, ax: this.dragStart.x, ay: this.dragStart.y, bx: p.x, by: p.y, valid: endOk && this.affordable(cost), label: `$${cost}` };
    }
    return null;
  }

  /**
   * The part the hand or the eraser would act on: under the pointer, and the player's own. The
   * hand may also pick up a fixture the challenge marks movable (the cargo, to load it on a cart).
   */
  hoveredPart() {
    const part = this.host.blueprint.partAt(this.pointer.x, this.pointer.y);
    if (part === null) return null;
    if (!part.fixture) return part;
    return part.movable && this.tool === 'hand' ? part : null;
  }

  pointerMove(x, y) {
    this.pointer = { x, y };
    if (this.moving !== null) {
      const dx = snapToGrid(x - this.moving.lastX);
      const dy = snapToGrid(y - this.moving.lastY);
      if (dx !== 0 || dy !== 0) {
        const { partId } = this.moving;
        const moved = this.host.commit((blueprint) => {
          blueprint.moveAssembly(partId, dx, dy, this.host.site);
          const group = blueprint.assemblyOf(partId);
          return blueprint.parts.every((part) => !group.has(part.id) || this.inBuildZone(part.x, part.y));
        }, { quiet: true, mergeUndo: this.moving.moved });
        if (moved) {
          this.moving.lastX += dx;
          this.moving.lastY += dy;
          this.moving.moved = true;
        }
      }
    }
  }

  pointerDown(x, y) {
    this.pointer = { x, y };
    const style = this.toolStyle();
    const host = this.host;
    if (style === 'beam') {
      const at = this.snap(x, y);
      if (!this.inBuildZone(at.x, at.y)) return host.refuse('Build inside the dashed zone');
      this.dragStart = at;
    } else if (style === 'line') {
      if (host.blueprint.partAt(x, y) === null && !host.site.groundAt(x, y)) return host.refuse('Start on a part or the ground');
      this.dragStart = { x, y };
    } else if (style === 'hand') {
      const part = this.hoveredPart();
      if (part !== null) this.moving = { partId: part.id, lastX: x, lastY: y, moved: false };
    } else if (style === 'erase') {
      this.eraseAt(x, y);
    } else if (style === 'joint') {
      this.placeJoint(x, y);
    } else {
      this.placeSinglePart(style, x, y);
    }
    return undefined;
  }

  pointerUp(x, y) {
    this.pointer = { x, y };
    const style = this.toolStyle();
    const host = this.host;
    if (this.moving !== null) {
      this.moving = null;
      return;
    }
    if (this.dragStart === null) return;
    const start = this.dragStart;
    const end = style === 'beam' ? this.beamEnd() : null;
    this.dragStart = null;
    if (style === 'beam') {
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      if (length < BEAM_MIN_LENGTH) return;
      if (!this.inBuildZone(end.x, end.y)) {
        host.refuse('Build inside the dashed zone');
        return;
      }
      const kind = this.tool;
      if (!this.affordable(partCost({ kind, length }))) {
        host.refuse('Over budget');
        return;
      }
      host.commit((blueprint) => blueprint.placeBeam(kind, start.x, start.y, end.x, end.y, host.site) !== null);
    } else if (style === 'line') {
      const kind = this.tool;
      if (!this.affordable(linkCost({ kind, ax: start.x, ay: start.y, bx: x, by: y }))) {
        host.refuse('Over budget');
        return;
      }
      const made = host.commit((blueprint) => blueprint.placeLine(kind, start.x, start.y, x, y, host.site) !== null);
      if (!made) host.refuse('End on another part or the ground');
    }
  }

  placeSinglePart(style, x, y) {
    const host = this.host;
    const kind = this.tool;
    const entry = PART_CATALOG[kind];
    const at = style === 'drop' ? { x: snapToGrid(x), y: snapToGrid(y) } : this.snap(x, y);
    if (!this.inBuildZone(at.x, at.y)) return host.refuse('Build inside the dashed zone');
    if (!this.affordable(entry.cost)) return host.refuse('Over budget');
    const rotation = this.rotation;
    const made = host.commit((blueprint) => {
      if (style === 'drop') return blueprint.dropPart(kind, at.x, at.y, rotation) !== null;
      if (style === 'axle') return blueprint.placeAxle(kind, at.x, at.y) !== null;
      if (style === 'mount') return blueprint.placeMount(kind, at.x, at.y, rotation) !== null;
      return blueprint.placeTether(kind, at.x, at.y) !== null;
    });
    if (!made) host.refuse(`A ${entry.label.toLowerCase()} needs a beam to hold on to`);
    return made;
  }

  placeJoint(x, y) {
    const host = this.host;
    const kind = this.tool;
    if (!this.affordable(LINK_TOOLS[kind].cost)) return host.refuse('Over budget');
    const made = host.commit((blueprint) => blueprint.placeJoint(kind, x, y, host.site) !== null);
    if (!made) host.refuse('Click where two parts overlap');
    return made;
  }

  /** Erase the player's part or link under a point. */
  eraseAt(x, y) {
    const host = this.host;
    const link = host.blueprint.linkNear(x, y, 0.22);
    if (link !== null && !link.fixture && !link.powered && !link.unbreakable) {
      return host.commit((blueprint) => {
        blueprint.removeLink(link.id);
        return true;
      });
    }
    const part = host.blueprint.partAt(x, y);
    if (part === null) return false;
    if (part.fixture) return host.refuse('That belongs to the challenge');
    return host.commit((blueprint) => {
      blueprint.removePart(part.id);
      return true;
    });
  }
}
