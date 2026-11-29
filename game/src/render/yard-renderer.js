// Draws the yard each frame: backdrop, terrain, the challenge's markers (build zone, goal flag,
// height line, crane), every part with its shadow, ropes and springs, rivet heads coloured by
// stress, the effects, and the build ghost under the cursor.


const SHADOW_OFFSET_X = 0.1;
const SHADOW_OFFSET_Y = 0.16;
const LABEL_FONT = '"Trebuchet MS", "Segoe UI", sans-serif';

/** Below this stress a beam shows no glow: resting loads stay quiet. */
const STRESS_VISIBLE = 0.3;

/** The highest stress on any breakable joint of each body: how close that part is to tearing loose. */
function measureBeamLoads(joints) {
  const load = new Map();
  for (const joint of joints) {
    if (joint.breakForce === Infinity && joint.breakTorque === Infinity) continue;
    for (const body of [joint.a, joint.b]) {
      if (joint.stress > (load.get(body) ?? 0)) load.set(body, joint.stress);
    }
  }
  return load;
}

/**
 * Stress vision: a part under load glows over its own texture, amber for a working load
 * through to hot red as its rivets near their limit, so the load path through a build shows.
 */
function paintStressGlow(ctx, scale, part, stress) {
  const heat = Math.min(1, (stress - STRESS_VISIBLE) / (1 - STRESS_VISIBLE));
  const green = Math.round(190 - 160 * heat);
  ctx.save();
  tracePartSilhouette(ctx, scale, part);
  ctx.globalAlpha = 0.08 + 0.3 * heat;
  ctx.fillStyle = `rgb(255,${green},40)`;
  ctx.fill();
  ctx.globalAlpha = 0.35 + 0.5 * heat;
  ctx.strokeStyle = `rgb(255,${Math.round(green * 0.8)},30)`;
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.stroke();
  ctx.restore();
}

class YardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.textures = createMaterialTextures(this.ctx);
    this.backdrop = new BackdropPainter();
    this.width = 0;
    this.height = 0;
    this.pixelRatio = 1;
  }

  /** Match the canvas's pixel size to its CSS size and the screen's pixel ratio. */
  resize(pixelRatio = window.devicePixelRatio || 1) {
    this.pixelRatio = pixelRatio;
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.pixelRatio);
    this.canvas.height = Math.round(this.height * this.pixelRatio);
  }

  /** Draw one frame of `scene`: { level, sim, mode, time, camera, effects, ghost, hoverPart, hoverLink, pointer }. */
  draw(scene) {
    const ctx = this.ctx;
    const { camera, level, sim } = scene;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    this.backdrop.paint(ctx, this.width, this.height, camera.x, camera.y, scene.time);

    const origin = camera.origin();
    const shake = scene.effects.shake * camera.zoom;
    const shakeX = shake > 0 ? Math.sin(scene.time * 91) * shake : 0;
    const shakeY = shake > 0 ? Math.cos(scene.time * 77) * shake : 0;
    ctx.save();
    ctx.translate(Math.round(origin.x + shakeX), Math.round(origin.y + shakeY));
    const zoom = camera.zoom;

    this.drawWater(ctx, zoom, level, scene.time);
    this.drawTerrain(ctx, zoom, sim);
    this.drawChallengeMarkers(ctx, zoom, scene);
    this.drawShadows(ctx, zoom, sim);
    this.drawSpeedStreaks(ctx, zoom, sim);
    this.drawParts(ctx, zoom, sim, scene);
    this.drawLinks(ctx, zoom, sim);
    this.drawJointHeads(ctx, zoom, sim);
    ctx.save();
    ctx.scale(zoom, zoom);
    scene.effects.draw(ctx);
    ctx.restore();
    this.drawGrabLine(ctx, zoom, sim);
    if (scene.mode === 'build') this.drawGhost(ctx, zoom, scene);
    ctx.restore();
    this.drawVignette(ctx);
  }

  drawWater(ctx, zoom, level, time) {
    const water = level.water;
    if (!water) return;
    const left = water.minX * zoom;
    const right = water.maxX * zoom;
    const top = water.y * zoom;
    ctx.fillStyle = 'rgba(62,146,190,0.82)';
    ctx.beginPath();
    ctx.moveTo(left, top);
    for (let x = left; x <= right; x += 8) ctx.lineTo(x, top + Math.sin(x * 0.05 + time * 2.4) * 3);
    ctx.lineTo(right, top + 6 * zoom);
    ctx.lineTo(left, top + 6 * zoom);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,244,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = left; x <= right; x += 8) {
      const y = top + Math.sin(x * 0.05 + time * 2.4) * 3;
      if (x === left) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  drawTerrain(ctx, zoom, sim) {
    for (const body of sim.terrain) {
      const slab = body.part.slab;
      const width = slab.width * zoom;
      const height = slab.height * zoom;
      ctx.save();
      ctx.translate(body.x * zoom, body.y * zoom);
      ctx.rotate(body.angle);
      if (slab.look === 'table') {
        ctx.fillStyle = '#4c535e';
        ctx.fillRect(-width / 2, -height / 2, width, height);
        // Hazard chevrons along the edge of anything that moves or slopes.
        ctx.save();
        ctx.beginPath();
        ctx.rect(-width / 2, -height / 2, width, Math.min(height, zoom * 0.26));
        ctx.clip();
        ctx.fillStyle = '#f2c230';
        ctx.fillRect(-width / 2, -height / 2, width, height);
        ctx.fillStyle = '#2b2b2b';
        for (let x = -width / 2 - height; x < width / 2; x += zoom * 0.7) {
          ctx.beginPath();
          ctx.moveTo(x, -height / 2 + zoom * 0.26);
          ctx.lineTo(x + zoom * 0.26, -height / 2);
          ctx.lineTo(x + zoom * 0.61, -height / 2);
          ctx.lineTo(x + zoom * 0.35, -height / 2 + zoom * 0.26);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        ctx.strokeStyle = '#22262c';
        ctx.lineWidth = 2;
        ctx.strokeRect(-width / 2, -height / 2, width, height);
      } else {
        ctx.fillStyle = slab.look === 'rock' ? this.textures.rock : this.textures.earth;
        ctx.fillRect(-width / 2, -height / 2, width, height);
        const depth = ctx.createLinearGradient(0, -height / 2, 0, -height / 2 + zoom * 7);
        depth.addColorStop(0, 'rgba(30,16,8,0)');
        depth.addColorStop(1, 'rgba(30,16,8,0.55)');
        ctx.fillStyle = depth;
        ctx.fillRect(-width / 2, -height / 2, width, height);
        if (slab.look === 'rock') {
          ctx.fillStyle = 'rgba(225,220,210,0.5)';
          ctx.fillRect(-width / 2, -height / 2, width, zoom * 0.1);
        } else {
          this.drawGrassCap(ctx, zoom, slab, width, height);
        }
        ctx.strokeStyle = 'rgba(40,22,12,0.7)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-width / 2, -height / 2, width, height);
      }
      ctx.restore();
    }
  }

  drawGrassCap(ctx, zoom, slab, width, height) {
    const top = -height / 2;
    ctx.fillStyle = '#6f9a3c';
    ctx.fillRect(-width / 2, top, width, zoom * 0.22);
    ctx.fillStyle = '#9cc55a';
    ctx.fillRect(-width / 2, top, width, zoom * 0.07);
    ctx.fillStyle = '#5c8431';
    const start = Math.ceil(slab.x - slab.width / 2);
    for (let wx = start; wx < slab.x + slab.width / 2; wx += 0.5) {
      const x = (wx - slab.x) * zoom;
      const tall = (0.1 + 0.08 * Math.abs(Math.sin(wx * 12.9898))) * zoom;
      ctx.beginPath();
      ctx.moveTo(x - zoom * 0.07, top + zoom * 0.2);
      ctx.lineTo(x, top + zoom * 0.2 + tall);
      ctx.lineTo(x + zoom * 0.09, top + zoom * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawChallengeMarkers(ctx, zoom, scene) {
    const { level, sim } = scene;
    const zone = level.buildZone;
    if (scene.mode === 'build' && !level.sandbox) {
      const x = zone.minX * zoom;
      const y = zone.minY * zoom;
      const width = (zone.maxX - zone.minX) * zoom;
      const height = (zone.maxY - zone.minY) * zoom;
      ctx.fillStyle = 'rgba(40,110,190,0.1)';
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      for (let gx = Math.ceil(zone.minX); gx <= zone.maxX; gx += 1) {
        for (let gy = Math.ceil(zone.minY); gy <= zone.maxY; gy += 1) ctx.fillRect(gx * zoom - 1, gy * zoom - 1, 2, 2);
      }
      ctx.setLineDash([10, 7]);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, width, height);
      ctx.setLineDash([]);
      this.drawTag(ctx, x + 8, y + 8, 'BUILD ZONE', '#1f5f9e', '#ffffff');
    }
    if (level.goalZone) this.drawGoalFlag(ctx, zoom, level.goalZone, scene.time);
    if (level.heightLine !== undefined) this.drawLevelLine(ctx, zoom, level.heightLine, '#2f9e5b', `${Math.round(level.terrain[0].y - 0.5 - level.heightLine)} m TOWER LINE`, zone);
    if (level.rubbleLine !== undefined) this.drawLevelLine(ctx, zoom, level.rubbleLine, '#d8402c', 'RUBBLE LINE', zone);
    if (level.crane) this.drawCrane(ctx, zoom, level.crane, sim);
    if (sim.quaking) {
      const table = sim.terrain[0];
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      for (const side of [-1, 1]) {
        const x = (table.x + side * 5.4) * zoom;
        for (let i = 0; i < 3; i += 1) {
          ctx.beginPath();
          ctx.arc(x + side * i * 9, table.y * zoom, 8 + i * 7, side === 1 ? -0.9 : Math.PI - 0.9, side === 1 ? 0.9 : Math.PI + 0.9);
          ctx.stroke();
        }
      }
    }
  }

  drawTag(ctx, x, y, text, fill, ink) {
    ctx.font = `800 12px ${LABEL_FONT}`;
    const width = ctx.measureText(text).width + 14;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, width, 20);
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 7, y + 10.5);
  }

  drawLevelLine(ctx, zoom, worldY, colour, label, zone) {
    const y = worldY * zoom;
    const left = (zone.minX - 3) * zoom;
    const right = (zone.maxX + 3) * zoom;
    ctx.setLineDash([14, 8]);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    this.drawTag(ctx, right - 4, y - 10, label, colour, '#ffffff');
  }

  drawGoalFlag(ctx, zoom, zone, time) {
    const left = zone.minX * zoom;
    const width = (zone.maxX - zone.minX) * zoom;
    const ground = zone.maxY * zoom;
    const glow = ctx.createLinearGradient(0, ground - zoom * 4, 0, ground);
    glow.addColorStop(0, 'rgba(120,220,130,0)');
    glow.addColorStop(1, 'rgba(120,220,130,0.38)');
    ctx.fillStyle = glow;
    ctx.fillRect(left, ground - zoom * 4, width, zoom * 4);
    // A checkered landing strip on the ground.
    const square = zoom * 0.35;
    for (let i = 0; i * square < width; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#f7f3e8' : '#2b2b2b';
      ctx.fillRect(left + i * square, ground, Math.min(square, width - i * square), square * 0.6);
    }
    const poleX = left + width / 2;
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(poleX, ground);
    ctx.lineTo(poleX, ground - zoom * 3.4);
    ctx.stroke();
    const flagTop = ground - zoom * 3.4;
    const flagWidth = zoom * 1.5;
    const flagHeight = zoom * 0.95;
    const cells = 5;
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < cells; col += 1) {
        const wave = Math.sin(time * 4 + col * 0.9) * zoom * 0.05;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#1d1d1d' : '#ffffff';
        ctx.fillRect(poleX + (col * flagWidth) / cells, flagTop + (row * flagHeight) / 3 + wave, flagWidth / cells + 0.5, flagHeight / 3 + 0.5);
      }
    }
  }

  drawCrane(ctx, zoom, crane, sim) {
    const hookX = crane.x * zoom;
    const hookY = crane.y * zoom;
    const mastX = (crane.x - 9.5) * zoom;
    const boomY = hookY - zoom * 1.6;
    ctx.strokeStyle = '#c4572a';
    ctx.lineWidth = zoom * 0.34;
    ctx.beginPath();
    ctx.moveTo(mastX, 0);
    ctx.lineTo(mastX, boomY);
    ctx.lineTo(hookX + zoom * 1.2, boomY);
    ctx.stroke();
    ctx.strokeStyle = '#7e3415';
    ctx.lineWidth = 2;
    for (let x = mastX; x < hookX + zoom; x += zoom * 0.9) {
      ctx.beginPath();
      ctx.moveTo(x, boomY - zoom * 0.17);
      ctx.lineTo(x + zoom * 0.45, boomY + zoom * 0.17);
      ctx.lineTo(x + zoom * 0.9, boomY - zoom * 0.17);
      ctx.stroke();
    }
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hookX, boomY);
    ctx.lineTo(hookX, hookY);
    ctx.stroke();
    // The claw: closed round the orb until the crane lets go.
    const spread = sim.craneOpen ? 0.95 : 0.52;
    ctx.lineWidth = zoom * 0.12;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hookX, hookY);
      ctx.quadraticCurveTo(hookX + side * zoom * spread * 1.3, hookY + zoom * 0.4, hookX + side * zoom * spread * 0.9, hookY + zoom * 1.25);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  drawShadows(ctx, zoom, sim) {
    ctx.fillStyle = 'rgba(30,14,6,0.22)';
    for (const body of sim.world.bodies) {
      const part = body.part;
      if (part === null || part.kind === 'terrain') continue;
      ctx.save();
      ctx.translate((body.x + SHADOW_OFFSET_X) * zoom, (body.y + SHADOW_OFFSET_Y) * zoom);
      ctx.rotate(body.angle);
      tracePartSilhouette(ctx, zoom, part);
      ctx.fill();
      ctx.restore();
    }
  }

  /** Fast parts trail a few streaks, so a still frame still shows which way things are flying. */
  drawSpeedStreaks(ctx, zoom, sim) {
    ctx.lineCap = 'round';
    for (const body of sim.world.bodies) {
      const part = body.part;
      if (part === null || part.kind === 'terrain' || body.invMass === 0) continue;
      const speed = body.speed;
      if (speed < 7) continue;
      const strength = Math.min(1, (speed - 7) / 14);
      const ux = body.vx / speed;
      const uy = body.vy / speed;
      const reach = body.shape.radius * 0.6;
      ctx.strokeStyle = `rgba(255,255,255,${0.16 + strength * 0.3})`;
      ctx.lineWidth = Math.max(1.5, zoom * 0.05);
      for (const offset of [-1, 0, 1]) {
        const sx = (body.x - ux * reach - uy * offset * reach * 0.6) * zoom;
        const sy = (body.y - uy * reach + ux * offset * reach * 0.6) * zoom;
        const length = (0.5 + strength * 1.6 - Math.abs(offset) * 0.25) * zoom;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - ux * length, sy - uy * length);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
  }

  drawParts(ctx, zoom, sim, scene) {
    const load = scene.mode === 'live' ? measureBeamLoads(sim.world.joints) : null;
    for (const body of sim.world.bodies) {
      const part = body.part;
      if (part === null || part.kind === 'terrain') continue;
      ctx.save();
      ctx.translate(body.x * zoom, body.y * zoom);
      ctx.rotate(body.angle);
      paintPart(ctx, zoom, part, this.textures, scene.time);
      const stress = load === null ? 0 : load.get(body) ?? 0;
      if (stress > STRESS_VISIBLE) paintStressGlow(ctx, zoom, part, stress);
      if (scene.mode === 'build' && scene.hoverPart === part.id) {
        tracePartSilhouette(ctx, zoom, part);
        ctx.strokeStyle = scene.hoverColour ?? '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawLinks(ctx, zoom, sim) {
    for (const joint of sim.world.joints) {
      if (joint.kind === 'rope') this.drawRope(ctx, zoom, joint);
      else if (joint.kind === 'spring') this.drawSpring(ctx, zoom, joint);
    }
  }

  drawRope(ctx, zoom, joint) {
    const a = joint.anchorA();
    const b = joint.anchorB();
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const sag = Math.max(0, joint.maxLength - length) * 0.75;
    const midX = ((a.x + b.x) / 2) * zoom;
    const midY = ((a.y + b.y) / 2 + sag) * zoom;
    for (const [colour, width] of [['#3a2a1c', zoom * 0.11], [joint.stress > 0.6 ? '#f08a4b' : '#d8c08a', zoom * 0.06]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(1.5, width);
      ctx.beginPath();
      ctx.moveTo(a.x * zoom, a.y * zoom);
      ctx.quadraticCurveTo(midX, midY, b.x * zoom, b.y * zoom);
      ctx.stroke();
    }
    for (const end of [a, b]) {
      ctx.fillStyle = '#3a2a1c';
      ctx.beginPath();
      ctx.arc(end.x * zoom, end.y * zoom, zoom * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawSpring(ctx, zoom, joint) {
    const a = joint.anchorA();
    const b = joint.anchorB();
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const coils = Math.max(5, Math.round(joint.restLength * 4));
    const width = 0.2;
    for (const [colour, lineWidth] of [['#23262c', zoom * 0.11], ['#d5dbe3', zoom * 0.05]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(1.5, lineWidth);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x * zoom, a.y * zoom);
      for (let i = 0; i <= coils * 2; i += 1) {
        const t = 0.08 + (0.84 * i) / (coils * 2);
        const side = i % 2 === 0 ? -1 : 1;
        ctx.lineTo((a.x + dx * t + nx * width * side) * zoom, (a.y + dy * t + ny * width * side) * zoom);
      }
      ctx.lineTo(b.x * zoom, b.y * zoom);
      ctx.stroke();
    }
    ctx.lineJoin = 'miter';
  }

  drawJointHeads(ctx, zoom, sim) {
    for (const joint of sim.world.joints) {
      if (joint.kind !== 'weld' && joint.kind !== 'pivot') continue;
      const link = joint.link;
      if (link !== null && (link.powered || link.unbreakable)) continue;
      if (link !== null && link.builtIn && joint.b.part.entry.placement === 'axle') continue;
      const anchor = joint.anchor();
      ctx.save();
      ctx.translate(anchor.x * zoom, anchor.y * zoom);
      paintJointHead(ctx, zoom, joint.kind === 'weld' ? 'rivet' : 'pivot', joint.stress);
      ctx.restore();
    }
  }

  drawGrabLine(ctx, zoom, sim) {
    const grab = sim.grab;
    if (grab === null) return;
    const point = grab.body.localToWorld(grab.localX, grab.localY);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(point.x * zoom, point.y * zoom);
    ctx.lineTo(grab.targetX * zoom, grab.targetY * zoom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(point.x * zoom, point.y * zoom, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The translucent preview of what a click would build, green when it fits and red when it does not. */
  drawGhost(ctx, zoom, scene) {
    const ghost = scene.ghost;
    if (!ghost) return;
    const colour = ghost.valid ? '#7dff9b' : '#ff6b5e';
    if (ghost.type === 'part') {
      const entry = PART_CATALOG[ghost.part.kind];
      const state = { ...ghost.part, entry, material: MATERIALS[entry.material], fuel: entry.burnSeconds ?? 0, fuse: -1, jagged: 0 };
      ctx.save();
      ctx.translate(ghost.part.x * zoom, ghost.part.y * zoom);
      ctx.rotate(ghost.part.angle);
      ctx.globalAlpha = 0.72;
      paintPart(ctx, zoom, state, this.textures, scene.time);
      ctx.globalAlpha = 1;
      tracePartSilhouette(ctx, zoom, state);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      if (ghost.label) this.drawTag(ctx, ghost.part.x * zoom + 14, ghost.part.y * zoom - 34, ghost.label, 'rgba(24,18,14,0.85)', '#ffffff');
    } else if (ghost.type === 'line') {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(ghost.ax * zoom, ghost.ay * zoom);
      ctx.lineTo(ghost.bx * zoom, ghost.by * zoom);
      ctx.stroke();
      ctx.setLineDash([]);
      if (ghost.label) this.drawTag(ctx, ghost.bx * zoom + 14, ghost.by * zoom - 34, ghost.label, 'rgba(24,18,14,0.85)', '#ffffff');
    } else if (ghost.type === 'joint') {
      ctx.save();
      ctx.translate(ghost.x * zoom, ghost.y * zoom);
      ctx.globalAlpha = ghost.valid ? 1 : 0.5;
      paintJointHead(ctx, zoom * 1.5, ghost.kind, 0);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, zoom * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const snap of ghost.snaps ?? []) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(snap.x * zoom, snap.y * zoom, zoom * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd45e';
      ctx.beginPath();
      ctx.arc(snap.x * zoom, snap.y * zoom, zoom * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawVignette(ctx) {
    const shade = ctx.createRadialGradient(this.width / 2, this.height / 2, this.height * 0.45, this.width / 2, this.height / 2, this.width * 0.75);
    shade.addColorStop(0, 'rgba(20,10,4,0)');
    shade.addColorStop(1, 'rgba(20,10,4,0.3)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, this.width, this.height);
  }
}
