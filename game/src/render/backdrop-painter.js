// The backdrop behind the yard: a late-afternoon sky with a low sun, drifting clouds, three
// ranges of mesas that slide past each other as the camera moves (parallax), and the far-off
// cranes of other people's yards. All of it is drawn, nothing loaded.

import { createRandom } from '../core/seeded-random.js';

const HORIZON = 0.72;

export class BackdropPainter {
  constructor() {
    const random = createRandom(2026);
    /** Each range: how strongly it follows the camera, its colours and its row of buttes. */
    this.ranges = [
      { parallax: 0.04, base: 0.74, fill: '#d9b6a7', shade: '#caa497', buttes: this.createButtes(random, 26, 150, 330, 50, 120) },
      { parallax: 0.09, base: 0.8, fill: '#c08a72', shade: '#a9735d', buttes: this.createButtes(random, 22, 120, 260, 60, 150) },
      { parallax: 0.17, base: 0.88, fill: '#96604a', shade: '#7d4c39', buttes: this.createButtes(random, 18, 110, 240, 50, 130) },
    ];
    this.clouds = [];
    for (let i = 0; i < 9; i += 1) {
      this.clouds.push({ x: random.range(0, 2400), y: random.range(0.06, 0.4), size: random.range(40, 95), speed: random.range(2, 7) });
    }
    this.cranes = [];
    for (let i = 0; i < 6; i += 1) {
      this.cranes.push({ x: random.range(0, 2600), height: random.range(70, 130), arm: random.range(50, 100), side: random() < 0.5 ? -1 : 1 });
    }
  }

  createButtes(random, count, minWidth, maxWidth, minHeight, maxHeight) {
    const buttes = [];
    let x = -200;
    for (let i = 0; i < count; i += 1) {
      const width = random.range(minWidth, maxWidth);
      buttes.push({ x, width, height: random.range(minHeight, maxHeight), slope: random.range(0.12, 0.3), notch: random.range(0.2, 0.8) });
      x += width * random.range(0.55, 1.05);
    }
    return { list: buttes, span: x + 200 };
  }

  /** Paint the whole backdrop for a canvas of the given size, with the camera at world x `cameraX`. */
  paint(ctx, width, height, cameraX, cameraY, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#3f78ad');
    sky.addColorStop(0.42, '#8fbcd4');
    sky.addColorStop(HORIZON, '#fbe2b4');
    sky.addColorStop(1, '#f6c98f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const lift = Math.max(-60, Math.min(60, -cameraY * 3));
    const sunX = width * 0.78;
    const sunY = height * 0.5 + lift * 0.3;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, height * 0.55);
    halo.addColorStop(0, 'rgba(255,246,214,0.95)');
    halo.addColorStop(0.12, 'rgba(255,232,170,0.6)');
    halo.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff8e3';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();

    for (const cloud of this.clouds) {
      const x = ((((cloud.x + time * cloud.speed - cameraX * 1.5) % (width + 400)) + width + 400) % (width + 400)) - 200;
      const y = cloud.y * height + lift * 0.2;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.ellipse(x, y, cloud.size, cloud.size * 0.3, 0, 0, Math.PI * 2);
      ctx.ellipse(x - cloud.size * 0.4, y + cloud.size * 0.06, cloud.size * 0.6, cloud.size * 0.22, 0, 0, Math.PI * 2);
      ctx.ellipse(x + cloud.size * 0.35, y - cloud.size * 0.12, cloud.size * 0.5, cloud.size * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let index = 0; index < this.ranges.length; index += 1) {
      const range = this.ranges[index];
      const baseY = range.base * height + lift * (0.4 + index * 0.3);
      const shift = cameraX * 42 * range.parallax;
      if (index === 1) this.paintFarCranes(ctx, width, baseY, shift);
      this.paintRange(ctx, range, width, height, baseY, shift);
    }
  }

  paintRange(ctx, range, width, height, baseY, shift) {
    const span = range.buttes.span;
    for (const butte of range.buttes.list) {
      let x = (((butte.x - shift) % span) + span) % span;
      if (x > width + 100) x -= span;
      if (x + butte.width < -100) continue;
      const top = baseY - butte.height;
      const lean = butte.width * butte.slope;
      ctx.fillStyle = range.fill;
      ctx.beginPath();
      ctx.moveTo(x - lean, baseY + 4);
      ctx.lineTo(x + lean * 0.4, top + butte.height * 0.12);
      ctx.lineTo(x + lean, top);
      ctx.lineTo(x + butte.width * butte.notch, top);
      ctx.lineTo(x + butte.width * butte.notch + 8, top + butte.height * 0.1);
      ctx.lineTo(x + butte.width - lean, top + butte.height * 0.08);
      ctx.lineTo(x + butte.width + lean, baseY + 4);
      ctx.closePath();
      ctx.fill();
      // The shaded side of the butte, away from the sun.
      ctx.fillStyle = range.shade;
      ctx.beginPath();
      ctx.moveTo(x - lean, baseY + 4);
      ctx.lineTo(x + lean * 0.4, top + butte.height * 0.12);
      ctx.lineTo(x + lean, top);
      ctx.lineTo(x + lean + butte.width * 0.16, baseY + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = range.fill;
    ctx.fillRect(0, baseY, width, height - baseY);
  }

  paintFarCranes(ctx, width, baseY, shift) {
    ctx.strokeStyle = 'rgba(120,84,72,0.55)';
    ctx.lineWidth = 3;
    for (const crane of this.cranes) {
      const span = 2600;
      let x = (((crane.x - shift) % span) + span) % span;
      if (x > width + 150) x -= span;
      if (x < -150) continue;
      const top = baseY - crane.height;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(x, top);
      ctx.moveTo(x - crane.side * crane.arm * 0.25, top + 8);
      ctx.lineTo(x + crane.side * crane.arm, top + 8);
      ctx.moveTo(x, top - 14);
      ctx.lineTo(x + crane.side * crane.arm * 0.7, top + 8);
      ctx.moveTo(x + crane.side * crane.arm * 0.82, top + 8);
      ctx.lineTo(x + crane.side * crane.arm * 0.82, top + 8 + crane.height * 0.35);
      ctx.stroke();
    }
  }
}
