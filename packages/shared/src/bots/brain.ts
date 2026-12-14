import { v3, wrapAngle, clamp, lenXZ, rng } from '../math/vec3';
import { newTrace, MASK_SHOT } from '../physics/world';
import { BTN, MoveState } from '../movement/types';
import { MOVE } from '../movement/config';
import { WEAPONS } from '../weapons/defs';
import type { GameSim } from '../game/sim';
import type { InputCmd, PlayerEntity, BotSkill } from '../game/types';
import { nearestNode, findPath, linkKind, Link } from './nav';
import { nearbyLoot } from '../game/loot';
import { stormAt } from '../game/royale';
import { siteAt, BREACH_DEFUSE_RANGE } from '../game/breach';
import { EMOTES } from '../social';

interface SkillProfile { reaction: number; turnRate: number; noise: number; fov: number; headChance: number; strafe: number; sight: number }

const SKILLS: SkillProfile[] = [
  { reaction: 0.5, turnRate: 3.2, noise: 0.07, fov: 1.4, headChance: 0.05, strafe: 0.3, sight: 45 },
  { reaction: 0.3, turnRate: 6.0, noise: 0.035, fov: 1.7, headChance: 0.18, strafe: 0.65, sight: 70 },
  { reaction: 0.18, turnRate: 10.0, noise: 0.018, fov: 2.0, headChance: 0.35, strafe: 0.9, sight: 95 },
];

const tr = newTrace();
const a3 = v3(), b3 = v3(), ZERO = v3();

/**
 * Bot AI: navigates the nav graph (walk/jump/drop/gap links), hunts enemies,
 * aims with human-like reaction time, turn-rate limits and tracking error, and strafes in fights.
 */
export class BotBrain {
  private skill: SkillProfile;
  private seq = 0;
  private path: number[] = [];
  private pathIdx = 0;
  private replanT = 0;
  /** Chests this bot could not find a route to. */
  private skipChest = new Set<number>();
  private target = -1;
  private seenT = 0;
  private lastSeenPos = v3();
  private reactT = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private noiseYaw = 0;
  private noisePitch = 0;
  private noiseT = 0;
  private strafeDir = 1;
  private strafeT = 0;
  private stuckT = 0;
  private lastProgressPos = v3();
  private jumpHold = 0;
  private jumpPhase = 0;
  private aimHead = false;
  private fireHold = 0;
  private perceiveT = 0;
  private rand: () => number;
  private slideT = 0;
  /** Victory emotes: a separate stream so taunts never change the bot's other (tested) decisions. */
  private tauntRand: () => number;
  private tauntBy = 0;
  private tauntUntil = 0;
  /** Breach: last objective state, so a plant triggers an immediate replan. */
  private objKey = '';

  constructor(readonly id: number, skill: BotSkill) {
    this.skill = SKILLS[skill] ?? SKILLS[1];
    this.rand = rng(id * 7919 + 13);
    this.tauntRand = rng(id * 31 + 7);
  }

  /** Sometimes celebrate a kill with an emote once nobody is in sight. */
  onKill(sim: GameSim) { if (this.tauntRand() < 0.4) this.tauntBy = sim.time + 3; }

  reset() {
    this.path = []; this.pathIdx = 0; this.replanT = 0; this.skipChest.clear(); this.target = -1; this.reactT = 0; this.stuckT = 0; this.jumpPhase = 0;
    this.aimYaw = NaN;
    this.tauntBy = this.tauntUntil = 0;
  }

  private visible(sim: GameSim, p: PlayerEntity, q: PlayerEntity): boolean {
    a3.x = p.mv.pos.x; a3.y = p.mv.pos.y + (p.mv.crouched ? 0.95 : 1.62); a3.z = p.mv.pos.z;
    b3.x = q.mv.pos.x; b3.y = q.mv.pos.y + (q.mv.crouched ? 0.75 : 1.3); b3.z = q.mv.pos.z;
    sim.world.trace(tr, a3, b3, ZERO, ZERO, MASK_SHOT);
    return tr.fraction >= 0.999;
  }

