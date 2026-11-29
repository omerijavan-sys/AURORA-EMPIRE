// A simple driver used only by the tests: aims for a clear lane and slows before sharp bends.
import { gap } from '../src/sim.js';

export function autopilot(race, useNitro = true) {
  const p = race.player;
  const others = [...race.traffic, ...race.rivals, ...race.police.filter(c => !c.stopped)];
  const clear = lane => Math.min(120, ...others.map(o => {
    const ahead = gap(race, o.s, p.s);
    return ahead > -2 && Math.abs(o.d - lane) < 2.7 ? ahead : 120;
  }));
  const lanes = [-6, -3, 0, 3, 6];
  const want = lanes.reduce((best, l) => (clear(l) - Math.abs(l - p.d) * 1.5 > clear(best) - Math.abs(best - p.d) * 1.5 ? l : best), 0);
  const k = race.track.curveAt(p.s + 15);
  const aim = Math.max(-0.2, Math.min(0.2, (want - p.d) * 0.05));
  const steer = Math.max(-1, Math.min(1, (aim - p.h) * 5 + k * p.v * 0.25));
  const sharp = Math.abs(race.track.curveAt(p.s + 40));
  return { steer, brake: false, nitro: useNitro && sharp < 0.006 && clear(want) > 60 };
}
