// Effects that show force: dust where something lands, sparks where steel scrapes, splinters
// when a plank splits, a fireball and shock ring for a keg, rocket flame, and the odd comic
// "SNAP!" where a rivet lets go. All of it is particles in world space, drawn over the parts.

import { GRAVITY } from '../yard/assemble-yard.js';

const MAX_PARTICLES = 1100;
const FLAME_COLOURS = ['#fff6d0', '#ffd866', '#ff9d2e', '#f2542d', '#7a3b2e'];

export class ImpactEffects {
  constructor(random) {
    this.random = random;
    this.particles = [];
    /** Screen shake still to play out, in metres of camera wobble. */
    this.shake = 0;
  }

  clear() {
    this.particles.length = 0;
    this.shake = 0;
  }

  spawn(particle) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    particle.age = 0;
    particle.spin ??= 0;
    particle.angle ??= 0;
    particle.vx ??= 0;
    particle.vy ??= 0;
    this.particles.push(particle);
  }

  /** A low roll of dust where something hit the ground. */
  dust(x, y, count, strength) {
    const random = this.random;
    for (let i = 0; i < count; i += 1) {
      const side = random() < 0.5 ? -1 : 1;
      this.spawn({
        kind: 'puff',
        x: x + random.range(-0.2, 0.2),
        y: y - random.range(0, 0.15),
        vx: side * random.range(0.5, 2.6) * (0.5 + strength),
        vy: -random.range(0.1, 1.2) * (0.5 + strength),
        size: random.range(0.16, 0.34) * (0.7 + strength),
        grow: random.range(0.5, 1.1),
        life: random.range(0.5, 1.1),
        colour: random() < 0.5 ? '#d9c3a0' : '#bfa682',
        alpha: 0.5,
      });
    }
  }

  /** Bright streaks thrown off along a surface: steel on steel, steel on stone. */
  sparks(x, y, nx, ny, count) {
    const random = this.random;
    for (let i = 0; i < count; i += 1) {
      const along = random.range(-1, 1);
      const speed = random.range(3, 11);
      this.spawn({
        kind: 'spark',
        x,
        y,
        vx: (-ny * along + nx * random.range(-0.5, 0.5)) * speed,
        vy: (nx * along + ny * random.range(-0.5, 0.5)) * speed - random.range(0, 2.5),
        size: random.range(0.03, 0.06),
        life: random.range(0.18, 0.5),
        colour: random.pick(['#fff4c2', '#ffd45e', '#ff9d2e']),
        gravity: 0.6,
      });
    }
  }

  /** Small tumbling chips of a material. */
  chips(x, y, material, count, vx = 0, vy = 0) {
    const random = this.random;
    for (let i = 0; i < count; i += 1) {
      this.spawn({
        kind: 'chip',
        x: x + random.range(-0.15, 0.15),
        y: y + random.range(-0.15, 0.15),
        vx: vx * 0.6 + random.range(-3.2, 3.2),
        vy: vy * 0.6 + random.range(-4.5, 0.5),
        width: random.range(0.08, 0.26),
        height: random.range(0.03, 0.07),
        angle: random.range(0, 6.3),
        spin: random.range(-14, 14),
        life: random.range(0.6, 1.4),
        colour: random.pick(material.debris),
        gravity: 1,
      });
    }
  }

  /** A plank splitting: a burst of long splinters along the grain and a puff of sawdust. */
  plankSplit(x, y, angle, material, vx, vy) {
    const random = this.random;
    for (let i = 0; i < 12; i += 1) {
      const along = random.range(-1, 1) * 3.5;
      this.spawn({
        kind: 'chip',
        x,
        y,
        vx: vx * 0.7 + Math.cos(angle) * along + random.range(-1.5, 1.5),
        vy: vy * 0.7 + Math.sin(angle) * along - random.range(0.5, 4),
        width: random.range(0.2, 0.5),
        height: random.range(0.03, 0.06),
        angle: angle + random.range(-0.5, 0.5),
        spin: random.range(-10, 10),
        life: random.range(0.7, 1.5),
        colour: random.pick(material.debris),
        gravity: 1,
      });
    }
    for (let i = 0; i < 5; i += 1) {
      this.spawn({ kind: 'puff', x, y, vx: random.range(-1, 1), vy: random.range(-1.2, 0.2), size: 0.2, grow: 0.9, life: 0.6, colour: '#ecd2a2', alpha: 0.45 });
    }
    this.word(x, y - 0.5, 'CRACK!', '#ffe9b8');
    this.shake = Math.max(this.shake, 0.06);
  }

  /** A rivet shearing: a pop of sparks, the rivet head flying off, and a "SNAP!". */
  rivetSnap(x, y, material) {
    const random = this.random;
    this.sparks(x, y, 0, -1, 7);
    this.spawn({ kind: 'chip', x, y, vx: random.range(-3, 3), vy: random.range(-6, -3), width: 0.13, height: 0.13, spin: random.range(-20, 20), life: 1.2, colour: '#e8c15a', gravity: 1 });
    this.chips(x, y, material, 3);
    this.spawn({ kind: 'ring', x, y, size: 0.1, grow: 2.6, life: 0.25, colour: '#fff1c4', lineWidth: 0.06 });
    if (random() < 0.55) this.word(x, y - 0.4, 'SNAP!', '#ffd45e');
    this.shake = Math.max(this.shake, 0.04);
  }

  /** A quick white bloom at a very hard hit. */
  impactFlash(x, y, strength) {
    this.spawn({ kind: 'flash', x, y, size: 0.5 + strength * 0.9, life: 0.12, colour: '255,244,214' });
    this.spawn({ kind: 'ring', x, y, size: 0.15, grow: 3 + strength * 3, life: 0.22, colour: '#fff8e0', lineWidth: 0.05 });
    this.shake = Math.max(this.shake, 0.05 + strength * 0.1);
  }

  /** Rocket exhaust: a hot core that cools into smoke, blown back along the nozzle. */
  rocketFlame(x, y, dx, dy, bodyVx, bodyVy) {
    const random = this.random;
    for (let i = 0; i < 2; i += 1) {
      const speed = random.range(7, 12);
      this.spawn({
        kind: 'flame',
        x: x + random.range(-0.06, 0.06),
        y: y + random.range(-0.06, 0.06),
        vx: bodyVx + dx * speed + random.range(-1, 1),
        vy: bodyVy + dy * speed + random.range(-1, 1),
        size: random.range(0.2, 0.32),
        life: random.range(0.16, 0.3),
      });
    }
    if (random() < 0.5) {
      this.spawn({ kind: 'puff', x, y, vx: bodyVx * 0.3 + dx * 4 + random.range(-0.6, 0.6), vy: bodyVy * 0.3 + dy * 4 - 0.6, size: 0.22, grow: 1.5, life: random.range(0.7, 1.3), colour: '#8d8a8a', alpha: 0.32 });
    }
  }

  fuseSpark(x, y) {
    const random = this.random;
    this.spawn({ kind: 'spark', x, y, vx: random.range(-2, 2), vy: random.range(-4, -1), size: 0.035, life: 0.25, colour: '#ffe27a', gravity: 0.5 });
  }

  /** A keg going off: flash, fireball, shock ring, smoke, embers and a "BOOM!". */
  explosion(x, y, radius) {
    const random = this.random;
    this.spawn({ kind: 'flash', x, y, size: radius * 0.75, life: 0.2, colour: '255,236,190' });
    this.spawn({ kind: 'ring', x, y, size: 0.3, grow: radius * 4.2, life: 0.32, colour: '#fff3d6', lineWidth: 0.16 });
    this.spawn({ kind: 'ring', x, y, size: 0.2, grow: radius * 2.4, life: 0.45, colour: '#ffb347', lineWidth: 0.09 });
    for (let i = 0; i < 26; i += 1) {
      const angle = random.range(0, Math.PI * 2);
      const speed = random.range(1.5, 8);
      this.spawn({ kind: 'flame', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5, size: random.range(0.45, 0.95), life: random.range(0.3, 0.7) });
    }
    for (let i = 0; i < 16; i += 1) {
      const angle = random.range(0, Math.PI * 2);
      const speed = random.range(0.6, 3.2);
      this.spawn({ kind: 'puff', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.4, size: random.range(0.5, 0.9), grow: 1.2, life: random.range(1.1, 2.2), colour: random() < 0.5 ? '#4a4646' : '#6b6562', alpha: 0.55 });
    }
    for (let i = 0; i < 22; i += 1) {
      const angle = random.range(0, Math.PI * 2);
      const speed = random.range(6, 17);
      this.spawn({ kind: 'spark', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 3, size: random.range(0.04, 0.08), life: random.range(0.4, 0.9), colour: random.pick(['#fff4c2', '#ffd45e', '#ff8a2e']), gravity: 0.8 });
    }
    this.word(x, y - 1.1, 'BOOM!', '#ffcf5e', 1.5);
    this.shake = Math.max(this.shake, 0.45);
  }

  balloonPop(x, y, colour) {
    const random = this.random;
    for (let i = 0; i < 9; i += 1) {
      this.spawn({ kind: 'chip', x, y, vx: random.range(-5, 5), vy: random.range(-5, 3), width: random.range(0.12, 0.3), height: 0.05, angle: random.range(0, 6), spin: random.range(-16, 16), life: random.range(0.5, 1), colour, gravity: 0.45 });
    }
    this.spawn({ kind: 'ring', x, y, size: 0.3, grow: 3.5, life: 0.18, colour: '#ffffff', lineWidth: 0.05 });
    this.word(x, y - 0.4, 'POP!', '#ffb0a3');
  }

  glassShatter(x, y, vx, vy) {
    const random = this.random;
    for (let i = 0; i < 26; i += 1) {
      this.spawn({ kind: 'shard', x, y, vx: vx * 0.4 + random.range(-6, 6), vy: vy * 0.2 + random.range(-7, 1), size: random.range(0.08, 0.24), angle: random.range(0, 6), spin: random.range(-18, 18), life: random.range(0.7, 1.5), colour: random.pick(['#c8f4fb', '#8fdcea', '#ffffff']), gravity: 1 });
    }
    this.spawn({ kind: 'ring', x, y, size: 0.2, grow: 5, life: 0.25, colour: '#eafcff', lineWidth: 0.06 });
    this.word(x, y - 0.7, 'SMASH!', '#c8f4fb', 1.2);
    this.shake = Math.max(this.shake, 0.12);
  }

  /** A comic word that pops up and drifts off. */
  word(x, y, text, colour, scale = 1) {
    // One word at a time in any one spot: a collapse should not bury itself in lettering.
    for (const p of this.particles) {
      if (p.kind === 'word' && p.age < 0.45 && Math.hypot(p.x - x, p.y - y) < 3.2 && scale <= 1.2) return;
    }
    this.spawn({ kind: 'word', x, y, vy: -1.3, text, colour, size: 0.55 * scale, life: 0.85, angle: this.random.range(-0.2, 0.2) });
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 1.3);
    const particles = this.particles;
    let kept = 0;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      if (p.gravity) p.vy += GRAVITY * p.gravity * dt;
      if (p.kind === 'puff' || p.kind === 'flame') {
        p.vx *= 1 - 2.2 * dt;
        p.vy = p.vy * (1 - 2.2 * dt) - (p.kind === 'puff' ? 0.5 : 1.6) * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      particles[kept] = p;
      kept += 1;
    }
    particles.length = kept;
  }

  /** Draw every particle; the context is already scaled so one unit is one metre. */
  draw(ctx) {
    for (const p of this.particles) {
      const t = p.age / p.life;
      if (p.kind === 'puff') {
        ctx.globalAlpha = p.alpha * (1 - t);
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + p.grow * t), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'chip') {
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.colour;
        ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
        ctx.restore();
      } else if (p.kind === 'shard') {
        ctx.globalAlpha = Math.min(0.9, (1 - t) * 3);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.moveTo(-p.size, p.size * 0.5);
        ctx.lineTo(p.size, p.size * 0.2);
        ctx.lineTo(0, -p.size * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'flame') {
        // Fire is painted solid, hot core over a cooler rim, so it stays orange against a bright sky.
        const radius = p.size * (1 - t * 0.55);
        ctx.globalAlpha = Math.min(1, (1 - t) * 1.6);
        ctx.fillStyle = FLAME_COLOURS[Math.min(FLAME_COLOURS.length - 1, 1 + Math.floor(t * (FLAME_COLOURS.length - 1)))];
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
        if (t < 0.5) {
          ctx.fillStyle = FLAME_COLOURS[0];
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius * (0.6 - t), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'word') {
        const pop = Math.min(1, t * 6);
        ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(pop, pop);
        ctx.font = `900 ${p.size}px "Arial Black", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = p.size * 0.22;
        ctx.strokeStyle = '#2a1c14';
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.colour;
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      }
    }
    // Glowing things add their light to what is under them.
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const t = p.age / p.life;
      if (p.kind === 'spark') {
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = p.lineWidth * (1 - t * 0.6);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + p.grow * t, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'flash') {
        const radius = p.size * (0.6 + t);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
        glow.addColorStop(0, `rgba(${p.colour},${0.95 * (1 - t)})`);
        glow.addColorStop(1, `rgba(${p.colour},0)`);
        ctx.globalAlpha = 1;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
