// How bright the picture is set, the way an operator would: closed a little into the sun, opened in the shade of the
// streets and in the tunnel, a moment late each time, so the light outside floods in. Only the car's place and the view
// decide, so any frame can be drawn alone.
import { smoothstep, lerp, clamp } from '../core/math.js';
import { AT, TUNNEL } from '../road/path.js';

export function metered(into, car, eye) {
  const open = lerp(lerp(0.66, 0.94, smoothstep(-0.8, 0.1, into)), 0.64, smoothstep(0.15, 0.92, into));
  const s = car.s, low = 1 - smoothstep(4, 14, eye.y - car.pos.y);
  const inside = smoothstep(TUNNEL.s0 - 2, TUNNEL.s0 + 46, s) * (1 - smoothstep(TUNNEL.s1 - 4, TUNNEL.s1 + 38, s));
  const street = smoothstep(AT.gate - 18, AT.gate + 16, s) * (1 - smoothstep(AT.quay - 26, AT.quay + 6, s));
  return open * lerp(1, 2.7, inside) * lerp(1, lerp(1.95, 1.6, smoothstep(0.2, 0.9, into)), clamp(street * low));
}
