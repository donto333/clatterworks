// How each kind of part looks. Every painter draws one part centred on the origin and already
// rotated, at `scale` pixels to the metre, so the same code paints the yard, the ghost under the
// cursor and the little icons on the toolbar.

import { BEAM_THICKNESS, PART_CATALOG } from '../parts/part-catalog.js';

const OUTLINE = '#2a1c14';

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** The outline of a beam; a split plank gets a jagged, splintered end where it broke. */
function traceBeam(ctx, length, thickness, jagged) {
  const hl = length / 2;
  const ht = thickness / 2;
  if (!jagged) {
    roundedRect(ctx, -hl, -ht, length, thickness, thickness * 0.18);
    return;
  }
  const tooth = thickness * 0.35;
  ctx.beginPath();
  if (jagged & 1) {
    ctx.moveTo(-hl + tooth, -ht);
    ctx.lineTo(-hl, -ht * 0.4);
    ctx.lineTo(-hl + tooth * 1.3, -ht * 0.05);
    ctx.lineTo(-hl + tooth * 0.2, ht * 0.5);
    ctx.lineTo(-hl + tooth, ht);
  } else {
    ctx.moveTo(-hl, -ht);
    ctx.lineTo(-hl, ht);
  }
  if (jagged & 2) {
    ctx.lineTo(hl - tooth, ht);
    ctx.lineTo(hl, ht * 0.45);
    ctx.lineTo(hl - tooth * 1.3, ht * 0.05);
    ctx.lineTo(hl - tooth * 0.2, -ht * 0.5);
    ctx.lineTo(hl - tooth, -ht);
  } else {
    ctx.lineTo(hl, ht);
    ctx.lineTo(hl, -ht);
  }
  ctx.closePath();
}

function paintPlank(ctx, scale, part, textures) {
  const length = part.length * scale;
  const thickness = BEAM_THICKNESS * scale;
  traceBeam(ctx, length, thickness, part.jagged);
  ctx.fillStyle = textures.wood;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,236,190,0.35)';
  ctx.fillRect(-length / 2, -thickness / 2, length, thickness * 0.22);
  ctx.fillStyle = 'rgba(70,40,14,0.3)';
  ctx.fillRect(-length / 2, thickness * 0.24, length, thickness * 0.26);
  ctx.restore();
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.strokeStyle = part.material.dark;
  ctx.stroke();
}

