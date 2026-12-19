import { Vec3, v3, dot, clamp, lenXZ } from '../math/vec3';
import { World, newTrace, TraceResult, MASK_PLAYER } from '../physics/world';
import { BF } from '../physics/brush';
import { MOVE } from './config';
import { BTN, MEV, MoveInput, MoveState, PlayerMove } from './types';

/*
 * Kinematic player controller.
 *
 * Quake/Source lineage collision (axis-aligned hull, collide-and-slide, step-up),
 * Source air acceleration (air strafing / bunny hopping), plus parkour states:
 * slide, wall run, wall jump, double jump, mantle and vault.
 *
 * Pure function of (world, state, input, dt) -> state. No allocations in the hot path.
 * Runs identically on client (prediction) and server (authority).
 */

const C = MOVE;
const tr: TraceResult = newTrace();
const tr2: TraceResult = newTrace();
const tmpA = v3(), tmpB = v3(), tmpC = v3(), wish = v3(), fwdV = v3(), rightV = v3();
const planes: Vec3[] = [v3(), v3(), v3(), v3(), v3()];
const primal = v3(), startPos = v3(), startVel = v3(), downPos = v3(), downVel = v3();

export const HULL_MINS = v3(-C.radius, 0, -C.radius);
export const HULL_STAND = v3(C.radius, C.standHeight, C.radius);
export const HULL_CROUCH = v3(C.radius, C.crouchHeight, C.radius);

export const hullMax = (s: PlayerMove) => (s.crouched ? HULL_CROUCH : HULL_STAND);
export const eyeHeight = (s: PlayerMove) => (s.crouched ? C.crouchEye : C.standEye);

function clipVelocity(out: Vec3, v: Vec3, n: Vec3, overbounce: number) {
  const backoff = dot(v, n) * overbounce;
  out.x = v.x - n.x * backoff; out.y = v.y - n.y * backoff; out.z = v.z - n.z * backoff;
  // avoid tiny residual into plane
  const adjust = dot(out, n);
  if (adjust < 0) { out.x -= n.x * adjust; out.y -= n.y * adjust; out.z -= n.z * adjust; }
}

/** Quake-style collide and slide. Returns true if movement was blocked by something. */
function slideMove(world: World, s: PlayerMove, dt: number): boolean {
  const maxs = hullMax(s);
  let timeLeft = dt;
  let numPlanes = 0;
  let blocked = false;
  primal.x = s.vel.x; primal.y = s.vel.y; primal.z = s.vel.z;
  for (let bump = 0; bump < 4; bump++) {
    tmpA.x = s.pos.x + s.vel.x * timeLeft; tmpA.y = s.pos.y + s.vel.y * timeLeft; tmpA.z = s.pos.z + s.vel.z * timeLeft;
    world.trace(tr, s.pos, tmpA, HULL_MINS, maxs, MASK_PLAYER);
    if (tr.allSolid) { if (!unstick(world, s)) { s.vel.y = 0; return true; } continue; }
    if (tr.fraction > 0) { s.pos.x = tr.end.x; s.pos.y = tr.end.y; s.pos.z = tr.end.z; numPlanes = 0; }
    if (tr.fraction === 1) break;
    blocked = true;
    timeLeft -= timeLeft * tr.fraction;
    if (numPlanes >= planes.length) { s.vel.x = s.vel.y = s.vel.z = 0; return true; }
    const p = planes[numPlanes++];
    p.x = tr.normal.x; p.y = tr.normal.y; p.z = tr.normal.z;
    // Find a velocity parallel to all hit planes.
    let i = 0;
    for (; i < numPlanes; i++) {
      clipVelocity(tmpB, s.vel, planes[i], 1.001);
      let j = 0;
      for (; j < numPlanes; j++) if (j !== i && dot(tmpB, planes[j]) < 0) break;
      if (j === numPlanes) break;
    }
    if (i !== numPlanes) {
      s.vel.x = tmpB.x; s.vel.y = tmpB.y; s.vel.z = tmpB.z;
    } else {
      if (numPlanes !== 2) { s.vel.x = s.vel.y = s.vel.z = 0; break; }
      // crease: slide along the line where the two planes meet
      const a = planes[0], b = planes[1];
      tmpC.x = a.y * b.z - a.z * b.y; tmpC.y = a.z * b.x - a.x * b.z; tmpC.z = a.x * b.y - a.y * b.x;
      const l = Math.hypot(tmpC.x, tmpC.y, tmpC.z) || 1;
      tmpC.x /= l; tmpC.y /= l; tmpC.z /= l;
      const d = dot(tmpC, s.vel);
      s.vel.x = tmpC.x * d; s.vel.y = tmpC.y * d; s.vel.z = tmpC.z * d;
    }
    if (dot(s.vel, primal) <= 0) { s.vel.x = s.vel.y = s.vel.z = 0; break; }
  }
  return blocked;
}

