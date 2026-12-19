import { describe, it, expect } from 'vitest';
import { simulateCmd, newWeaponState, World, BF, newPlayerMove, BTN, MoveState, MEV, MOVE, movePlayer } from '../src';
import { floor, box, spawn, inp, run, hspeed, DT } from './helpers';

const J = BTN.JUMP, S = BTN.SPRINT, C = BTN.CROUCH;

describe('collision basics', () => {
  it('settles onto the floor', () => {
    const w = new World([floor()]);
    const s = spawn(w, 0, 1, 0);
    run(w, s, 60, () => inp());
    expect(s.grounded).toBe(true);
    expect(s.pos.y).toBeGreaterThanOrEqual(-0.01);
    expect(s.pos.y).toBeLessThan(0.05);
  });

  it('reaches walk and sprint speed', () => {
    const w = new World([floor(400)]);
    const s = spawn(w);
    run(w, s, 90, () => inp(1));
    expect(hspeed(s)).toBeCloseTo(MOVE.walkSpeed, 1);
    run(w, s, 90, () => inp(1, 0, S));
    expect(hspeed(s)).toBeCloseTo(MOVE.sprintSpeed, 1);
  });

  it('does not tunnel through a thin wall at high speed', () => {
    const w = new World([floor(), box(0, 0, -5, 10, 4, 0.2)]);
    const s = spawn(w);
    s.vel.z = -40; s.vel.y = 0;
    run(w, s, 30, () => inp());
    expect(s.pos.z).toBeGreaterThan(-5 + 0.1);
  });

  it('walks up stairs via step-up', () => {
    const steps = Array.from({ length: 8 }, (_, i) => box(0, 0, -2 - i * 0.5, 4, 0.3 * (i + 1), 0.5));
    const w = new World([floor(), ...steps]);
    const s = spawn(w);
    let maxY = 0;
    run(w, s, 120, () => inp(1), () => (maxY = Math.max(maxY, s.pos.y)));
    expect(maxY).toBeGreaterThan(2.3);
  });

  it('ceiling blocks uncrouch', () => {
    const w = new World([floor(), box(0, 1.4, -3, 4, 1, 4)]);
    const s = spawn(w, 0, 0, 3);
    // crouch-walk under the low ceiling
    run(w, s, 150, () => inp(1, 0, C));
    expect(s.pos.z).toBeLessThan(-2);
    expect(s.crouched).toBe(true);
    run(w, s, 5, () => inp(0, 0, 0));
    expect(s.crouched).toBe(true);
  });
});

describe('crouch edge guard', () => {
  // a 4 x 4 m block, 2 m tall, standing on the floor: its top edges are at x, z = ±2
  const ledge = () => new World([floor(), box(0, 0, 0, 4, 2, 4)]);

  it('crouch-walking stops at the ledge instead of falling off', () => {
    const w = ledge();
    const s = spawn(w, 0, 2, 0);
    run(w, s, 180, () => inp(1, 0, C));
    expect(s.grounded).toBe(true);
    expect(s.pos.y).toBeCloseTo(2, 2);
    // the hull may hang over the edge, never past it
    expect(s.pos.z).toBeGreaterThan(-2 - MOVE.radius);
    expect(s.pos.z).toBeLessThan(-1.5);
  });

  it('slides along the edge when moving diagonally into it', () => {
    const w = ledge();
    const s = spawn(w, -1.2, 2, 0);
    run(w, s, 40, () => inp(1, 0, C));
    const x0 = s.pos.x;
    run(w, s, 30, () => inp(1, 1, C));
    expect(s.pos.y).toBeCloseTo(2, 2);
    expect(s.pos.x).toBeGreaterThan(x0 + 0.5);
  });

  it('walking, sliding or releasing crouch still goes over the edge', () => {
    const w = ledge();
    const walk = spawn(w, 0, 2, 0);
    run(w, walk, 120, () => inp(1));
    expect(walk.pos.y).toBeLessThan(0.1);

    const slide = spawn(w, 0, 2, 1.8);
    slide.vel.z = -9;
    run(w, slide, 60, (i) => inp(1, 0, i === 0 ? 0 : C));
    expect(slide.pos.y).toBeLessThan(0.1);

    const stand = spawn(w, 0, 2, 0);
    run(w, stand, 180, () => inp(1, 0, C));
    run(w, stand, 120, () => inp(1));
    expect(stand.pos.y).toBeLessThan(0.1);
  });

  it('still crouch-walks down stairs', () => {
    const steps = Array.from({ length: 6 }, (_, i) => box(0, 0, -2 - i * 0.5, 4, 0.3 * (6 - i), 0.5));
    const w = new World([floor(), box(0, 0, 0, 4, 1.8, 3.5), ...steps]);
    const s = spawn(w, 0, 1.8, 0);
    run(w, s, 300, () => inp(1, 0, C));
    expect(s.pos.y).toBeLessThan(0.1);
    expect(s.pos.z).toBeLessThan(-5);
  });
});

