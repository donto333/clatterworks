// Procedural textures, painted once onto small off-screen tiles and reused as canvas patterns:
// pine grain, brushed steel, speckled granite, packed earth, bedrock strata and crate boards.
// Nothing is loaded from a file; every tile is drawn here from a fixed seed.

import { createRandom } from '../core/seeded-random.js';
import { MATERIALS } from '../parts/materials.js';

function createTile(width, height, paint) {
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = height;
  paint(tile.getContext('2d'), width, height);
  return tile;
}

/** Pine: long wavy grain lines, a few darker streaks and the odd knot. */
function paintPineGrain(ctx, width, height) {
  const random = createRandom(11);
  ctx.fillStyle = MATERIALS.wood.base;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 26; i += 1) {
    const y = random.range(0, height);
    ctx.strokeStyle = random() < 0.5 ? 'rgba(122,76,32,0.34)' : 'rgba(240,200,140,0.3)';
    ctx.lineWidth = random.range(0.6, 1.8);
    ctx.beginPath();
    const wobble = random.range(0.6, 2.2);
    const phase = random.range(0, 6);
    for (let x = -4; x <= width + 4; x += 4) {
      const yy = y + Math.sin((x / width) * Math.PI * 2 + phase) * wobble;
      if (x === -4) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 2; i += 1) {
    const x = random.range(10, width - 10);
    const y = random.range(5, height - 5);
    ctx.fillStyle = 'rgba(105,62,24,0.6)';
    ctx.beginPath();
    ctx.ellipse(x, y, 4.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(105,62,24,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y, 8, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Steel: a cool base with fine brushed streaks. */
function paintBrushedSteel(ctx, width, height) {
  const random = createRandom(23);
  ctx.fillStyle = MATERIALS.steel.base;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 70; i += 1) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(20,30,45,0.1)';
    ctx.fillRect(random.range(0, width), random.range(0, height), random.range(6, 30), 1);
  }
}

/** Granite: speckles of light and dark grit. */
function paintGraniteSpeckle(ctx, width, height) {
  const random = createRandom(37);
  ctx.fillStyle = MATERIALS.stone.base;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 260; i += 1) {
    const shade = random();
    ctx.fillStyle = shade < 0.4 ? 'rgba(70,66,60,0.45)' : shade < 0.8 ? 'rgba(230,224,212,0.5)' : 'rgba(150,120,110,0.5)';
    const size = random.range(0.8, 2.6);
    ctx.fillRect(random.range(0, width), random.range(0, height), size, size);
  }
}

/** Packed earth: warm brown with pebbles and short root-like scratches. */
function paintPackedEarth(ctx, width, height) {
  const random = createRandom(51);
  ctx.fillStyle = '#8a5a3a';
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 150; i += 1) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(60,34,18,0.28)' : 'rgba(190,140,96,0.25)';
    ctx.beginPath();
    ctx.ellipse(random.range(0, width), random.range(0, height), random.range(1.5, 6), random.range(1, 3), random.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 9; i += 1) {
    ctx.fillStyle = 'rgba(205,190,170,0.6)';
    ctx.beginPath();
    ctx.ellipse(random.range(0, width), random.range(0, height), random.range(2, 4.5), random.range(1.5, 3), random.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Bedrock: grey bands of strata with cracks. */
function paintBedrockStrata(ctx, width, height) {
  const random = createRandom(67);
  ctx.fillStyle = '#6d6763';
  ctx.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y += random.range(7, 15)) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(40,36,34,0.3)' : 'rgba(190,182,172,0.2)';
    ctx.fillRect(0, y, width, random.range(2, 6));
  }
  ctx.strokeStyle = 'rgba(30,28,26,0.5)';
  for (let i = 0; i < 5; i += 1) {
    let x = random.range(0, width);
    let y = random.range(0, height);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k += 1) {
      x += random.range(-9, 9);
      y += random.range(5, 12);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/** Crate boards: slats with seams. */
function paintCrateBoards(ctx, width, height) {
  const random = createRandom(83);
  ctx.fillStyle = MATERIALS.crate.base;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 30; i += 1) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(130,84,20,0.2)' : 'rgba(255,230,160,0.22)';
    ctx.fillRect(random.range(0, width), random.range(0, height), random.range(8, 26), 1);
  }
  ctx.fillStyle = 'rgba(110,70,16,0.55)';
  for (let y = 0; y < height; y += 12) ctx.fillRect(0, y, width, 1.5);
}

/** Every pattern the painters use, made for one drawing context. */
export function createMaterialTextures(ctx) {
  const pattern = (width, height, paint) => ctx.createPattern(createTile(width, height, paint), 'repeat');
  return {
    wood: pattern(160, 40, paintPineGrain),
    steel: pattern(96, 32, paintBrushedSteel),
    stone: pattern(64, 64, paintGraniteSpeckle),
    earth: pattern(128, 128, paintPackedEarth),
    rock: pattern(128, 128, paintBedrockStrata),
    crate: pattern(96, 48, paintCrateBoards),
  };
}
