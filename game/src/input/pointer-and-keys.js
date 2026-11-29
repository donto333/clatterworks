// Mouse and keyboard. The pointer builds and grabs (left button), erases (right click), pans
// (right or middle drag) and zooms (wheel); the keys pick tools, run the machines and switch the
// yard between the drawing board and live.

const DRIVE_LEFT = new Set(['a', 'arrowleft']);
const DRIVE_RIGHT = new Set(['d', 'arrowright']);
const THRUST = new Set(['w', 'arrowup']);
const PAN_THRESHOLD = 5;

export function attachPointerAndKeys(canvas, game, toolbar) {
  const held = new Set();
  let panning = null;

  const worldOf = (event) => {
    const box = canvas.getBoundingClientRect();
    return game.camera.toWorld(event.clientX - box.left, event.clientY - box.top);
  };

  const refreshDrive = () => {
    let drive = 0;
    for (const key of held) {
      if (DRIVE_LEFT.has(key)) drive -= 1;
      if (DRIVE_RIGHT.has(key)) drive += 1;
    }
    game.controls.drive = Math.max(-1, Math.min(1, drive));
    game.controls.thrust = [...held].some((key) => THRUST.has(key));
  };

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('pointerdown', (event) => {
    game.sounds.unlock();
    canvas.setPointerCapture(event.pointerId);
    if (event.button === 1 || event.button === 2) {
      panning = { x: event.clientX, y: event.clientY, moved: false, button: event.button };
      return;
    }
    const world = worldOf(event);
    game.pointerDown(world.x, world.y, 0);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (panning !== null) {
      const dx = event.clientX - panning.x;
      const dy = event.clientY - panning.y;
      if (panning.moved || Math.hypot(dx, dy) > PAN_THRESHOLD) {
        panning.moved = true;
        game.camera.panByPixels(dx, dy);
        game.cameraHeldByPlayer = true;
        panning.x = event.clientX;
        panning.y = event.clientY;
      }
      return;
    }
    const world = worldOf(event);
    game.pointerMove(world.x, world.y);
  });

  canvas.addEventListener('pointerup', (event) => {
    const world = worldOf(event);
    if (panning !== null) {
      // A right click that never became a drag erases what is under it.
      if (!panning.moved && panning.button === 2) game.pointerDown(world.x, world.y, 2);
      panning = null;
      return;
    }
    game.pointerUp(world.x, world.y, 0);
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const box = canvas.getBoundingClientRect();
    game.camera.zoomAt(event.clientX - box.left, event.clientY - box.top, event.deltaY < 0 ? 1.12 : 1 / 1.12);
    game.cameraHeldByPlayer = true;
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    game.sounds.unlock();
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') {
        event.preventDefault();
        game.undo();
      }
      return;
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    held.add(key);
    refreshDrive();
    if (key === 'escape') {
      if (game.hud.menuOpen) game.hud.hideMenu();
      else game.openMenu();
      return;
    }
    if (game.hud.menuOpen) return;
    if (key === ' ' || key === 'enter') game.togglePlay();
    else if (key === 'r' && game.mode === 'live') game.enterBuildMode();
    else if (key === 't') game.slowMo = !game.slowMo;
    else if (key === 'm') {
      game.sounds.setMuted(!game.sounds.muted);
      game.store.muted = game.sounds.muted;
    } else if (key === 'x') game.controls.detonate = game.mode === 'live';
    else if (key === 'z') game.undo();
    else if (key === 'q') game.tools.rotate(-1);
    else if (key === 'e') game.tools.rotate(1);
    else if (key === 'h') game.selectTool('hand');
    else if (key === 'delete' || key === 'backspace') game.selectTool('erase');
    else if (toolbar.toolOfKey.has(key)) game.selectTool(toolbar.toolOfKey.get(key));
  });

  window.addEventListener('keyup', (event) => {
    held.delete(event.key.toLowerCase());
    refreshDrive();
  });

  window.addEventListener('blur', () => {
    held.clear();
    refreshDrive();
  });
}