const UNSTICK: [number, number, number][] = [
  [0, 0.02, 0], [0, 0.1, 0], [0, 0.25, 0], [0, 0.5, 0], [0.2, 0, 0], [-0.2, 0, 0], [0, 0, 0.2], [0, 0, -0.2],
  [0.4, 0.2, 0], [-0.4, 0.2, 0], [0, 0.2, 0.4], [0, 0.2, -0.4], [0, 1.0, 0],
];
/** Push the player out of solid geometry (spawn on exact surface, crouch edge cases...). */
function unstick(world: World, s: PlayerMove): boolean {
  const maxs = hullMax(s);
  for (const [x, y, z] of UNSTICK) {
    tmpB.x = s.pos.x + x; tmpB.y = s.pos.y + y; tmpB.z = s.pos.z + z;
    if (!world.testBox(tmpB, HULL_MINS, maxs)) { s.pos.x = tmpB.x; s.pos.y = tmpB.y; s.pos.z = tmpB.z; return true; }
  }
  return false;
}

/** Slide move with automatic step-up over small ledges/stairs (grounded only). */
function stepSlideMove(world: World, s: PlayerMove, dt: number, canStep: boolean) {
  startPos.x = s.pos.x; startPos.y = s.pos.y; startPos.z = s.pos.z;
  startVel.x = s.vel.x; startVel.y = s.vel.y; startVel.z = s.vel.z;
  if (!slideMove(world, s, dt) || !canStep) return;
  // result without stepping
  downPos.x = s.pos.x; downPos.y = s.pos.y; downPos.z = s.pos.z;
  downVel.x = s.vel.x; downVel.y = s.vel.y; downVel.z = s.vel.z;
  const maxs = hullMax(s);
  // step up
  tmpA.x = startPos.x; tmpA.y = startPos.y + C.stepSize; tmpA.z = startPos.z;
  world.trace(tr, startPos, tmpA, HULL_MINS, maxs);
  if (tr.allSolid) return;
  const stepUp = tr.end.y - startPos.y;
  s.pos.x = tr.end.x; s.pos.y = tr.end.y; s.pos.z = tr.end.z;
  s.vel.x = startVel.x; s.vel.y = startVel.y; s.vel.z = startVel.z;
  slideMove(world, s, dt);
  // step back down
  tmpA.x = s.pos.x; tmpA.y = s.pos.y - stepUp - 0.02; tmpA.z = s.pos.z;
  world.trace(tr, s.pos, tmpA, HULL_MINS, maxs);
  const landedOnWalkable = tr.fraction < 1 && tr.normal.y >= C.walkableNormal;
  if (!tr.allSolid) { s.pos.x = tr.end.x; s.pos.y = tr.end.y; s.pos.z = tr.end.z; }
  const dDown = (downPos.x - startPos.x) ** 2 + (downPos.z - startPos.z) ** 2;
  const dUp = (s.pos.x - startPos.x) ** 2 + (s.pos.z - startPos.z) ** 2;
  if (!landedOnWalkable || dDown >= dUp - 1e-6) {
    // stepping didn't help; keep the plain slide result
    s.pos.x = downPos.x; s.pos.y = downPos.y; s.pos.z = downPos.z;
    s.vel.x = downVel.x; s.vel.y = downVel.y; s.vel.z = downVel.z;
  } else {
    s.vel.y = downVel.y > 0 ? 0 : downVel.y;
    if (s.vel.y < 0) s.vel.y = 0;
  }
}

function categorize(world: World, s: PlayerMove) {
  if (s.vel.y > 2.5 && s.state !== MoveState.Ground && s.state !== MoveState.Slide) { s.grounded = false; s.groundBrush = -1; return; }
  tmpA.x = s.pos.x; tmpA.y = s.pos.y - 0.06; tmpA.z = s.pos.z;
  world.trace(tr, s.pos, tmpA, HULL_MINS, hullMax(s));
  if (tr.fraction < 1 && tr.normal.y >= C.walkableNormal) {
    s.grounded = true;
    s.groundNormal.x = tr.normal.x; s.groundNormal.y = tr.normal.y; s.groundNormal.z = tr.normal.z;
    s.groundBrush = tr.brush;
  } else {
    s.grounded = false; s.groundBrush = -1;
    s.groundNormal.x = 0; s.groundNormal.y = 1; s.groundNormal.z = 0;
  }
}

function friction(v: Vec3, fric: number, stop: number, dt: number) {
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 0.01) { v.x = 0; v.z = 0; return; }
  const control = speed < stop ? stop : speed;
  const ns = Math.max(0, speed - control * fric * dt) / speed;
  v.x *= ns; v.y *= ns; v.z *= ns;
}