describe('jumping', () => {
  it('single jump ~1m, double jump roughly doubles height', () => {
    const w = new World([floor()]);
    const s = spawn(w);
    let maxY = 0;
    run(w, s, 60, (i) => inp(0, 0, i === 0 ? J : 0), () => (maxY = Math.max(maxY, s.pos.y)));
    expect(maxY).toBeGreaterThan(0.95);
    expect(maxY).toBeLessThan(1.3);
    const s2 = spawn(w);
    maxY = 0;
    run(w, s2, 90, (i) => inp(0, 0, i === 0 || i === 25 ? J : 0), () => (maxY = Math.max(maxY, s2.pos.y)));
    expect(maxY).toBeGreaterThan(1.8);
  });

  it('coyote time allows jumping just after walking off a ledge', () => {
    const w = new World([box(0, -1, 0, 4, 1, 4), box(0, -20, 0, 100, 1, 100)]);
    const s = spawn(w);
    let jumped = false;
    let leftGroundAt = -1;
    run(w, s, 120, (i) => {
      if (leftGroundAt >= 0 && i === leftGroundAt + 3) return inp(1, 0, J);
      return inp(1);
    }, (i) => {
      if (!s.grounded && leftGroundAt < 0) leftGroundAt = i;
      if (s.events & MEV.JUMP) jumped = true;
    });
    expect(jumped).toBe(true);
  });

  it('bunny hopping preserves speed (no landing friction)', () => {
    const w = new World([floor(1000)]);
    const s = spawn(w);
    run(w, s, 90, () => inp(1, 0, S));
    const v0 = hspeed(s);
    // press jump whenever about to land (buffered)
    let hops = 0;
    run(w, s, 400, (i) => {
      const press = s.grounded || (s.vel.y < 0 && s.pos.y < 0.5);
      return inp(0, 0, press && i % 2 === 0 ? J : 0);
    }, () => { if (s.events & MEV.JUMP) hops++; });
    expect(hops).toBeGreaterThan(5);
    expect(hspeed(s)).toBeGreaterThan(v0 * 0.9);
  });

  it('air strafing gains speed beyond sprint', () => {
    const w = new World([floor(4000)]);
    const s = spawn(w);
    run(w, s, 90, () => inp(1, 0, S));
    let yaw = 0;
    let dir = 1;
    run(w, s, 600, (i) => {
      if (i % 40 === 0) dir = -dir;
      yaw -= dir * 0.06; // turning right with strafe right (yaw decreases = turn right)
      const press = s.grounded || (s.vel.y < 0 && s.pos.y < 0.5);
      return inp(0, dir, press && i % 2 === 0 ? J : 0, yaw);
    });
    expect(hspeed(s)).toBeGreaterThan(MOVE.sprintSpeed + 1);
  });
});

