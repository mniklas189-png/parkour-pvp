# Vector Rush environments

## Visual direction

Use strong silhouettes, stepped colour, crisp inlays and a soft atmospheric horizon. The slanted V, double stripes and condensed lettering come from the game’s own icon and type. Navy structure and cream edges carry across worlds. The warm and cool lane colours belong to the arena. Cyan chevrons indicate launch direction, and a diamond marks supply loot. Keep route edges easy to read at sprint speed.

| Place | Landmarks and materials |
| --- | --- |
| Arenas, courts and range | Curved stadium roofs, enamel barriers, marked lanes and numbered sectors |
| Meridian, Overpass and Afterglow | Storefronts, railway platforms, a moving train and layered windows |
| Industrial yards and Hoist | Painted trusses, gantries, bay numbers and ribbed steel |
| Sunfall and Solstice | Warm masonry, turquoise doors, tiled domes and flowering vines |
| Riptide | Timber decks, striped sails, painted foam and a lighthouse |
| Orbit and Apogee | A banded planet, violet rim light and suspended habitats |
| Slipstream and Switchback | Skyline silhouettes, aerial gates, takeoff markings and directional signs |
| Caldera | Orange snow stations, clock faces, overhead gondolas and alpine trees |
| Sunscar Expanse and Sundial | Glazed desert towers, sandstone steps, canyon walls and saguaro silhouettes |
| Timberfall and Junction | A hilltop keep and a rail terminal, with distinct forest palettes |

## Editing a map

1. Keep collision brushes, launch vectors and spawn coordinates in `packages/shared/src/maps/`. The server and client both build the world from these definitions. The game session makes a separate theme for rendering so maps that share a theme can have different lighting.
2. Start in `apps/client/src/render/scenery.ts`. Add map-specific work to a builder in `render/environment/`. Use the shared `SceneKit` batches for solid forms, details, luminous pieces and the distant horizon. `Batch.box` takes centre coordinates. A shared map box uses its bottom Y. Local +Z faces the viewer, and render rotations use radians.
3. Put repeatable surface patterns in `paint.ts`, palette and light choices in `direction.ts`, and reusable signs in `graphics.ts`. Use the level’s deterministic stream for variation. A single packed graphics texture carries all the signs on that level.
4. Keep visual fittings tight to their collision surfaces. Use `customVisual` in `structures.ts` only when replacing a visual proxy. Keep sightlines open around jump pads, ledges, ramps, gates and spawn approaches. Check world-space and player-height views.
5. Register moving elements with `SceneKit.motion` using absolute time. Pass zero for reduced motion. Do not construct geometry or canvases during animation. Release any resources held in shader uniforms when the material is disposed.

### Battle Royale

The first chest for each spawn stays four metres along its facing direction. Additional caches belong at sheltered landings, landmarks and loading bays. Ground support, approach space and line of sight matter more than symmetry. The latch and painted corners share the angle chosen in `supplies.ts`. Field chest scale is independent of the store preview and the shared interaction distance.

Use 1.05–1.35 m wooden cover at authored sites. Use low rock cover in the stretches between settlements. Leave at least 6 m between caches. `tests/unit/supplies.test.ts` checks the starter paths, grounded approaches, lid room, markers and network slots. Run it after editing a district template because each template can occur on multiple maps.

### Rendering and checks

The material library shares one mipmapped tile array across each match. Map brushes and decoration are grouped by lighting pass and partitioned into sectors on the larger maps. The ground texture stores paths, contact shading and the distant sun projection. Nearby shadows use a texel-aligned light camera. Low uses smaller textures and the ground projection. Start a fresh match when comparing presets so the geometry and texture budgets are rebuilt.

Run `npm run ci` for the type checks, tests, map validator and builds. Run `PW_CHANNEL=chrome npm run smoke` for the browser checks. Inspect a launch, landing and wall run in each affected area, including reduced motion. Compare performance from the same camera positions at the same output resolution.

With local Chrome installed, run `node tools/render-maps.mjs` to refresh the map selector and lobby images using the game renderer. Pass an output directory to review them outside the public tree. The tool builds 20 selector images and six lobby images. The practice range has no selector card. The separate results screen illustration stays intact.

The new Battle Royale layout uses protocol 20. Release matching client and server builds together so players and the server agree on cover and loot positions.