function accelerate(v: Vec3, dir: Vec3, wishSpeed: number, accel: number, dt: number) {
  const cur = dot(v, dir);
  const add = wishSpeed - cur;
  if (add <= 0) return;
  const a = Math.min(accel * dt * wishSpeed, add);
  v.x += a * dir.x; v.y += a * dir.y; v.z += a * dir.z;
}

function airAccelerate(v: Vec3, dir: Vec3, wishSpeed: number, accel: number, dt: number) {
  const capped = Math.min(wishSpeed, C.airWishCap);
  const cur = dot(v, dir);
  const add = capped - cur;
  if (add <= 0) return;
  const a = Math.min(accel * wishSpeed * dt, add);
  v.x += a * dir.x; v.z += a * dir.z;
}

function canStand(world: World, s: PlayerMove, pos: Vec3): boolean {
  return !world.testBox(pos, HULL_MINS, HULL_STAND);
}

/** Probe for a runnable wall on a side. Writes the wall normal into out. */
function probeWall(world: World, s: PlayerMove, dirX: number, dirZ: number, dist: number, out: Vec3): boolean {
  tmpA.x = s.pos.x + dirX * dist; tmpA.y = s.pos.y; tmpA.z = s.pos.z + dirZ * dist;
  world.trace(tr2, s.pos, tmpA, HULL_MINS, hullMax(s));
  if (tr2.fraction >= 1 || tr2.startSolid) return false;
  if (Math.abs(tr2.normal.y) > 0.25) return false;
  const b = world.brushes[tr2.brush];
  if (b && b.flags & BF.NO_WALLRUN) return false;
  out.x = tr2.normal.x; out.y = 0; out.z = tr2.normal.z;
  const l = Math.hypot(out.x, out.z); out.x /= l; out.z /= l;
  return true;
}

function heightAboveGround(world: World, s: PlayerMove, maxDist: number): number {
  tmpA.x = s.pos.x; tmpA.y = s.pos.y - maxDist; tmpA.z = s.pos.z;
  world.trace(tr2, s.pos, tmpA, HULL_MINS, hullMax(s));
  return tr2.fraction < 1 && tr2.normal.y >= C.walkableNormal ? tr2.fraction * maxDist : Infinity;
}

const wallN = v3();

function tryStartWallRun(world: World, s: PlayerMove, input: MoveInput): boolean {
  if (s.crouched || input.fwd <= 0) return false;
  const hs = lenXZ(s.vel);
  if (hs < C.wallRunMinSpeed) return false;
  if (s.vel.y < -12) return false;
  // probe right, left, and along velocity
  const cands: [number, number][] = [
    [rightV.x, rightV.z], [-rightV.x, -rightV.z], [s.vel.x / hs, s.vel.z / hs],
  ];
  for (const [dx, dz] of cands) {
    if (!probeWall(world, s, dx, dz, C.wallRunProbe, wallN)) continue;
    if (s.hasLastWall && wallN.x * s.lastWallNormal.x + wallN.z * s.lastWallNormal.z > 0.9) continue;
    // must be moving mostly along the wall, not straight into it
    const into = -(s.vel.x * wallN.x + s.vel.z * wallN.z) / hs;
    if (into > 0.82) continue;
    const along = Math.sqrt(Math.max(0, hs * hs - (s.vel.x * wallN.x + s.vel.z * wallN.z) ** 2));
    if (along < C.wallRunMinSpeed * 0.8) continue;
    if (heightAboveGround(world, s, C.wallRunMinHeight) < C.wallRunMinHeight) return false;
    // start
    s.state = MoveState.WallRun;
    s.wallNormal.x = wallN.x; s.wallNormal.y = 0; s.wallNormal.z = wallN.z;
    s.wallTime = s.wallGrace = 0;
    const vn = s.vel.x * wallN.x + s.vel.z * wallN.z;
    s.vel.x -= wallN.x * vn; s.vel.z -= wallN.z * vn;
    s.vel.y = clamp(s.vel.y, 0.6, 4);
    s.airJumps = C.airJumps;
    s.events |= MEV.WALLRUN_START;
    s.padAir = false;
    return true;
  }
  return false;
}

function endWallRun(s: PlayerMove, push: number) {
  s.state = MoveState.Air;
  s.lastWallNormal.x = s.wallNormal.x; s.lastWallNormal.y = 0; s.lastWallNormal.z = s.wallNormal.z;
  s.hasLastWall = true;
  s.vel.x += s.wallNormal.x * push; s.vel.z += s.wallNormal.z * push;
  s.events |= MEV.WALLRUN_END;
}

