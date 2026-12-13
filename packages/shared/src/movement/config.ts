/**
 * All movement tunables in one place. Units: meters, seconds, m/s.
 * Changing a value here changes client prediction AND server simulation identically.
 */
export const MOVE = {
  tickRate: 60,
  gravity: 20,

  // Hull
  radius: 0.4,
  standHeight: 1.8,
  crouchHeight: 1.1,
  standEye: 1.62,
  crouchEye: 0.95,
  stepSize: 0.45,

  // Ground
  walkSpeed: 5.4,
  sprintSpeed: 7.8,
  knifeSpeed: 1.17,
  crouchSpeed: 2.9,
  backpedalMul: 0.85,
  groundAccel: 11,
  friction: 6,
  stopSpeed: 2.2,
  walkableNormal: 0.7,

  // Jumping
  jumpSpeed: 6.6,
  airJumps: 1,
  doubleJumpSpeed: 6.4,
  /** Fraction of wish direction speed injected horizontally on double jump (lets you redirect mid-air). */
  doubleJumpRedirect: 0.55,
  coyoteTime: 0.13,
  jumpBuffer: 0.15,

  // Air
  airAccel: 14,
  airWishCap: 0.85,
  /** Above this horizontal speed, air drag bleeds off excess (soft cap, not hard). */
  softCap: 15,
  softCapDrag: 0.9,
  terminalVelocity: 40,

  // Slide
  slideMinStart: 5.6,
  slideBoost: 2.6,
  slideBoostCooldown: 1.6,
  slideFriction: 0.35,
  slideDecel: 3.8,
  slideSteer: 1.65,
  slideEndSpeed: 3.6,
  slideMaxSpeed: 22,

  // Wall run
  wallRunMinSpeed: 4.6,
  wallRunSpeed: 9.4,
  wallRunAccel: 9,
  wallRunMaxTime: 1.6,
  wallRunGraceTime: 0.44,
  wallRunProbe: 0.52,
  wallRunMinHeight: 0.7,
  wallJumpOut: 5.4,
  wallJumpUp: 6.4,
  wallJumpWishBoost: 2.2,

  // Mantle / vault
  mantleMaxHeight: 1.45,
  mantleMinHeight: 0.3,
  climbHeight: 1.95, // hold jump to reach overhead
  mantleReach: 0.9,
  mantleBaseTime: 0.14,
  mantleHeightTime: 0.13,
  vaultMaxHeight: 1.25,
  vaultReach: 1.85,
  vaultMinSpeed: 4.8,

  // Fall damage (by vertical impact speed; MAX_HEALTH is 150)
  /** Impact speed that starts to hurt (~5.6 m drop). */
  fallSafeSpeed: 15,
  /** Damage per m/s above the safe speed: a terminal-velocity landing is lethal. */
  fallDamagePerSpeed: 6,
  /** Landing while holding crouch rolls: safe up to this speed (~14 m drop)... */
  rollSafeSpeed: 24,
  /** ...and only this much damage per m/s beyond it. */
  rollDamagePerSpeed: 3,
} as const;

export type MoveConfig = typeof MOVE;
