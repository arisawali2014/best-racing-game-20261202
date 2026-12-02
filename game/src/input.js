/**
 * Keyboard input state manager with edge-triggered press tracking.
 */

const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export function createInput(target = window) {
  const held = new Set();
  const just = new Set();
  let firstGestureFired = false;
  const gestureListeners = [];

  function notifyGesture() {
    if (firstGestureFired) return;
    firstGestureFired = true;
    for (const cb of gestureListeners) cb();
  }

  function onKeyDown(e) {
    if (PREVENT_DEFAULT_KEYS.has(e.code)) {
      e.preventDefault();
    }
    notifyGesture();
    if (!held.has(e.code)) {
      just.add(e.code);
    }
    held.add(e.code);
  }

  function onKeyUp(e) {
    held.delete(e.code);
  }

  function onPointerDown() {
    notifyGesture();
  }

  function onBlur() {
    held.clear();
  }

  target.addEventListener('keydown', onKeyDown, { passive: false });
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('pointerdown', onPointerDown);
  target.addEventListener('blur', onBlur);

  return {
    onFirstGesture(cb) {
      if (firstGestureFired) cb();
      else gestureListeners.push(cb);
    },
    isDown(code) {
      return held.has(code);
    },
    wasPressed(code) {
      return just.has(code);
    },
    /** Returns normalized driving controls for the current tick. */
    getDriving() {
      const throttle = held.has('ArrowUp') || held.has('KeyW');
      const brake = held.has('ArrowDown') || held.has('KeyS');
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      const handbrake = held.has('Space');
      const nitro = held.has('ShiftLeft') || held.has('ShiftRight');
      return {
        throttle,
        brake,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        handbrake,
        nitro,
      };
    },
    wasAnyPressed(codes) {
      for (const c of codes) {
        if (just.has(c)) return true;
      }
      return false;
    },
    clearFrame() {
      just.clear();
    },
    destroy() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('blur', onBlur);
    },
  };
}
