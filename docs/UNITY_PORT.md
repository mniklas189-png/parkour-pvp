# Porting to Unity

The game was structured so the simulation can move to Unity/C# without redesign. Everything gameplay-critical lives in `packages/shared` as plain data and pure functions with no engine dependencies.

| TypeScript (shared) | Unity / C# equivalent |
|---|---|
| `math/vec3.ts` (plain `{x,y,z}`, out-params) | `UnityEngine.Vector3` (struct) |
| `physics/brush.ts`, `physics/world.ts` (convex brushes, box traces) | Either keep the custom tracer (deterministic, server-friendly) or swap in `Physics.BoxCast` against static `BoxCollider`/`MeshCollider`s generated from brushes |
| `movement/config.ts` | `ScriptableObject` `MovementConfig` |
| `movement/controller.ts` `movePlayer()` | `PlayerMotor.Simulate(ref PlayerMoveState, in MoveInput, float dt)`, called from `FixedUpdate` at 60 Hz (`Time.fixedDeltaTime = 1/60`) |
| `PlayerMove` / `MoveInput` | `struct PlayerMoveState` / `struct MoveInput` (blittable, network-friendly) |
| `weapons/defs.ts` | `ScriptableObject` `WeaponDefinition` assets (one per weapon) |
| `weapons/system.ts` `tickWeapon()` | `WeaponSystem.Tick(ref WeaponState, …)` |
| `game/hitbox.ts` | Hitbox colliders on the avatar rig, or the same analytic sphere/box tests |
| `game/sim.ts` `GameSim` | `MatchSimulation` plain C# class (server and host authority), wrapped by a `NetworkBehaviour` in Netcode for GameObjects / Fish-Net / Mirror |
| `bots/nav.ts`, `bots/brain.ts` | Unity NavMesh + `NavMeshLink`s for jumps, or port the graph builder directly. The brain maps onto a `BotController` that produces `MoveInput`s |
| `maps/*.ts` (brush lists) | Export brushes to JSON (`JSON.stringify(map.brushes)`), then an editor script instantiates prefab boxes/ramps with materials by id |
| `net/protocol.ts` | Custom `INetworkSerializable` structs; the field layout is already defined here |
| Client `render/*`, `audio/*`, `ui/*` | Native Unity rendering, audio and UI Toolkit (these are thin presentation layers) |

## Recommended port order
1. Port `vec3`, `brush` and `world`, then `controller.ts`. Run the movement test scenarios as Unity EditMode tests (`movement.test.ts` lists the expected results).
2. Port the weapons data to ScriptableObjects and the weapon system, then the hitboxes.
3. Port `GameSim` as the authoritative match loop. Keep the 60 Hz fixed step and the input command model, so prediction and reconciliation carry over unchanged.
4. Replace the presentation layers with Unity-native ones.

Because inputs, state and the step function are already separated, client prediction with server reconciliation works the same way in Unity.