/** Look for a ledge in front of the player we can climb onto. */
function tryMantle(world: World, s: PlayerMove, maxH: number, vault: boolean): boolean {
  const reach = vault ? C.vaultReach : C.mantleReach;
  const fx = fwdV.x, fz = fwdV.z;
  const maxs = HULL_STAND;
  // 1) is there a wall right in front?
  tmpA.x = s.pos.x + fx * reach; tmpA.y = s.pos.y + 0.05; tmpA.z = s.pos.z + fz * reach;
  world.trace(tr2, s.pos, tmpA, HULL_MINS, hullMax(s));
  if (tr2.fraction >= 1 || tr2.startSolid || Math.abs(tr2.normal.y) > 0.3) return false;
  if (-(tr2.normal.x * fx + tr2.normal.z * fz) < 0.5) return false;
  const hitDist = tr2.fraction * reach;
  // 2) find the ledge top by tracing down from above, slightly past the wall
  let px = s.pos.x + fx * (hitDist + C.radius + 0.12), pz = s.pos.z + fz * (hitDist + C.radius + 0.12);
  tmpA.x = px; tmpA.y = s.pos.y + maxH + 0.05; tmpA.z = pz;
  tmpB.x = px; tmpB.y = s.pos.y + C.mantleMinHeight - 0.05; tmpB.z = pz;
  world.trace(tr2, tmpA, tmpB, HULL_MINS, maxs);
  if (tr2.startSolid || tr2.fraction >= 1 || tr2.normal.y < C.walkableNormal) return false;
  const ledgeY = tr2.end.y + 0.01;
  const h = ledgeY - s.pos.y;
  if (h < C.mantleMinHeight || h > maxH + 0.011) return false;
  // 3) clearance: straight up from current position, then across onto the ledge
  tmpA.x = s.pos.x; tmpA.y = ledgeY; tmpA.z = s.pos.z;
  world.trace(tr2, s.pos, tmpA, HULL_MINS, hullMax(s));
  if (tr2.fraction < 1) return false;
  tmpB.x = px; tmpB.y = ledgeY; tmpB.z = pz;
  world.trace(tr2, tmpA, tmpB, HULL_MINS, maxs);
  if (tr2.fraction < 1 || tr2.startSolid) return false;
  // Carry the runner across narrow rails. Stop at the lip on wide platforms
  // or when another obstacle blocks the follow-through.
  if (vault) {
    tmpA.x = px + fx * 1.25; tmpA.y = ledgeY; tmpA.z = pz + fz * 1.25;
    world.trace(tr2, tmpB, tmpA, HULL_MINS, maxs);
    if (!tr2.startSolid && tr2.fraction === 1) {
      tmpB.x = tmpA.x; tmpB.y = ledgeY - .15; tmpB.z = tmpA.z;
      world.trace(tr2, tmpA, tmpB, HULL_MINS, maxs);
      if (tr2.fraction === 1 && !tr2.startSolid) {
        px = tmpA.x; pz = tmpA.z;
      }
    }
  }
  s.state = MoveState.Mantle;
  s.mantleFrom.x = s.pos.x; s.mantleFrom.y = s.pos.y; s.mantleFrom.z = s.pos.z;
  s.mantleTo.x = px; s.mantleTo.y = ledgeY; s.mantleTo.z = pz;
  s.mantleT = 0;
  const hs = lenXZ(s.vel);
  if (vault) {
    s.mantleDur = Math.max(.19, Math.hypot(px - s.pos.x, pz - s.pos.z) / Math.max(hs, C.sprintSpeed));
    s.mantleExit = Math.max(hs, C.sprintSpeed);
    s.events |= MEV.VAULT;
  } else {
    s.mantleDur = C.mantleBaseTime + C.mantleHeightTime * (h / maxH);
    s.mantleExit = Math.max(hs * .9, 4.8);
    s.events |= MEV.MANTLE;
  }
  s.crouched = false;
  s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
  s.airJumps = C.airJumps;
  return true;
}

function updateMantle(world: World, s: PlayerMove, dt: number) {
  s.mantleT += dt;
  const t = Math.min(1, s.mantleT / s.mantleDur);
  // rise first, then move forward: vertical eases out quickly, horizontal eases in
  const ty = 1 - (1 - Math.min(1, t * 1.35)) ** 2;
  const txz = t * t * (3 - 2 * t);
  s.pos.x = s.mantleFrom.x + (s.mantleTo.x - s.mantleFrom.x) * txz;
  s.pos.y = s.mantleFrom.y + (s.mantleTo.y - s.mantleFrom.y) * ty;
  s.pos.z = s.mantleFrom.z + (s.mantleTo.z - s.mantleFrom.z) * txz;
  if (t >= 1) {
    categorize(world, s);
    s.state = s.grounded ? MoveState.Ground : MoveState.Air;
    const dx = s.mantleTo.x - s.mantleFrom.x, dz = s.mantleTo.z - s.mantleFrom.z;
    const l = Math.hypot(dx, dz) || 1;
    s.vel.x = (dx / l) * s.mantleExit; s.vel.y = 0; s.vel.z = (dz / l) * s.mantleExit;
  }
}

