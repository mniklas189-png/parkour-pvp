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

## A weapon finish or character skin

Add an entry to `FINISHES` or `SKINS` in `packages/shared/src/cosmetics.ts` (id, name, price, rarity, pattern, colours). Patterns (`solid`, `camo`, `digital`, `tiger`, `carbon`, `hex`, `fade`, `damascus`) are procedural GLSL in `apps/client/src/render/finish.ts`, so a new finish needs no textures. The server validates ids against these lists, so deploy the server too.

## The player character

`art/blender/runner.py` builds the runner from rigid parts parented to named joints (`hips`, `spine`, `neck`, `shL/R`, `elL/R`, `hipL/R`, `kneeL/R`), merges each segment into one mesh, decimates it to roughly 7k triangles and bakes the detail atlas:
`~/.local/opt/blender/blender -b --factory-startup --python art/blender/runner.py -- --render`.
The client adds the helmet, scarf and racing armour to the cached rig in `apps/client/src/render/runner.ts`. Preserve the joint names when exporting the model. Skins recolour the `Armor`, `ArmorDark`, `Suit` and `SuitDark` materials. `Accent` and `Visor` take the team colour.

## Detail bake (all Blender models)

`bake_detail()` in `vrlib.py` unwraps every mesh into one shared atlas and bakes ambient occlusion (R) and a bevel-based edge mask (G) with Cycles (on the GPU when available). The atlas is exported as the glTF occlusion texture; the game reads G for edge wear and chipped paint. Bake one model at a time: parallel GPU bakes can run out of video memory.

## Map props (cars)

`art/blender/cars.py` builds the parked cars (sedan, hatchback, SUV). `car()` in `kit.ts` places a model brush (`model`, `tint`) plus invisible collision boxes from `CAR_DIMS`, which must match the Blender dimensions. The client renders model brushes from `public/models/props/`, with the paint tinted by the map material.

## A new map
1. Create `packages/shared/src/maps/<name>.ts` exporting a `MapDef`. Build it with the kit in `maps/kit.ts` (`box`, `ramp`, `wall` with openings, `stairs`, `tower`, `catwalk`, `container`, `pad`, `lamp`, `car`, `tree`, …). Positions are the footprint centre with `y` = bottom of the brush.
2. Register it in `maps/index.ts`.
3. Provide `spawns` (with `team: 0 | 1` for TDM), an optional `trial` (ordered checkpoint volumes and medal times), `theme` (sky, fog, lighting and palette overrides), and `menuCam` (camera path for benchmarks and screenshots). For maps in the match picker, save a landscape preview to `apps/client/public/maps/<id>.webp`.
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