describe('slide', () => {
  it('slide boosts speed then decays on flat ground', () => {
    const w = new World([floor(1000)]);
    const s = spawn(w);
    run(w, s, 90, () => inp(1, 0, S));
    run(w, s, 2, () => inp(1, 0, S | C));
    expect(s.state).toBe(MoveState.Slide);
    expect(hspeed(s)).toBeGreaterThan(MOVE.sprintSpeed + 1.5);
    run(w, s, 180, () => inp(1, 0, S | C));
    expect(s.state).not.toBe(MoveState.Slide);
  });

  it('slide accelerates downhill', () => {
    // ramp rising toward +z; player starts high and slides toward -z
    const w = new World([floor(400), { shape: 'ramp', p: [0, 0, 0], s: [10, 8, 60], mat: 'c' }]);
    const s = spawn(w, 0, 8, 26);
    run(w, s, 30, () => inp(1, 0, S));
    run(w, s, 2, () => inp(1, 0, S | C));
    expect(s.state).toBe(MoveState.Slide);
    const v0 = hspeed(s);
    run(w, s, 60, () => inp(1, 0, S | C));
    expect(s.state).toBe(MoveState.Slide);
    expect(hspeed(s)).toBeGreaterThan(v0);
  });

  it('slide jump keeps momentum', () => {
    const w = new World([floor(1000)]);
    const s = spawn(w);
    run(w, s, 90, () => inp(1, 0, S));
    run(w, s, 3, () => inp(1, 0, S | C));
    const v = hspeed(s);
    run(w, s, 1, () => inp(1, 0, S | C | J));
    expect(s.state).toBe(MoveState.Air);
    expect(hspeed(s)).toBeGreaterThan(v - 0.5);
  });
});

describe('wall run', () => {
  const wallWorld = () => new World([floor(400), box(-1.5, 0, -40, 1, 10, 100)]);

  it('starts a wall run, lasts at most the max time, then drops', () => {
    const w = wallWorld();
    const s = spawn(w, -0.3, 0, 0);
    run(w, s, 60, () => inp(1, 0, S));
    let started = false, ticks = 0, ended = false, minY = Infinity, startY = 0;
    run(w, s, 200, (i) => inp(1, -0.2, S | (i === 0 ? J : 0)), () => {
      if (s.events & MEV.WALLRUN_START) { started = true; startY = s.pos.y; }
      if (s.state === MoveState.WallRun) { ticks++; minY = Math.min(minY, s.pos.y); }
      if (started && s.state !== MoveState.WallRun) ended = true;
    });
    expect(started).toBe(true);
    expect(ticks * DT).toBeGreaterThan(0.8);
    expect(ticks * DT).toBeLessThanOrEqual(MOVE.wallRunMaxTime + DT);
    expect(ended).toBe(true);
    expect(minY).toBeGreaterThan(startY - 1.5);
  });

  it('wall jump pushes away from the wall', () => {
    const w = wallWorld();
    const s = spawn(w, -0.3, 0, 0);
    run(w, s, 60, () => inp(1, 0, S));
    let wallTicks = 0;
    run(w, s, 120, (i) => {
      if (s.state === MoveState.WallRun) wallTicks++;
      return inp(1, -0.2, S | (i === 0 || wallTicks === 20 ? J : 0));
    });
    expect(s.pos.x).toBeGreaterThan(1.0);
  });

  it('cannot re-run the same wall without landing', () => {
    const w = wallWorld();
    const s = spawn(w, -0.3, 0, 0);
    run(w, s, 60, () => inp(1, 0, S));
    let starts = 0;
    run(w, s, 200, (i) => inp(1, -0.3, S | (i === 0 ? J : 0)), () => { if (s.events & MEV.WALLRUN_START) starts++; if (s.grounded) starts += 0; });
    expect(starts).toBe(1);
  });
});

