// What the car is, in numbers. The film, the driving and the sound all read these.
import { clamp, lerp } from '../core/math.js';

export const GRAVITY = 9.81;
/** Rolling radius of the wheels, the wheelbase, half the track front and rear, all in metres. */
export const WHEEL = 0.348, BASE = 2.65, FRONT = 1.36, REAR = -1.29, TRACK = 0.83;

const RATIOS = [0, 3.13, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], FINAL = 4.1;
export const IDLE = 950, REDLINE = 8600;
export const rpmAt = (v, gear) => (v / WHEEL) * RATIOS[gear] * FINAL * 9.5493;
/** Pull at the wheels in this gear, as a share of its best (fades toward the red line). */
export const torque = (rpm) => clamp(lerp(0.62, 1, clamp((rpm - 1800) / 4200)) * (1 - 0.35 * clamp((rpm - 7600) / 1600)));

/** Seven speeds, changed in a tenth of a second. `shift` runs 1 to 0 after each change. */
export function gearbox(gear = 0) {
  const b = { gear, rpm: IDLE, shift: 0 };
  let rest = 0;
  return {
    get gear() { return b.gear; },
    step(dt, v, throttle) {
      if (!b.gear) { b.gear = 1; while (b.gear < 7 && rpmAt(v, b.gear) > 7600) b.gear++; }
      rest -= dt;
      const up = lerp(6400, 8350, throttle), down = lerp(2900, 5000, throttle);
      if (rest <= 0) {
        if (b.gear < 7 && rpmAt(v, b.gear) > up) { b.gear++; rest = 0.38; b.shift = 1; }
        else if (b.gear > 1 && rpmAt(v, b.gear) < down && rpmAt(v, b.gear - 1) < 7900) { b.gear--; rest = 0.2; b.shift = -1; }
      }
      const sign = Math.sign(b.shift);
      b.shift = sign * Math.max(0, Math.abs(b.shift) - dt / 0.16);
      const want = Math.max(IDLE + throttle * 900 * clamp(1 - v / 6), rpmAt(v, b.gear));
      b.rpm += (want - b.rpm) * Math.min(1, dt * 26);
      return b;
    },
  };
}
