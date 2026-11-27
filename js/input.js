/* ============================================================
   SUNSET CITY — keyboard input
   ============================================================ */
(function (G) {
  'use strict';

  class Input {
    constructor() {
      this.down = new Set();
      this.pressed = new Set();
      this.released = new Set();
      this._blocked = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];

      window.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (this._blocked.indexOf(e.code) !== -1) e.preventDefault();
        if (!this.down.has(e.code)) this.pressed.add(e.code);
        this.down.add(e.code);
      }, { passive: false });

      window.addEventListener('keyup', (e) => {
        if (this.down.has(e.code)) this.released.add(e.code);
        this.down.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.down.clear();
        this.pressed.clear();
        this.released.clear();
      });
    }

    isDown(code) { return this.down.has(code); }
    wasPressed(code) { return this.pressed.has(code); }
    wasReleased(code) { return this.released.has(code); }

    anyPressed() { return this.pressed.size > 0; }

    axisX() {
      let x = 0;
      if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
      if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
      return x;
    }
    axisY() {
      let y = 0;
      if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
      if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
      return y;
    }
    sprint() { return this.isDown('ShiftLeft') || this.isDown('ShiftRight'); }

    endFrame() {
      this.pressed.clear();
      this.released.clear();
    }
  }

  G.Input = Input;
})(window.GTA);
