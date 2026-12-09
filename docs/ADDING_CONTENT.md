# Adding content

## A new weapon
1. **Gameplay data:** add an entry to `WEAPONS` in `packages/shared/src/weapons/defs.ts` (and its id to `WeaponId`). Fields cover damage, falloff, fire mode, magazine, reload, ADS, spread, recoil pattern and mobility.
2. **Model (Blender):** add a builder to `art/blender/weapons.py` using the helpers in `art/blender/vrlib.py`. These include side-profile extrusion, booleans, slot/flute arrays, `curved_mag`, `reflex`, `std_grip` and `arm()` with posed skin-modifier hands. Name animated parts `mag`, `trigger`, `bolt`, `slide`, `pump`, `drum` or `hammer`. Place the `sight` and `reticle` empties on the sight line. For optics they're the same point; for iron sights, use the rear and front sight. Then build it:
   `~/.local/opt/blender/blender -b --factory-startup --python art/blender/weapons.py -- <id> --render`
   This writes `<id>.blend`, the first-person GLB, a decimated `<id>_tp.glb` for other players, a loadout thumbnail, and inspection renders in `art/renders/`. Look at those renders before shipping.
   Then add an entry to `TUNE` in `apps/client/src/render/viewmodels.ts`: hip offset, eye relief, reticle type, kick and the reload/cycle style.
3. **Sound:** add a `GUN` voice in `apps/client/src/audio/audio.ts` (body, decay, tail, crack, thump).
4. Run `npm test`. The weapons suite sanity-checks the data and prints the TTK table, so check balance there.
5. Bump `PROTOCOL_VERSION` (the weapon index is part of the wire format).

## A new map
1. Create `packages/shared/src/maps/<name>.ts` exporting a `MapDef`. Build it with the kit in `maps/kit.ts` (`box`, `ramp`, `wall` with openings, `stairs`, `tower`, `catwalk`, `container`, `pad`, `lamp`, `car`, `tree`, …). Positions are the footprint centre with `y` = bottom of the brush.
2. Register it in `maps/index.ts`.
3. Provide `spawns` (with `team: 0 | 1` for TDM), an optional `trial` (ordered checkpoint volumes and medal times), `theme` (sky, fog, lighting and palette overrides), and `menuCam` (camera path for the menu backdrop).
4. Run `npm run validate:maps`. It flags floating brushes (mark intentional ones `BF.HANGING`), spawns inside geometry or without ground, too few team spawns, and areas bots can't reach.
5. Brush flags: `DECOR` (render only), `NO_WALLRUN`, `JUMPPAD` (+`pad`, `padDir`), `BULLET_PASS`, `PLAYER_CLIP` + `INVISIBLE` (boundaries).

## A new movement mechanic
1. Add tunables to `movement/config.ts`.
2. Add a state to `MoveState` if needed and implement it in `movement/controller.ts`. Keep it allocation-free and deterministic.
3. Emit an `MEV` event bit for audio, camera and animation hooks (`GameSession.onLocalMoveEvents`, `PlayerViews.animate`).
4. Add a test in `packages/shared/test/movement.test.ts`.
5. Bump `PROTOCOL_VERSION` if `PlayerMove` gained fields (they're serialized automatically, in key order).

## A new game mode
1. Add the id to `ModeId` (`game/types.ts`) and handle its rules in `GameSim` (`step`, `kill`, `pickSpawn`, `endMatch`).
2. Add a `MODE_INFO` entry and a menu tile in `apps/client/src/ui/app.ts`, plus any HUD panel in `ui/hud.ts`.
3. For online play, allow it in `sanitizeCfg` (`apps/server/src/room.ts`).
