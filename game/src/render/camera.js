// The camera: which part of the yard the canvas shows. It converts between world metres and
// screen pixels, glides after whatever the challenge wants watched, and keeps the play area
// clear of the toolbar and the top bar by centring on its own viewport rectangle.

const MIN_ZOOM = 14;
const MAX_ZOOM = 110;

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.zoom = 42;
    /** The part of the canvas, in CSS pixels, the yard is centred in. */
    this.viewport = { left: 0, top: 0, width: 1280, height: 800 };
  }

  setViewport(left, top, width, height) {
    this.viewport = { left, top, width, height };
  }

  /** Frame a view `width` metres wide, centred on (x, y). */
  frame(view) {
    this.x = view.x;
    this.y = view.y;
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.viewport.width / view.width));
  }

  /** The screen position of the world origin: add world * zoom to it to place anything. */
  origin() {
    return {
      x: this.viewport.left + this.viewport.width / 2 - this.x * this.zoom,
      y: this.viewport.top + this.viewport.height / 2 - this.y * this.zoom,
    };
  }

  toScreen(wx, wy) {
    const o = this.origin();
    return { x: o.x + wx * this.zoom, y: o.y + wy * this.zoom };
  }

  toWorld(sx, sy) {
    const o = this.origin();
    return { x: (sx - o.x) / this.zoom, y: (sy - o.y) / this.zoom };
  }

  /** Zoom by `factor`, keeping the world point under the screen point (sx, sy) where it is. */
  zoomAt(sx, sy, factor) {
    const before = this.toWorld(sx, sy);
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    const after = this.toWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }

  panByPixels(dx, dy) {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  /** Ease toward a world point, leading it a little by its velocity. */
  follow(x, y, vx, vy, dt) {
    const ease = 1 - Math.exp(-dt * 3.2);
    this.x += (x + vx * 0.25 - this.x) * ease;
    this.y += (y + vy * 0.12 - this.y) * ease;
  }

  /** The world rectangle currently on screen (the whole canvas, not just the viewport). */
  visibleWorld(canvasWidth, canvasHeight) {
    const a = this.toWorld(0, 0);
    const b = this.toWorld(canvasWidth, canvasHeight);
    return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
  }
}