function doGroundJump(s: PlayerMove) {
  s.vel.y = C.jumpSpeed;
  if (s.state === MoveState.Slide) s.events |= MEV.SLIDE_END;
  s.state = MoveState.Air;
  s.grounded = false;
  s.coyote = 0;
  s.jumpBuffer = 0;
  s.airTime = 0;
  s.events |= MEV.JUMP;
}

/** Advance one player by one tick. */
export function movePlayer(world: World, s: PlayerMove, input: MoveInput, dt: number, pace = 1) {
  s.events = 0;
  s.fallDmg = 0;
  s.wallGrace = Math.max(0, s.wallGrace - dt);
  const pressed = input.buttons & ~s.prevButtons;
  s.prevButtons = input.buttons;
  s.yaw = input.yaw;
  s.pitch = clamp(input.pitch, -1.55, 1.55);
  if (pressed & BTN.JUMP) s.jumpBuffer = C.jumpBuffer; else s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);
  s.slideBoostCd = Math.max(0, s.slideBoostCd - dt);

  // basis vectors from yaw
  fwdV.x = -Math.sin(s.yaw); fwdV.y = 0; fwdV.z = -Math.cos(s.yaw);
  rightV.x = Math.cos(s.yaw); rightV.y = 0; rightV.z = -Math.sin(s.yaw);
  const fIn = clamp(input.fwd, -1, 1), rIn = clamp(input.right, -1, 1);
  wish.x = fwdV.x * fIn + rightV.x * rIn; wish.y = 0; wish.z = fwdV.z * fIn + rightV.z * rIn;
  let wishLen = Math.hypot(wish.x, wish.z);
  if (wishLen > 1) { wish.x /= wishLen; wish.z /= wishLen; wishLen = 1; }
  const wishDirX = wishLen > 0 ? wish.x / wishLen : 0, wishDirZ = wishLen > 0 ? wish.z / wishLen : 0;
  tmpC.x = wishDirX; tmpC.y = 0; tmpC.z = wishDirZ;
  const wishDir = tmpC;

  if (s.state === MoveState.Mantle) { updateMantle(world, s, dt); return; }

  const wantCrouch = (input.buttons & BTN.CROUCH) !== 0;
  s.sprinting = (input.buttons & BTN.SPRINT) !== 0 && fIn > 0.3 && !s.crouched;

  // --- crouch / uncrouch (in air: keep head fixed, lift feet) ---
  if (wantCrouch && !s.crouched) {
    s.crouched = true;
    if (!s.grounded) {
      tmpA.x = s.pos.x; tmpA.y = s.pos.y + (C.standHeight - C.crouchHeight); tmpA.z = s.pos.z;
      world.trace(tr, s.pos, tmpA, HULL_MINS, HULL_CROUCH);
      s.pos.y = tr.end.y;
    }
  } else if (!wantCrouch && s.crouched && s.state !== MoveState.Slide) {
    // Undo the airborne foot lift before expanding the hull. Stop at any ledge
    // underfoot so a crouch jump can still land on top of it.
    tmpB.x = s.pos.x; tmpB.y = s.pos.y; tmpB.z = s.pos.z;
    if (!s.grounded) {
      tmpA.x = s.pos.x; tmpA.y = s.pos.y - (C.standHeight - C.crouchHeight); tmpA.z = s.pos.z;
      world.trace(tr, s.pos, tmpA, HULL_MINS, HULL_CROUCH);
      tmpB.y = tr.end.y;
    }
    if (canStand(world, s, tmpB)) { s.pos.y = tmpB.y; s.crouched = false; }
  }

  const wasGrounded = s.grounded;
  categorize(world, s);
  if (!s.grounded && wasGrounded && s.state !== MoveState.Air) s.coyote = C.coyoteTime;
  if (s.state === MoveState.Air || s.state === MoveState.WallRun) s.coyote = Math.max(0, s.coyote - dt);

  // landing
  if (s.grounded && (s.state === MoveState.Air || s.state === MoveState.WallRun)) {
    // landSpeed holds the downward speed from before last tick's collision (which zeroes vel.y)
    s.events |= MEV.LAND;
    s.state = MoveState.Ground;
    s.airJumps = C.airJumps;
    s.hasLastWall = false;
    s.wallGrace = 0;
    s.airTime = 0;
    // a hard landing while holding crouch is a roll: it soaks most of the impact and carries into a slide
    const rolled = wantCrouch && s.landSpeed > C.fallSafeSpeed;
    if (!s.padAir) s.fallDmg = fallDamage(s.landSpeed, rolled);
    if (rolled) {
      s.events |= MEV.ROLL;
      const hs = lenXZ(s.vel), min = C.slideMinStart + 0.6;
      if (hs < min) {
        const dx = hs > 0.5 ? s.vel.x / hs : wishLen > 0 ? wishDirX : fwdV.x;
        const dz = hs > 0.5 ? s.vel.z / hs : wishLen > 0 ? wishDirZ : fwdV.z;
        s.vel.x = dx * min; s.vel.z = dz * min;
      }
    }
    // landing into a slide keeps momentum flowing
    if (wantCrouch && lenXZ(s.vel) > C.slideMinStart) startSlide(s, false);
  } else if (!s.grounded && (s.state === MoveState.Ground || s.state === MoveState.Slide)) {
    if (s.state === MoveState.Slide) s.events |= MEV.SLIDE_END;
    s.state = MoveState.Air;
  }

  // jump pads
  if (s.grounded && s.groundBrush >= 0) {
    const gb = world.brushes[s.groundBrush];
    if (gb.flags & BF.JUMPPAD) {
      s.vel.y = gb.def.pad ?? 14;
      if (gb.def.padDir) { s.vel.x = gb.def.padDir[0]; s.vel.z = gb.def.padDir[1]; }
      s.grounded = false; s.state = MoveState.Air; s.airJumps = C.airJumps; s.hasLastWall = false;
      s.jumpBuffer = 0; s.coyote = 0;
      s.events |= MEV.PAD;
      s.padAir = true;
    }
  }
  if (s.grounded) s.padAir = false;

  // --- jumping ---
  if (s.jumpBuffer > 0) {
    if (s.grounded || s.coyote > 0) {
      if (s.state === MoveState.Ground && fIn > .3 && lenXZ(s.vel) > C.vaultMinSpeed && tryMantle(world, s, C.vaultMaxHeight, true)) {
        s.jumpBuffer = 0;
        return;
      }
      doGroundJump(s);
    } else if (s.state === MoveState.WallRun || (s.hasLastWall && s.wallGrace > 0)) {
      // Give a late press just past an edge the same push as a jump on the wall.
      const n = s.state === MoveState.WallRun ? s.wallNormal : s.lastWallNormal;
      s.wallGrace = 0;
      s.vel.x += n.x * C.wallJumpOut + wishDir.x * C.wallJumpWishBoost;
      s.vel.z += n.z * C.wallJumpOut + wishDir.z * C.wallJumpWishBoost;
      s.vel.y = C.wallJumpUp;
      if (s.state === MoveState.WallRun) endWallRun(s, 0);
      s.events &= ~MEV.WALLRUN_END;
      s.events |= MEV.WALLJUMP;
      s.jumpBuffer = 0;
    } else if ((pressed & BTN.JUMP) && s.airJumps > 0) {
      // if the ground is about to arrive, keep the press buffered for a bunny hop instead
      const look = Math.max(0.25, -s.vel.y * C.jumpBuffer);
      const nearGround = s.vel.y < 0 && heightAboveGround(world, s, look) < look;
      if (!nearGround && !tryMantle(world, s, C.mantleMaxHeight, false)) {
        s.airJumps--;
        const hs = lenXZ(s.vel);
        if (wishLen > 0.1) {
          // redirect part of horizontal momentum toward input
          const keep = 1 - C.doubleJumpRedirect;
          const nx = s.vel.x * keep + wishDir.x * hs * C.doubleJumpRedirect;
          const nz = s.vel.z * keep + wishDir.z * hs * C.doubleJumpRedirect;
          const nl = Math.hypot(nx, nz) || 1;
          const target = Math.max(hs, C.walkSpeed * pace * .9);
          s.vel.x = (nx / nl) * target; s.vel.z = (nz / nl) * target;
        }
        s.vel.y = Math.max(s.vel.y, C.doubleJumpSpeed);
        s.events |= MEV.DOUBLE_JUMP;
        s.jumpBuffer = 0;
      } else if ((s.state as MoveState) === MoveState.Mantle) { s.jumpBuffer = 0; return; }
    }
  }

  // --- slide start ---
  if (s.state === MoveState.Ground && (pressed & BTN.CROUCH) && lenXZ(s.vel) > C.slideMinStart) startSlide(s, true);

  // --- state physics ---
  switch (s.state) {
    case MoveState.Ground: {
      const speed = s.crouched ? C.crouchSpeed : s.sprinting ? C.sprintSpeed : C.walkSpeed;
      const backMul = fIn < 0 ? C.backpedalMul : 1;
      // no friction on the tick we land if a jump is queued (bunny hop) - handled by jumping above
      friction(s.vel, C.friction, C.stopSpeed, dt);
      accelerate(s.vel, wishDir, speed * pace * wishLen * backMul, C.groundAccel, dt);
      clipVelocity(s.vel, s.vel, s.groundNormal, 1.0);
      break;
    }
    case MoveState.Slide: {
      s.slideTime += dt;
      // gravity along slope
      const n = s.groundNormal;
      const g = C.gravity * world.gravityScale * n.y;
      const gx = g * n.x, gz = g * n.z;
      s.vel.x += gx * dt; s.vel.z += gz * dt;
      const hs = lenXZ(s.vel);
      const downhill = (gx * s.vel.x + gz * s.vel.z) > 0.5;
      if (!downhill && hs > 0) {
        const ns = Math.max(0, hs - (C.slideDecel + hs * C.slideFriction) * dt) / hs;
        s.vel.x *= ns; s.vel.z *= ns;
      }
      // light steering: rotate velocity toward the input direction without adding speed
      if (wishLen > 0) {
        const hs0 = lenXZ(s.vel);
        if (hs0 > 0.1) {
          s.vel.x += wishDir.x * C.slideSteer * hs0 * dt; s.vel.z += wishDir.z * C.slideSteer * hs0 * dt;
          const k = hs0 / (lenXZ(s.vel) || 1); s.vel.x *= k; s.vel.z *= k;
        }
      }
      const ns2 = lenXZ(s.vel);
      if (ns2 > C.slideMaxSpeed) { s.vel.x *= C.slideMaxSpeed / ns2; s.vel.z *= C.slideMaxSpeed / ns2; }
      clipVelocity(s.vel, s.vel, s.groundNormal, 1.0);
      if (ns2 < C.slideEndSpeed || !wantCrouch) {
        s.state = MoveState.Ground;
        s.events |= MEV.SLIDE_END;
      }
      break;
    }
    case MoveState.Air: {
      s.airTime += dt;
      s.vel.y -= C.gravity * world.gravityScale * dt;
      if (s.vel.y < -C.terminalVelocity) s.vel.y = -C.terminalVelocity;
      airAccelerate(s.vel, wishDir, (s.sprinting ? C.sprintSpeed : C.walkSpeed) * pace * wishLen, C.airAccel, dt);
      const hs = lenXZ(s.vel);
      if (hs > C.softCap) {
        const ns = Math.max(C.softCap, hs - (hs - C.softCap) * C.softCapDrag * dt) / hs;
        s.vel.x *= ns; s.vel.z *= ns;
      }
      const holdingJump = !!(input.buttons & BTN.JUMP);
      const reachHeight = holdingJump ? C.climbHeight : C.mantleMaxHeight;
      if (fIn > .2 && s.vel.y < 5 && s.vel.y > -10 && tryMantle(world, s, reachHeight, false)) return;
      if (s.airTime > 0.08 && tryStartWallRun(world, s, input)) break;
      break;
    }
    case MoveState.WallRun: {
      s.wallTime += dt;
      const n = s.wallNormal;
      // follow the wall (handles curved walls / corners)
      if (!probeWall(world, s, -n.x, -n.z, C.wallRunProbe + 0.15, wallN) || wallN.x * n.x + wallN.z * n.z < 0.7) {
        endWallRun(s, 0.5);
        s.wallGrace = .12;
        break;
      }
      n.x = wallN.x; n.z = wallN.z;
      // tangent direction = horizontal velocity minus normal component
      const vn = s.vel.x * n.x + s.vel.z * n.z;
      let tx = s.vel.x - n.x * vn, tz = s.vel.z - n.z * vn;
      let ts = Math.hypot(tx, tz);
      if (ts < 0.01) { endWallRun(s, 1); break; }
      tx /= ts; tz /= ts;
      const target = fIn > 0 ? C.wallRunSpeed * pace : 0;
      ts = approach(ts, Math.max(target, Math.min(ts, C.softCap)), C.wallRunAccel * dt);
      if (fIn <= 0) ts = Math.max(0, ts - 6 * dt);
      s.vel.x = tx * ts - n.x * 0.8; s.vel.z = tz * ts - n.z * 0.8;
      const gScale = s.wallTime < C.wallRunGraceTime ? 0.08 : 0.25 + 0.75 * ((s.wallTime - C.wallRunGraceTime) / (C.wallRunMaxTime - C.wallRunGraceTime));
      s.vel.y -= C.gravity * world.gravityScale * gScale * dt;
      if (s.vel.y < -6) s.vel.y = -6;
      const awayInput = wishDir.x * n.x + wishDir.z * n.z > 0.75;
      if (s.wallTime >= C.wallRunMaxTime || wantCrouch || ts < C.wallRunMinSpeed * 0.5 || awayInput) endWallRun(s, 1.2);
      break;
    }
  }

  finishTick(world, s, dt);
}