describe('mantle & vault', () => {
  it('mantles onto a 1.5m ledge with a jump', () => {
    const w = new World([floor(), box(0, 0, -4, 6, 1.5, 4)]);
    const s = spawn(w, 0, 0, 0);
    let mantled = false;
    let maxY = 0;
    run(w, s, 60, (i) => inp(1, 0, i === 20 ? J : 0), () => { if (s.events & MEV.MANTLE) mantled = true; maxY = Math.max(maxY, s.pos.y); });
    expect(mantled).toBe(true);
    expect(maxY).toBeCloseTo(1.5, 1);
  });

  it('does not mantle a 2.5m wall with a single jump', () => {
    const w = new World([floor(), box(0, 0, -4, 6, 2.5, 4)]);
    const s = spawn(w, 0, 0, 0);
    let mantled = false;
    run(w, s, 120, (i) => inp(1, 0, i === 20 ? J : 0), () => { if (s.events & MEV.MANTLE) mantled = true; });
    expect(mantled).toBe(false);
    expect(s.pos.y).toBeLessThan(0.1);
  });

  it('pulls up the last stretch when jump is held against a high ledge', () => {
    const w = new World([floor(), box(0, 0, -4, 6, 2.8, 4)]);
    const s = spawn(w);
    run(w, s, 56, i => inp(1, 0, i >= 20 ? J : 0));
    expect(s.pos.y).toBeCloseTo(2.8, 1);
    expect(s.grounded).toBe(true);
  });

  it('clears a thin rail with an early jump and preserves forward speed', () => {
    const w = new World([floor(), box(0, 0, -5, 6, 1, .8)]);
    const s = spawn(w);
    s.pos.z = -2.6;
    s.vel.z = -7;
    run(w, s, 1, () => inp(1, 0, S | J));
    expect(s.events & MEV.VAULT).toBeTruthy();
    expect(s.mantleTo.z).toBeLessThan(-5.8);
    run(w, s, 30, () => inp(1, 0, S));
    expect(-s.vel.z).toBeGreaterThan(7);
  });

  it('can reach a 2.5m ledge with a double jump + mantle', () => {
    const w = new World([floor(), box(0, 0, -4, 6, 2.5, 4)]);
    const s = spawn(w, 0, 0, 0);
    let maxY = 0;
    run(w, s, 90, (i) => inp(1, 0, i === 20 || i === 40 ? J : 0), () => (maxY = Math.max(maxY, s.pos.y)));
    expect(maxY).toBeCloseTo(2.5, 1);
  });

  it('vaults a waist-high obstacle while sprinting, keeping speed', () => {
    const w = new World([floor(400), box(0, 0, -12, 6, 1.0, 1)]);
    const s = spawn(w, 0, 0, 0);
    let vaulted = false;
    let v = 0;
    run(w, s, 200, () => {
      const near = s.pos.z < -10.3 && s.pos.z > -11.2;
      return inp(1, 0, S | (near ? J : 0));
    }, () => { if (s.events & MEV.VAULT) { vaulted = true; } if (vaulted && s.state === MoveState.Ground && !v) v = hspeed(s); });
    expect(vaulted).toBe(true);
    expect(s.pos.z).toBeLessThan(-14);
    expect(v).toBeGreaterThan(MOVE.sprintSpeed - 0.5);
  });
});

describe('determinism', () => {
  it('same inputs produce identical state', () => {
    const w = new World([floor(400), box(-1.5, 0, -40, 1, 10, 100), box(4, 0, -20, 4, 1.2, 4)]);
    const a = spawn(w, -0.3), b = spawn(w, -0.3);
    const seq = (i: number) => inp(Math.sin(i * 0.1), Math.cos(i * 0.07), (i % 37 === 0 ? J : 0) | S | (i % 90 > 80 ? C : 0), i * 0.01);
    for (let i = 0; i < 600; i++) { movePlayer(w, a, seq(i), DT); movePlayer(w, b, seq(i), DT); }
    expect(a.pos).toEqual(b.pos);
    expect(a.vel).toEqual(b.vel);
  });
});

