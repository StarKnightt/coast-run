// Keys, a gamepad, and on a phone two steering halves and two pedals, all turned into the same few numbers.
const KEYS = { KeyW: 'go', ArrowUp: 'go', KeyS: 'stop', ArrowDown: 'stop', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'hand' };

export class Input {
  constructor() {
    this.on = false;
    this.down = new Set();
    this.touch = new Set();
    this.want = { steer: 0, throttle: 0, brake: 0, boost: false, hand: false };
    this.used = false;
    addEventListener('keydown', (e) => {
      const k = KEYS[e.code];
      if (!k || !this.on || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.down.add(e.code);
      this.used = true;
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.clear());
    for (const b of document.querySelectorAll('[data-hold]')) {
      const name = b.dataset.hold;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} b.classList.add('on'); this.touch.add(name); this.used = true; });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, () => { b.classList.remove('on'); this.touch.delete(name); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  clear() { this.down.clear(); this.touch.clear(); }

  read() {
    const held = (n) => this.touch.has(n) || [...this.down].some((c) => KEYS[c] === n), w = this.want;
    w.steer = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
    w.throttle = held('go') ? 1 : 0;
    w.brake = held('stop') ? 1 : 0;
    w.boost = held('boost');
    w.hand = held('hand');
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const x = pad.axes[0] || 0, bent = Math.sign(x) * Math.max(0, (Math.abs(x) - 0.12) / 0.88) ** 1.5;
      if (bent) w.steer = bent;
      w.throttle = Math.max(w.throttle, pad.buttons[7]?.value || 0);
      w.brake = Math.max(w.brake, pad.buttons[6]?.value || 0);
      w.boost ||= !!pad.buttons[0]?.pressed;
      w.hand ||= !!pad.buttons[1]?.pressed;
      if (bent || w.throttle) this.used = true;
    }
    if (w.boost && !w.brake) w.throttle = 1;
    return w;
  }
}