/** Damage dealt by landing at `speed` m/s downward, `rolled` when crouch was held. */
export function fallDamage(speed: number, rolled: boolean): number {
  const d = rolled ? (speed - C.rollSafeSpeed) * C.rollDamagePerSpeed : (speed - C.fallSafeSpeed) * C.fallDamagePerSpeed;
  return d > 0 ? Math.round(d) : 0;
}

function approach(cur: number, target: number, d: number) { return cur < target ? Math.min(cur + d, target) : Math.max(cur - d, target); }

function startSlide(s: PlayerMove, fromInput: boolean) {
  s.state = MoveState.Slide;
  s.crouched = true;
  s.slideTime = 0;
  if (s.slideBoostCd <= 0) {
    const hs = lenXZ(s.vel) || 1;
    s.vel.x += (s.vel.x / hs) * C.slideBoost; s.vel.z += (s.vel.z / hs) * C.slideBoost;
    s.slideBoostCd = C.slideBoostCooldown;
  }
  s.events |= MEV.SLIDE_START;
  void fromInput;
}

const edgeFrom = v3(), footA = v3(), footB = v3();

/** Is there walkable ground within a step below the hull at (x, y, z), with room to stand there? */
function hasFooting(world: World, s: PlayerMove, x: number, y: number, z: number): boolean {
  footA.x = x; footA.y = y; footA.z = z;
  footB.x = x; footB.y = y - C.stepSize - 0.02; footB.z = z;
  world.trace(tr2, footA, footB, HULL_MINS, hullMax(s), MASK_PLAYER);
  return !tr2.startSolid && tr2.fraction < 1 && tr2.normal.y >= C.walkableNormal;
}