describe('parkour transitions', () => {
  it('cannot gain altitude by cycling crouch in midair', () => {
    const world = new World([floor()]);
    const a = spawn(world), b = spawn(world);
    for (let tick = 0; tick < 21; tick++) {
      movePlayer(world, a, inp(0, 0, tick === 0 ? J : tick % 2 ? C : 0), DT);
      movePlayer(world, b, inp(0, 0, tick === 0 ? J : 0), DT);
    }
    expect(a.pos.y).toBeCloseTo(b.pos.y, 4);
  });

  it('a buffered jump on a pad preserves the launch and the air jump', () => {
    const world = new World([box(0, -1, 0, 8, 1, 8, { flags: BF.JUMPPAD, pad: 16 })]);
    const s = newPlayerMove();
    s.pos.y = 0.02;
    movePlayer(world, s, inp(0, 0, J), DT);
    expect(s.events & MEV.PAD).toBeTruthy();
    expect(s.airJumps).toBe(MOVE.airJumps);
    expect(s.vel.y).toBeGreaterThan(15);
  });
});

describe('parkour momentum', () => {
  it('reaches the fastest sprint with the knife equipped', () => {
    const world=new World([floor(400)]);
    for (const slot of [0,1,2] as const) {
      const mv=spawn(world), ws=newWeaponState('kestrel','p9');
      ws.active=slot;
      for(let seq=1;seq<=90;seq++) simulateCmd(world,mv,ws,{...inp(1,0,S),seq,viewTick:seq},1,false,false,[]);
      expect(hspeed(mv)).toBeCloseTo(MOVE.sprintSpeed*(slot===2?1.17:1),1);
    }
  });

  it('lets you jump for a short time after running off the end of a wall', () => {
    const w = new World([floor(400), box(-1.5, 0, -4, 1, 10, 28)]);
    const s = spawn(w,-.3,0,0);
    run(w,s,60,()=>inp(1,0,S));
    for(let i=0;i<120 && !s.wallGrace;i++) movePlayer(w,s,inp(1,-.2,S|(i===0?J:0)),DT);
    expect(s.wallGrace).toBeGreaterThan(0);
    run(w,s,3,()=>inp(1,0,S));
    movePlayer(w,s,inp(1,0,J|S),DT);
    expect(s.events & MEV.WALLJUMP).toBeTruthy();
    expect(s.wallGrace).toBe(0);
    expect(s.vel.x).toBeGreaterThan(0);
  });
});

describe('fall damage', () => {
  /** Drop from `h` metres onto a floor, returning the landing's damage and events. */
  function drop(h: number, buttons = 0, pad = false) {
    const w = new World([floor(400), ...(pad ? [box(0, -1, 0, 4, 1.25, 4, { flags: BF.JUMPPAD, pad: 26 })] : [])]);
    const s = newPlayerMove();
    s.pos.y = h; s.state = MoveState.Air;
    let dmg = 0, ev = 0;
    run(w, s, 600, () => inp(0, 0, buttons), () => { dmg += s.fallDmg; ev |= s.events; });
    return { dmg, ev, s };
  }

  it('jumps and short drops are free', () => {
    expect(drop(1).dmg).toBe(0);
    expect(drop(5).dmg).toBe(0);
  });

  it('a long drop hurts, scaling with height', () => {
    const a = drop(10).dmg, b = drop(20).dmg;
    expect(a).toBeGreaterThan(15);
    expect(b).toBeGreaterThan(a);
  });

  it('holding crouch rolls into a slide and soaks the impact', () => {
    expect(drop(12, C).dmg).toBe(0);
    const plain = drop(25).dmg, rolled = drop(25, C);
    expect(rolled.dmg).toBeGreaterThan(0);
    expect(rolled.dmg).toBeLessThan(plain / 2);
    expect(rolled.ev & MEV.ROLL).toBeTruthy();
    expect(rolled.ev & MEV.SLIDE_START).toBeTruthy();
  });

  it('landing back from a jump pad launch is free', () => {
    const { dmg, ev } = drop(0.3, 0, true);
    expect(ev & MEV.PAD).toBeTruthy();
    expect(dmg).toBe(0);
  });
});