  think(sim: GameSim, p: PlayerEntity): InputCmd {
    const cmd: InputCmd = { fwd: 0, right: 0, buttons: 0, yaw: p.mv.yaw, pitch: p.mv.pitch, seq: ++this.seq, viewTick: sim.tick };
    if (!p.alive || sim.phase === 'ended') return cmd;
    const dt = 1 / MOVE.tickRate;
    const S = this.skill;
    const mv = p.mv;
    if (Number.isNaN(this.aimYaw)) { this.aimYaw = mv.yaw; this.aimPitch = 0; }

    // ---- perception (every 5 ticks) ----
    this.perceiveT -= dt;
    let tgt = this.target >= 0 ? sim.players.get(this.target) : undefined;
    if (this.perceiveT <= 0) {
      this.perceiveT = 5 / MOVE.tickRate;
      let best: PlayerEntity | undefined, bestD = Infinity;
      for (const q of sim.players.values()) {
        if (q === p || !q.alive || q.isDummy) continue;
        if (sim.teamMode && q.team === p.team) continue;
        const dx = q.mv.pos.x - mv.pos.x, dy = q.mv.pos.y - mv.pos.y, dz = q.mv.pos.z - mv.pos.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > S.sight) continue;
        const ang = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - this.aimYaw));
        const attacked = p.lastAttacker === q.id && sim.time - p.lastHurtT < 1.5;
        if (ang > S.fov && !attacked && d > 6) continue;
        if (!this.visible(sim, p, q)) continue;
        const score = d * (attacked ? 0.5 : 1) * (q.id === this.target ? 0.7 : 1);
        if (score < bestD) { bestD = score; best = q; }
      }
      if (best) {
        if (best.id !== this.target) { this.reactT = S.reaction * (0.8 + this.rand() * 0.5); this.aimHead = this.rand() < S.headChance; }
        this.target = best.id; this.seenT = sim.time;
        this.lastSeenPos.x = best.mv.pos.x; this.lastSeenPos.y = best.mv.pos.y; this.lastSeenPos.z = best.mv.pos.z;
        tgt = best;
      } else if (tgt && sim.time - this.seenT > 0.4) {
        tgt = undefined;
        if (sim.time - this.seenT > 4) this.target = -1;
      }
    }
    if (tgt && !tgt.alive) { tgt = undefined; this.target = -1; }
    let engaged = !!tgt && sim.time - this.seenT < 0.5;

    const escape = sim.cfg.mode === 'royale' && Math.hypot(mv.pos.x, mv.pos.z) > Math.max(2, stormAt(sim.timeLeft, sim.map.royale).radius - 14);
    let lootGoal = -1, goldGoal = -1;
    if (sim.map.royale && sim.cfg.mode === 'royale') {
      if (p.hp <= 90 && p.kits && p.healReady <= sim.time) cmd.buttons |= BTN.HEAL;
      const {chests} = sim.map.royale;
      const unarmed = p.ws.slots[0] === 'knife' && p.ws.slots[1] === 'knife';
      if (unarmed || (!engaged && !escape)) {
        const near = nearbyLoot(sim.world, mv.pos, chests, sim.opened, sim.drops, p.ws, p, true);
        if (near.drop || near.chest >= 0) cmd.buttons |= BTN.USE;
        else if (unarmed && !escape) {
          let best = Infinity;
          for (let i=0;i<chests.length;i++) if (!sim.opened[i] && !this.skipChest.has(i)) {
            const c=chests[i], d=Math.hypot(c.x-mv.pos.x, c.z-mv.pos.z, 2*(c.y-mv.pos.y));
            if (d < best) { best=d; lootGoal=i; }
          }
        }
        // Armed bots still make a run for a gold chest when one is within a minute's sprint.
        if (lootGoal < 0 && !escape && !engaged) {
          let best = 110;
          for (let i=0;i<chests.length;i++) if (chests[i].gold && !sim.opened[i] && !this.skipChest.has(i)) {
            const c=chests[i], d=Math.hypot(c.x-mv.pos.x, c.z-mv.pos.z, 2*(c.y-mv.pos.y));
            if (d < best) { best=d; goldGoal=i; }
          }
        }
      }
    }
    if (escape || lootGoal >= 0) { engaged = false; this.tauntBy = this.tauntUntil = 0; }
    // ---- victory emote: stand still for it; any enemy in sight ends it (moving cancels the emote)
    if (engaged) this.tauntBy = this.tauntUntil = 0;
    else if (this.tauntUntil > sim.time) return cmd;
    else if (this.tauntBy > sim.time && mv.state === MoveState.Ground) {
      this.tauntBy = 0;
      const e = Math.floor(this.tauntRand() * EMOTES.length);
      if (sim.emote(p.id, e, cmd.seq)) { this.tauntUntil = sim.time + EMOTES[e].dur; return cmd; }
    }

    // ---- breach objective: arm the Core in a site / neutralise it / guard ----
    let objGoal: { x: number; y: number; z: number } | null = null, urgent = false, atGoal = false;
    const br = sim.isBreach && sim.phase === 'live' ? sim.map.breach : undefined;
    if (br && br.sites.length) {
      const attacker = p.team === sim.atk, core = sim.core;
      const round = sim.teamScores[0] + sim.teamScores[1];
      // attackers commit to one site per round; defenders split across both
      const pick = attacker ? (Math.imul(round + 1, 2654435761) >>> 9) % br.sites.length : this.id % br.sites.length;
      const site = br.sites[pick];
      if (core.planted) { objGoal = core; urgent = !attacker; }
      else { objGoal = { x: site.p[0], y: site.p[1], z: site.p[2] }; urgent = attacker; }
      const key = String(core.planted);
      if (key !== this.objKey) { this.objKey = key; this.replanT = 0; }
      const d = Math.hypot(objGoal.x - mv.pos.x, objGoal.z - mv.pos.z);
      if (attacker && !core.planted) atGoal = siteAt(sim.map, mv.pos.x, mv.pos.y, mv.pos.z) >= 0 && d < 3.5;
      else if (!attacker && core.planted) atGoal = Math.hypot(d, objGoal.y - mv.pos.y) < BREACH_DEFUSE_RANGE * 0.7;
      else atGoal = d < 4;
      // arm / neutralise: stand still and hold USE unless an enemy is in sight
      if (atGoal && !engaged && ((attacker && !core.planted) || (!attacker && core.planted))) {
        this.path = []; this.pathIdx = 0;
        cmd.buttons |= BTN.USE;
        cmd.yaw = this.aimYaw; cmd.pitch = this.aimPitch;
        return cmd;
      }
    }

    // ---- navigation ----
    const nav = sim.navGraph;
    this.replanT -= dt;
    if (atGoal && !engaged) { this.path = []; this.pathIdx = 0; }
    else if (this.replanT <= 0 || this.pathIdx >= this.path.length) {
      this.replanT = 2.5 + this.rand() * 1.5;
      const from = nearestNode(nav, mv.pos);
      let goal = -1;
      if (escape) goal = nearestNode(nav, v3(0,0,0));
      else if (lootGoal >= 0) goal = nearestNode(nav, sim.map.royale!.chests[lootGoal]);
      else if (goldGoal >= 0) goal = nearestNode(nav, sim.map.royale!.chests[goldGoal]);
      else if (objGoal && urgent) goal = nearestNode(nav, v3(objGoal.x, objGoal.y, objGoal.z));
      else if (this.target >= 0 && !engaged) goal = nearestNode(nav, this.lastSeenPos);
      else if (objGoal) goal = nearestNode(nav, v3(objGoal.x, objGoal.y, objGoal.z));
      if (goal < 0) {
        // hunt the nearest enemy loosely, or roam
        let hunt: PlayerEntity | undefined, hd = Infinity;
        for (const q of sim.players.values()) {
          if (q === p || !q.alive || q.isDummy || (sim.teamMode && q.team === p.team)) continue;
          const d = Math.hypot(q.mv.pos.x - mv.pos.x, q.mv.pos.z - mv.pos.z);
          if (d < hd) { hd = d; hunt = q; }
        }
        if (hunt && this.rand() < 0.55) goal = nearestNode(nav, hunt.mv.pos);
        else if (nav.count) {
          goal = Math.floor(this.rand() * nav.count);
          // In Battle Royale, roam inside the next safe circle instead of across the whole arena.
          if (sim.cfg.mode === 'royale') {
            const r = stormAt(sim.timeLeft, sim.map.royale).target + 10;
            for (let k = 0; k < 12 && Math.hypot(nav.x[goal], nav.z[goal]) > r; k++) goal = Math.floor(this.rand() * nav.count);
          }
        }
      }
      // Battle Royale arenas are several times larger, so let A* search the whole graph.
      const path = from >= 0 && goal >= 0 ? findPath(nav, from, goal, Math.max(6000, nav.count), nav.count > 12000 ? 1.8 : 1) : null;
      // A chest with no route is skipped from now on instead of leaving the bot stuck.
      if (!path) { const bad = lootGoal >= 0 ? lootGoal : goldGoal; if (bad >= 0) this.skipChest.add(bad); }
      this.path = path ?? []; this.pathIdx = path && path.length > 1 ? 1 : 0;
    }

    let moveX = 0, moveZ = 0, wantSprint = false;
    let jump = false, crouch = false;
    if (this.pathIdx < this.path.length) {
      const n = this.path[this.pathIdx];
      const dx = nav.x[n] - mv.pos.x, dz = nav.z[n] - mv.pos.z, dy = nav.y[n] - mv.pos.y;
      const hd = Math.hypot(dx, dz);
      const prev = this.pathIdx > 0 ? this.path[this.pathIdx - 1] : -1;
      const kind = prev >= 0 ? linkKind(nav, prev, n) : Link.Walk;
      if (hd < 0.9 && Math.abs(dy) < 1.6) {
        this.pathIdx++;
      } else {
        moveX = dx / (hd || 1); moveZ = dz / (hd || 1);
        wantSprint = !engaged || hd > 4;
        if ((kind === Link.Jump || kind === Link.DoubleJump) && dy > 0.4 && hd < 2.6 && mv.grounded) { jump = true; this.jumpPhase = kind === Link.DoubleJump ? 1 : 0; }
        if (kind === Link.Gap && mv.grounded && hd < 4.8) jump = true;
        if (this.jumpPhase === 1 && !mv.grounded && mv.vel.y < 1.5) { jump = true; this.jumpPhase = 0; }
      }
    }

    // stuck detection
    this.stuckT += dt;
    if (this.stuckT > 1.2) {
      const moved = Math.hypot(mv.pos.x - this.lastProgressPos.x, mv.pos.z - this.lastProgressPos.z);
      if (moved < 0.8 && (moveX || moveZ)) { jump = true; if (moved < 0.3) this.replanT = 0; }
      this.lastProgressPos.x = mv.pos.x; this.lastProgressPos.y = mv.pos.y; this.lastProgressPos.z = mv.pos.z;
      this.stuckT = 0;
    }

    // ---- aiming ----
    let desiredYaw = moveX || moveZ ? Math.atan2(-moveX, -moveZ) : this.aimYaw;
    let desiredPitch = 0;
    let fire = false, ads = false;
    const wdef = WEAPONS[p.ws.slots[p.ws.active]];
    if (tgt && engaged) {
      const tp = tgt.mv.pos;
      // lead slightly by velocity
      const lead = 0.05;
      const ty = tp.y + (this.aimHead ? (tgt.mv.crouched ? 0.95 : 1.62) : (tgt.mv.crouched ? 0.7 : 1.2));
      const ex = mv.pos.x, ey = mv.pos.y + (mv.crouched ? 0.95 : 1.62), ez = mv.pos.z;
      const dx = tp.x + tgt.mv.vel.x * lead - ex, dy = ty - ey, dz = tp.z + tgt.mv.vel.z * lead - ez;
      const hd = Math.hypot(dx, dz);
      const d = Math.hypot(hd, dy);
      this.noiseT -= dt;
      if (this.noiseT <= 0) {
        this.noiseT = 0.25 + this.rand() * 0.3;
        const tgtSpeed = lenXZ(tgt.mv.vel) / MOVE.sprintSpeed;
        const n = S.noise * (1 + tgtSpeed * 0.8 + p.ws.shotIndex * 0.06);
        this.noiseYaw = (this.rand() - 0.5) * 2 * n; this.noisePitch = (this.rand() - 0.5) * n;
      }
      desiredYaw = Math.atan2(-dx, -dz) + this.noiseYaw;
      desiredPitch = Math.atan2(dy, hd) + this.noisePitch;
      this.reactT -= dt;
      const err = Math.abs(wrapAngle(desiredYaw - this.aimYaw)) + Math.abs(desiredPitch - this.aimPitch);
      const tol = Math.max(0.02, Math.atan2(0.35, d)) * 1.6;
      const inRange = d < wdef.range * 0.8 && (wdef.cls !== 'SHOTGUN' || d < 18);
      if (this.reactT <= 0 && err < tol && inRange) {
        if (wdef.mode === 'auto') fire = true;
        else { this.fireHold = (this.fireHold + 1) % 4; fire = this.fireHold < 2; }
      }
      ads = d > 14 && wdef.cls !== 'SHOTGUN' && (wdef.cls !== 'SMG' || d > 22);
      // combat movement: strafe, keep preferred distance
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = 0.35 + this.rand() * 0.7; this.strafeDir = this.rand() < 0.5 ? -1 : 1; if (this.rand() < 0.12 * S.strafe) jump = true; }
      const pref = wdef.cls === 'SHOTGUN' ? 4 : wdef.cls === 'SMG' ? 9 : wdef.cls === 'SNIPER' ? 35 : 18;
      const toX = dx / (hd || 1), toZ = dz / (hd || 1);
      const approach = hd > pref * 1.3 ? 1 : hd < pref * 0.6 ? -0.6 : 0;
      if (this.pathIdx >= this.path.length || hd < 30) {
        moveX = toX * approach + -toZ * this.strafeDir * S.strafe;
        moveZ = toZ * approach + toX * this.strafeDir * S.strafe;
      }
      // shotgun/SMG bots slide in
      this.slideT -= dt;
      if ((wdef.cls === 'SHOTGUN' || wdef.cls === 'SMG') && hd < 14 && hd > 5 && mv.state === MoveState.Ground && lenXZ(mv.vel) > 6 && this.slideT <= 0) {
        crouch = true; this.slideT = 2.5;
      }
      wantSprint = !fire && !ads && approach > 0;
    } else {
      this.reactT = Math.max(this.reactT, S.reaction * 0.5);
      // look where we're going, with a little vertical relaxation
      desiredPitch = 0;
      if (p.ws.mags[p.ws.active] < wdef.mag * 0.5 && p.ws.reload <= 0 && this.rand() < 0.02) cmd.buttons |= BTN.RELOAD;
    }
    if (mv.state === MoveState.Slide && this.slideT > 1.7) crouch = true;

    // turn-rate limited aim
    const maxTurn = S.turnRate * dt * (engaged ? 1 : 0.7);
    const dyaw = wrapAngle(desiredYaw - this.aimYaw);
    this.aimYaw = wrapAngle(this.aimYaw + clamp(dyaw, -maxTurn, maxTurn));
    this.aimPitch += clamp(desiredPitch - this.aimPitch, -maxTurn, maxTurn);
    this.aimPitch = clamp(this.aimPitch, -1.4, 1.4);

    // convert world move dir to view-relative input
    const fx = -Math.sin(this.aimYaw), fz = -Math.cos(this.aimYaw);
    const rx = Math.cos(this.aimYaw), rz = -Math.sin(this.aimYaw);
    const ml = Math.hypot(moveX, moveZ);
    if (ml > 0.01) {
      moveX /= Math.max(1, ml); moveZ /= Math.max(1, ml);
      cmd.fwd = clamp(moveX * fx + moveZ * fz, -1, 1);
      cmd.right = clamp(moveX * rx + moveZ * rz, -1, 1);
    }
    cmd.yaw = this.aimYaw;
    cmd.pitch = this.aimPitch;
    if (wantSprint && cmd.fwd > 0.5) cmd.buttons |= BTN.SPRINT;
    if (jump) this.jumpHold = 2;
    if (this.jumpHold > 0) {
      this.jumpHold--;
      // release between presses so edges register
      if (!(mv.prevButtons & BTN.JUMP)) cmd.buttons |= BTN.JUMP;
    }
    // falling fast: hold crouch to roll the landing
    if (crouch || (mv.state === MoveState.Air && mv.vel.y < -MOVE.fallSafeSpeed)) cmd.buttons |= BTN.CROUCH;
    if (fire) cmd.buttons |= BTN.FIRE;
    if (ads) cmd.buttons |= BTN.ADS;
    // swap to sidearm when primary is empty mid-fight
    if (engaged && p.ws.mags[p.ws.active] === 0 && p.ws.active === 0 && this.rand() < 0.5) cmd.buttons |= BTN.SLOT2;
    if (!engaged && p.ws.active === 1 && this.rand() < 0.01) cmd.buttons |= BTN.SLOT1;
    return cmd;
  }
}
