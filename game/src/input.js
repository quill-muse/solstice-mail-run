// Keyboard and mouse for the mail plane. Held keys are polled each frame
// for smooth control surfaces; one-shot keys (drop, pause, restart, mute)
// are delivered as events. Mouse steering works while the left button is
// held — the offset from screen centre becomes stick deflection — and the
// wheel trims the throttle.

export function createInput(canvas, handlers) {
  const held = new Set();
  const state = {
    held,
    mouseSteer: false,
    mouseX: 0, // -1..1 from centre
    mouseY: 0,
    wheelSteps: 0,
  };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'KeyM', 'KeyC',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
    'Equal', 'Minus', 'Enter',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Space') handlers.onDrop?.();
    if (event.code === 'KeyP' || event.code === 'Escape') handlers.onPause?.();
    if (event.code === 'KeyR') handlers.onRestart?.();
    if (event.code === 'KeyM') handlers.onMute?.();
    if (event.code === 'KeyC') handlers.onCamera?.();
    if (event.code === 'Enter') handlers.onConfirm?.();
  });

  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });

  window.addEventListener('blur', () => {
    held.clear();
    state.mouseSteer = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      state.mouseSteer = true;
      updateMouse(event);
      handlers.onPointer?.();
    }
  });
  window.addEventListener('pointerup', () => {
    state.mouseSteer = false;
  });
  window.addEventListener('pointermove', (event) => {
    if (state.mouseSteer) updateMouse(event);
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.wheelSteps += event.deltaY < 0 ? 1 : -1;
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    state.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  }

  // Stick deflection: keyboard wins while a key is down, otherwise the
  // held mouse speaks. Returns roll -1..1 (right positive) and pitch
  // -1..1 (climb positive).
  state.stick = function stick() {
    let roll = 0;
    let pitch = 0;
    if (held.has('KeyA') || held.has('ArrowLeft')) roll -= 1;
    if (held.has('KeyD') || held.has('ArrowRight')) roll += 1;
    if (held.has('KeyW') || held.has('ArrowUp')) pitch += 1;
    if (held.has('KeyS') || held.has('ArrowDown')) pitch -= 1;
    if (roll === 0 && pitch === 0 && state.mouseSteer) {
      roll = clampStick(state.mouseX * 1.6);
      pitch = clampStick(-state.mouseY * 1.6);
    }
    return { roll, pitch };
  };

  state.throttleDelta = function throttleDelta(dt) {
    let delta = 0;
    if (held.has('ShiftLeft') || held.has('ShiftRight') || held.has('Equal')) delta += dt * 0.55;
    if (held.has('ControlLeft') || held.has('ControlRight') || held.has('Minus')) delta -= dt * 0.55;
    if (state.wheelSteps !== 0) {
      delta += state.wheelSteps * 0.06;
      state.wheelSteps = 0;
    }
    return delta;
  };

  return state;
}

function clampStick(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}