function paintGirder(ctx, scale, part, textures) {
  const length = part.length * scale;
  const thickness = BEAM_THICKNESS * scale;
  roundedRect(ctx, -length / 2, -thickness / 2, length, thickness, thickness * 0.12);
  ctx.fillStyle = textures.steel;
  ctx.fill();
  // The web of the girder: dark lightening holes between the two flanges, cross-braced.
  const flange = thickness * 0.24;
  const bays = Math.max(1, Math.round(part.length / 0.8));
  const bay = (length - thickness * 0.6) / bays;
  ctx.fillStyle = 'rgba(28,38,52,0.62)';
  for (let i = 0; i < bays; i += 1) {
    const x = -length / 2 + thickness * 0.3 + i * bay;
    ctx.beginPath();
    if (i % 2 === 0) {
      ctx.moveTo(x + bay * 0.12, -thickness / 2 + flange);
      ctx.lineTo(x + bay * 0.88, -thickness / 2 + flange);
      ctx.lineTo(x + bay * 0.5, thickness / 2 - flange);
    } else {
      ctx.moveTo(x + bay * 0.12, thickness / 2 - flange);
      ctx.lineTo(x + bay * 0.88, thickness / 2 - flange);
      ctx.lineTo(x + bay * 0.5, -thickness / 2 + flange);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(235,244,252,0.55)';
  ctx.fillRect(-length / 2 + 2, -thickness / 2 + 1, length - 4, Math.max(1, thickness * 0.1));
  ctx.fillStyle = 'rgba(20,28,40,0.35)';
  ctx.fillRect(-length / 2 + 2, thickness / 2 - thickness * 0.14, length - 4, thickness * 0.1);
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.strokeStyle = part.material.dark;
  roundedRect(ctx, -length / 2, -thickness / 2, length, thickness, thickness * 0.12);
  ctx.stroke();
}

function paintBox(ctx, scale, part, textures) {
  const entry = part.entry;
  const width = entry.width * scale;
  const height = entry.height * scale;
  roundedRect(ctx, -width / 2, -height / 2, width, height, scale * 0.06);
  if (part.kind === 'brick') {
    ctx.fillStyle = textures.stone;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-width / 2, -height / 2, width, height * 0.14);
    ctx.fillStyle = 'rgba(40,36,32,0.28)';
    ctx.fillRect(-width / 2, height / 2 - height * 0.16, width, height * 0.16);
    ctx.strokeStyle = 'rgba(60,56,50,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-width * 0.2, -height / 2);
    ctx.lineTo(-width * 0.12, -height * 0.1);
    ctx.lineTo(-width * 0.26, height * 0.2);
    ctx.stroke();
  } else {
    ctx.fillStyle = textures.crate;
    ctx.fill();
    const frame = scale * 0.12;
    ctx.strokeStyle = part.material.dark;
    ctx.lineWidth = frame;
    ctx.strokeRect(-width / 2 + frame / 2, -height / 2 + frame / 2, width - frame, height - frame);
    ctx.lineWidth = frame * 0.8;
    ctx.beginPath();
    ctx.moveTo(-width / 2 + frame, -height / 2 + frame);
    ctx.lineTo(width / 2 - frame, height / 2 - frame);
    ctx.stroke();
    if (part.tag === 'cargo') {
      ctx.fillStyle = '#fff3c4';
      ctx.strokeStyle = '#7a2b1a';
      ctx.lineWidth = scale * 0.03;
      roundedRect(ctx, -width * 0.26, -height * 0.2, width * 0.52, height * 0.4, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b3371f';
      ctx.font = `900 ${height * 0.2}px "Arial Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CARGO', 0, height * 0.01);
    }
  }
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.strokeStyle = part.material.dark;
  roundedRect(ctx, -width / 2, -height / 2, width, height, scale * 0.06);
  ctx.stroke();
}

function paintWheel(ctx, scale, part) {
  const radius = part.entry.radius * scale;
  const powered = part.kind === 'motorWheel';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = part.material.base;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, scale * 0.05);
  ctx.strokeStyle = part.material.dark;
  ctx.stroke();
  // Tread blocks round the tyre, so the eye can see it turn.
  ctx.strokeStyle = part.material.light;
  ctx.lineWidth = radius * 0.1;
  const blocks = 14;
  for (let i = 0; i < blocks; i += 1) {
    const a = (i / blocks) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.88, a, a + 0.2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = powered ? '#e8792b' : '#cdbf9b';
  ctx.fill();
  ctx.strokeStyle = powered ? '#8a3c0c' : '#6f6243';
  ctx.lineWidth = Math.max(1, scale * 0.035);
  ctx.stroke();
  ctx.lineWidth = radius * 0.13;
  ctx.lineCap = 'round';
  const spokes = powered ? 3 : 5;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.15, Math.sin(a) * radius * 0.15);
    ctx.lineTo(Math.cos(a) * radius * 0.58, Math.sin(a) * radius * 0.58);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = powered ? '#ffd27a' : '#f4ead0';
  ctx.fill();
  ctx.stroke();
}

function paintThruster(ctx, scale, part) {
  const width = part.entry.width * scale;
  const height = part.entry.height * scale;
  // Nozzle bell at the back (-x), tank in the middle, red nose cone at the front (+x).
  ctx.beginPath();
  ctx.moveTo(-width * 0.22, -height * 0.3);
  ctx.lineTo(-width * 0.5, -height * 0.52);
  ctx.lineTo(-width * 0.5, height * 0.52);
  ctx.lineTo(-width * 0.22, height * 0.3);
  ctx.closePath();
  ctx.fillStyle = '#3a3d45';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.5, scale * 0.04);
  ctx.stroke();
  roundedRect(ctx, -width * 0.26, -height / 2, width * 0.56, height, height * 0.2);
  const tank = ctx.createLinearGradient(0, -height / 2, 0, height / 2);
  tank.addColorStop(0, '#f5f1e6');
  tank.addColorStop(0.5, '#cfc9ba');
  tank.addColorStop(1, '#8c8777');
  ctx.fillStyle = tank;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(width * 0.28, -height / 2);
  ctx.quadraticCurveTo(width * 0.52, -height * 0.3, width * 0.5, 0);
  ctx.quadraticCurveTo(width * 0.52, height * 0.3, width * 0.28, height / 2);
  ctx.closePath();
  ctx.fillStyle = '#d8402c';
  ctx.fill();
  ctx.stroke();
  // Fuel gauge: a window on the tank that empties as it burns.
  const fuel = Math.max(0, Math.min(1, part.fuel / part.entry.burnSeconds));
  ctx.fillStyle = '#20242b';
  ctx.fillRect(-width * 0.2, -height * 0.16, width * 0.42, height * 0.32);
  ctx.fillStyle = fuel > 0.3 ? '#63d471' : '#f2a03d';
  ctx.fillRect(-width * 0.2 + 1, -height * 0.16 + 1, (width * 0.42 - 2) * fuel, height * 0.32 - 2);
}

function paintBalloon(ctx, scale, part) {
  const radius = part.entry.radius * scale;
  const tints = ['#e8503f', '#f2b134', '#3fa7d6', '#6cc070'];
  const colour = tints[(part.id ?? 0) % tints.length];
  ctx.beginPath();
  ctx.moveTo(-radius * 0.16, radius * 0.98);
  ctx.lineTo(radius * 0.16, radius * 0.98);
  ctx.lineTo(0, radius * 0.8);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -radius * 0.04, radius * 0.94, radius, 0, 0, Math.PI * 2);
  const shade = ctx.createRadialGradient(-radius * 0.35, -radius * 0.42, radius * 0.08, 0, 0, radius * 1.05);
  shade.addColorStop(0, '#ffffff');
  shade.addColorStop(0.18, colour);
  shade.addColorStop(1, 'rgba(60,20,30,0.9)');
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.globalAlpha *= 0.55;
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.globalAlpha /= 0.55;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.2, scale * 0.035);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, -radius * 0.04, radius * 0.45, radius, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function paintKeg(ctx, scale, part, textures, time) {
  const radius = part.entry.radius * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  const lit = part.fuse >= 0;
  ctx.fillStyle = lit && Math.floor(time * 16) % 2 === 0 ? '#ff8a5c' : '#c23b2a';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#2a2c33';
  ctx.fillRect(-radius, -radius * 0.62, radius * 2, radius * 0.26);
  ctx.fillRect(-radius, radius * 0.36, radius * 2, radius * 0.26);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(-radius * 0.7, -radius, radius * 0.3, radius * 2);
  ctx.restore();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.stroke();
  // A flame mark on the keg's face.
  ctx.fillStyle = '#ffd45e';
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.3);
  ctx.quadraticCurveTo(radius * 0.34, 0, 0, radius * 0.3);
  ctx.quadraticCurveTo(-radius * 0.34, 0, 0, -radius * 0.3);
  ctx.fill();
  ctx.strokeStyle = '#3b2a1c';
  ctx.lineWidth = Math.max(1.5, scale * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(radius * 0.3, -radius * 1.3, radius * 0.1, -radius * 1.45);
  ctx.stroke();
}

function paintIronBall(ctx, scale, part) {
  const radius = part.entry.radius * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  const shade = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.05, 0, 0, radius);
  shade.addColorStop(0, '#b9bfcb');
  shade.addColorStop(0.3, part.material.base);
  shade.addColorStop(1, part.material.dark);
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.strokeStyle = '#14161a';
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = radius * 0.08;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.6, 0.4, 2.2);
  ctx.stroke();
}

function paintGlassOrb(ctx, scale, part) {
  const radius = part.entry.radius * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  const shade = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, radius * 0.05, 0, 0, radius);
  shade.addColorStop(0, 'rgba(255,255,255,0.95)');
  shade.addColorStop(0.35, 'rgba(155,228,240,0.75)');
  shade.addColorStop(1, 'rgba(61,152,171,0.8)');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.strokeStyle = '#2c7384';
  ctx.lineWidth = Math.max(1.5, scale * 0.04);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = radius * 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.7, 3.5, 4.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function paintLantern(ctx, scale, part, textures, time) {
  const radius = part.entry.radius * scale;
  const glow = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 2.2);
  glow.addColorStop(0, 'rgba(255,214,110,0.5)');
  glow.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#c9952c';
  ctx.fill();
  ctx.strokeStyle = '#5f4310';
  ctx.lineWidth = Math.max(1.5, scale * 0.045);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = Math.sin(time * 9 + (part.id ?? 0)) > -0.6 ? '#fff3b8' : '#ffe07a';
  ctx.fill();
  ctx.strokeStyle = '#5f4310';
  ctx.lineWidth = Math.max(1, scale * 0.04);
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  ctx.stroke();
}

const PAINTERS = {
  plank: paintPlank,
  girder: paintGirder,
  brick: paintBox,
  crate: paintBox,
  wheel: paintWheel,
  motorWheel: paintWheel,
  thruster: paintThruster,
  balloon: paintBalloon,
  keg: paintKeg,
  ironBall: paintIronBall,
  glassOrb: paintGlassOrb,
  lantern: paintLantern,
};

/** Paint one part (a live part state, or anything shaped like one) at the origin. */
export function paintPart(ctx, scale, part, textures, time = 0) {
  PAINTERS[part.kind](ctx, scale, part, textures, time);
}

/** Trace a part's silhouette as a path, for shadows and selection outlines. */
export function tracePartSilhouette(ctx, scale, part) {
  const entry = part.entry ?? PART_CATALOG[part.kind];
  if (entry.placement === 'beam') {
    traceBeam(ctx, part.length * scale, BEAM_THICKNESS * scale, part.jagged ?? 0);
  } else if (entry.radius !== undefined) {
    ctx.beginPath();
    ctx.arc(0, 0, entry.radius * scale, 0, Math.PI * 2);
  } else {
    roundedRect(ctx, (-entry.width * scale) / 2, (-entry.height * scale) / 2, entry.width * scale, entry.height * scale, scale * 0.06);
  }
}

/** A rivet head (rigid) or a pivot pin (free), coloured from brass to red as its joint nears breaking. */
export function paintJointHead(ctx, scale, kind, stress) {
  const radius = scale * 0.11;
  const heat = Math.max(0, Math.min(1, stress));
  const red = Math.round(232 + (240 - 232) * heat);
  const green = Math.round(193 - 140 * heat);
  const blue = Math.round(90 - 50 * heat);
  if (heat > 0.35) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * (1.6 + heat * 1.6), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,${Math.round(150 - 110 * heat)},40,${0.18 + heat * 0.3})`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${red},${green},${blue})`;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1, scale * 0.03);
  ctx.stroke();
  if (kind === 'pivot') {
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1c14';
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(-radius * 0.3, -radius * 0.3, radius * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
  }
}