/**
 * Crouch-walking stops at ledges, like sneaking: keep whichever part of this tick's move still has
 * ground under the hull, so the player slides along the edge, and drop the rest. Stand, jump or
 * slide to go over.
 */
function keepFooting(world: World, s: PlayerMove) {
  const nx = s.pos.x, nz = s.pos.z, y = s.pos.y;
  const xFirst = Math.abs(nx - edgeFrom.x) >= Math.abs(nz - edgeFrom.z);
  for (const alongX of [xFirst, !xFirst]) {
    const x = alongX ? nx : edgeFrom.x, z = alongX ? edgeFrom.z : nz;
    footA.x = x; footA.y = y; footA.z = z;
    if (world.testBox(footA, HULL_MINS, hullMax(s)) || !hasFooting(world, s, x, y, z)) continue;
    s.pos.x = x; s.pos.z = z;
    if (alongX) s.vel.z = 0; else s.vel.x = 0;
    return;
  }
  s.pos.x = edgeFrom.x; s.pos.y = edgeFrom.y; s.pos.z = edgeFrom.z;
  s.vel.x = s.vel.z = 0;
}

function finishTick(world: World, s: PlayerMove, dt: number) {
  const onGround = s.state === MoveState.Ground || s.state === MoveState.Slide;
  if (!onGround) s.landSpeed = Math.max(0, -s.vel.y);
  // slides and rolls still carry over edges; only a crouch-walk is held back
  const edgeGuard = s.state === MoveState.Ground && s.crouched && s.grounded;
  if (edgeGuard) { edgeFrom.x = s.pos.x; edgeFrom.y = s.pos.y; edgeFrom.z = s.pos.z; }
  stepSlideMove(world, s, dt, onGround);
  if (edgeGuard && !hasFooting(world, s, s.pos.x, s.pos.y, s.pos.z)) keepFooting(world, s);

  // A positive vertical velocity on a ramp is still grounded motion. Follow
  // the surface across the crest. Jumps and pads already changed state to Air.
  if (onGround) {
    tmpA.x = s.pos.x; tmpA.y = s.pos.y - C.stepSize; tmpA.z = s.pos.z;
    world.trace(tr, s.pos, tmpA, HULL_MINS, hullMax(s));
    if (tr.fraction < 1 && !tr.startSolid && tr.normal.y >= C.walkableNormal) {
      s.pos.y = tr.end.y;
      // Keep horizontal momentum and follow the new plane, including flat landings.
      const n = tr.normal;
      s.vel.y = -(s.vel.x * n.x + s.vel.z * n.z) / n.y;
    }
  }
  if (s.pos.y < -200) { s.vel.y = 0; }
}

/** Utility for tests & bots: eye position. */
export function eyePos(out: Vec3, s: PlayerMove): Vec3 {
  out.x = s.pos.x; out.y = s.pos.y + eyeHeight(s); out.z = s.pos.z; return out;
}
