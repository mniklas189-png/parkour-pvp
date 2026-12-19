# Architecture

```
                         ┌──────────────── packages/shared (pure TS) ────────────────┐
                         │ math · physics(World, brush traces) · movement controller │
                         │ weapons · hitboxes · GameSim (modes, scoring, lag comp)   │
                         │ bots (nav graph + A* + brain) · maps · net protocol       │
                         └───────────────┬───────────────────────────┬───────────────┘
                                         │                           │
              apps/client (browser)      │                           │   apps/server (Node)
 ┌───────────────────────────────────────┴───────┐      ┌────────────┴──────────────────────┐
 │ Input (kbm/pad/touch) → InputCmd @60Hz        │ ws   │ Room: GameSim.step() @60Hz         │
 │ GameSession: predict(simulateCmd) ────────────┼────► │ pushInput (validated, rate-limited)│
 │   reconcile on snapshot, smooth corrections   │ ◄────┼ snapshot @30Hz (binary, per client)│
 │   interpolate remote players (renderTick)     │      │ lag-compensated hitscan            │
 │ Renderer: map meshes, viewmodel, fx, sky      │      └────────────────────────────────────┘
 │ LocalTransport: same GameSim in-process (offline modes)
 └───────────────────────────────────────────────┘
```

## Simulation
- **Fixed 60 Hz tick** everywhere (`MOVE.tickRate`). The camera look is applied per rendered frame for low input latency. Positions are interpolated between ticks for smooth high-refresh rendering (144 Hz+).
- **World:** maps are lists of convex *brushes* (boxes, yawed boxes, ramps). Collision is Quake-style box-vs-brush plane clipping with a uniform XZ grid broadphase. Traces return fraction, normal and brush. Bullets use zero-size traces with a different mask (players can't shoot through walls but can shoot through railings).
- **Movement** (`movement/controller.ts`) is a state machine: Ground, Air, Slide, WallRun, Mantle. Collide-and-slide with step-up and ground snapping. Source air-acceleration gives strafing and bunny hops. It is a pure function of `(world, state, input, dt)`, so client prediction and server authority produce identical results. The tests assert determinism.
- **Weapons** (`weapons/system.ts`) are deterministic too: spread uses a seeded RNG keyed by `(playerSeed, shotCounter)`, so predicted tracers match the server's shots.

## Networking
- Client → server: `InputCmd {seq, fwd, right, buttons, yaw, pitch, viewTick}` each tick, binary (28 bytes).
- Server → client: snapshots at 30 Hz with every player's compact state, the receiving player's full movement and weapon state (for reconciliation), and the tick's events (shots, hits, kills, spawns, trial splits).
- **Prediction/reconciliation:** the client keeps unacknowledged commands. On each snapshot it resets to the server state and replays them. Any difference is smoothed out visually over ~100 ms. The server state is sent at full precision, so corrections are normally zero.
- **Interpolation:** remote players render ~100 ms in the past (4–12 ticks, adaptive to ping). Commands carry this `viewTick`.
- **Lag compensation:** the server keeps a 32-tick history of every player and rewinds victims to the shooter's `viewTick` (capped at 200 ms) before hitscan.
- **Validation:** finite/clamped inputs, button masks, command credits (a client can't simulate faster than real time), a message rate token bucket, payload size limits, name sanitizing, room capacity, and a protocol version check. Movement and firing are simulated server-side, so speed hacks and fire-rate hacks have no effect.

## Rendering
- Static map geometry is merged per material per 64 m chunk (few draw calls, still frustum-culled). Textures are procedural canvases (tinted, world-space UVs). Baked vertex AO is added per brush.
- The viewmodel is a separate scene and camera rendered after a depth clear, so it never clips into walls.
- Effects use pooled `InstancedMesh`es and point buffers (tracers, impacts, decals, flashes). There are no allocations while firing.
- `scenery.ts` batches the decorative skyline and signs separately from collision geometry. Time trials use the shared checkpoint volumes to place their markers.
- `runner.ts` attaches armour to the cached Blender rig before cloning it for a match or shop preview. Distant players and trial ghosts use a simplified runner silhouette.
- Dynamic resolution compares frame time against min(target FPS, measured display refresh), so vsync is never mistaken for GPU load.
- Quality presets (Low/Medium/High/Ultra) control shadow-map size, pixel ratio, AA, anisotropy and material model (Lambert on Low). Touch devices default to Low.

## Bots
- **Nav graph:** walkable brush tops are sampled every ~2.2 m, then linked with Walk, Jump, DoubleJump, Drop and Gap links that are validated with hull traces.
- **Brain:** perception (FOV + line of sight, "who shot me"), A* pathing with periodic replanning, stuck recovery, human-like aim (reaction time, turn-rate limit, tracking noise that grows with target speed and recoil), strafing, range-based weapon handling, and slide-ins with SMGs and shotguns.

## UI
The UI is plain DOM + CSS over the canvas. Menus are rebuilt on navigation. The HUD is built once and updated through cached nodes. Settings persist in `localStorage`, and so do profile, stats, trial records and ghosts. An optional account (`game/account.ts`) copies the wallet, profile, player name and loadout to the server's `/account/*` endpoints a few seconds after they change, and pulls them again on start and when the tab returns. Each save carries a revision number, so a device with stale progress loads the newer save instead of overwriting it.
