/**
 * Map validator (runs in CI):
 *  - floating geometry: every brush must touch the ground or another brush (unless HANGING)
 *  - spawns & trial start must have standing room and ground beneath
 *  - buried props, obstructed launch pads and duplicate brushes
 *  - checkpoints reachable on the bot nav graph (warning) / nav graph sanity
 */
import { MAPS, World, BF, buildNavGraph, nearestNode, findPath, HULL_MINS, HULL_STAND, newTrace, Brush, v3 } from '../packages/shared/src/index';

const TOL = 0.12;
let errors = 0, warnings = 0;
const err = (m: string) => { errors++; console.log('  ERROR ' + m); };
const warn = (m: string) => { warnings++; console.log('  warn  ' + m); };

function touches(a: Brush, b: Brush) {
  return a.min.x <= b.max.x + TOL && a.max.x >= b.min.x - TOL && a.min.y <= b.max.y + TOL && a.max.y >= b.min.y - TOL && a.min.z <= b.max.z + TOL && a.max.z >= b.min.z - TOL;
}

for (const map of Object.values(MAPS)) {
  console.log(`\n[${map.id}] ${map.name}: ${map.brushes.length} brushes`);
  const w = new World(map.brushes);
  const groundY = Math.min(...w.brushes.map((b) => b.max.y).filter((y) => y <= 0.01));
  // floating check via connectivity from ground-level brushes
  const n = w.brushes.length;
  const supported = new Uint8Array(n);
  const queue: number[] = [];
  w.brushes.forEach((b, i) => { if (b.min.y <= Math.max(0.01, groundY + 0.2) || (b.flags & BF.HANGING) || (b.flags & BF.PLAYER_CLIP)) { supported[i] = 1; queue.push(i); } });
  while (queue.length) {
    const i = queue.pop()!;
    for (let j = 0; j < n; j++) if (!supported[j] && touches(w.brushes[i], w.brushes[j])) { supported[j] = 1; queue.push(j); }
  }
  w.brushes.forEach((b, i) => { if (!supported[i]) err(`floating brush #${i} mat=${b.def.mat} at [${b.def.p}] size [${b.def.s}]`); });
  // Touching surfaces are normal for stacks. Test for penetration against
  // both sets of face planes so rotated crates and sloped banks are respected.
  const separated = (a: Brush, b: Brush) => a.planes.some(({ n, d }) =>
    b.verts.every(v => n.x * v.x + n.y * v.y + n.z * v.z >= d - .08));
  for (const a of w.brushes) {
    if (a.flags & BF.DECOR) continue;
    const trunk = a.def.mat === 'wood' && (a.flags & BF.INVISIBLE);
    if (!trunk && !(a.flags & BF.JUMPPAD) && !/^(crate|container)(_|$)/.test(a.def.mat)) continue;
    for (const b of w.brushes) {
      if (a === b || b.flags & BF.DECOR || !touches(a, b)) continue;
      if (!separated(a, b) && !separated(b, a)) {
        err(`embedded ${a.def.mat} #${a.index} at [${a.def.p}] intersects ${b.def.mat} #${b.index}`);
      }
    }
  }
  // duplicates
  const seen = new Map<string, number>();
  w.brushes.forEach((b, i) => {
    const k = JSON.stringify([b.def.p, b.def.s, b.def.yaw ?? 0, b.def.shape ?? 'box']);
    if (seen.has(k)) warn(`duplicate brush #${i} == #${seen.get(k)} (${b.def.mat})`); else seen.set(k, i);
  });
  // spawns
  const tr = newTrace();
  const checkSpawn = (label: string, p: [number, number, number]) => {
    const pos = v3(p[0], p[1] + 0.05, p[2]);
    if (w.testBox(pos, HULL_MINS, HULL_STAND)) { err(`${label} at [${p}] is inside geometry`); return; }
    w.trace(tr, pos, v3(p[0], p[1] - 1.5, p[2]), HULL_MINS, HULL_STAND);
    if (tr.fraction >= 1) err(`${label} at [${p}] has no ground below`);
    if (p[1] < map.killY) err(`${label} below kill plane`);
  };
  map.spawns.forEach((s, i) => checkSpawn(`spawn ${i}`, s.p));
  if (map.modes.includes('tdm')) for (const t of [0, 1]) if (map.spawns.filter((s) => s.team === t).length < 3) err(`team ${t} has fewer than 3 spawns`);
  map.duelSpawns?.forEach((s, i) => checkSpawn(`duel spawn ${i}`, s.p));
  if (map.trial) checkSpawn('trial start', map.trial.start.p);
  // nav graph
  const t0 = performance.now();
  const nav = buildNavGraph(w, map);
  const edges = nav.to.length;
  console.log(`  nav: ${nav.count} nodes, ${edges} links (${(performance.now() - t0).toFixed(0)} ms)`);
  if (map.modes.includes('ffa') && nav.count < 100) err('nav graph too small');
  if (map.modes.includes('ffa')) {
    // spawns should be mutually reachable for bots
    const nodes = map.spawns.map((s) => nearestNode(nav, v3(...s.p)));
    nodes.forEach((n0, i) => { if (n0 < 0) warn(`spawn ${i} has no nearby nav node`); });
    let unreachable = 0;
    for (let i = 1; i < nodes.length; i++) if (nodes[0] >= 0 && nodes[i] >= 0 && !findPath(nav, nodes[0], nodes[i], 40000)) { unreachable++; warn(`bots cannot path spawn 0 -> spawn ${i}`); }
    if (unreachable > nodes.length / 3) err('too many spawns unreachable for bots');
  }
  if (map.trial) {
    for (const [i, cp] of map.trial.checkpoints.entries()) {
      const c = v3(cp.p[0], cp.p[1] + 0.2, cp.p[2]);
      if (nearestNode(nav, c, 4) < 0) warn(`checkpoint ${i} has no nav node nearby (may still be reachable by players)`);
    }
  }
}
console.log(`\n${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
