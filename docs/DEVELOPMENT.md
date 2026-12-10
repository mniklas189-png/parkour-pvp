# Development

## Requirements
- Node.js 20+ (22 recommended) and npm 9+
- A browser with WebGL2 (any current Chrome, Edge, Firefox or Safari)

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server for the client (http://localhost:5173, also on LAN for phone testing) |
| `npm run dev:server` | Game server with hot reload (`ws://localhost:8787/play`) |
| `npm test` | Vitest: movement, weapons, protocol, headless bot matches, and server end-to-end tests |
| `npm run validate:maps` | Map validator (floating geometry, spawns, bot navigation) |
| `npm run typecheck` | TypeScript over the whole monorepo |
| `npm run build` / `npm run build:server` | Production client (`apps/client/dist`) / bundled server (`apps/server/dist/server.js`) |
| `npm run smoke` | Playwright browser smoke tests (desktop + mobile emulation) |

To reuse a locally installed Chrome for the smoke tests instead of downloading Playwright's browser, run:

```bash
PW_CHANNEL=chrome npm run smoke
```

## Testing online play locally
1. `npm run dev:server`
2. `npm run dev`, open two browser windows → Play → Private Match → Create room in one, join with the code in the other.

In dev the client connects to `http(s)://<page host>:8787`. Override it with `?server=https://your-server.example` in the URL.

## Debugging
- **F3** in game: movement debug overlay (state, speed, height, pending inputs, draw calls, triangles, resolution scale).
- `window.__vr` exposes the app in the console (for example `__vr.session.mv` for the predicted player state, or `__vr.session.t.sim` for the offline authoritative sim).

## Testing on a phone
Run `npm run dev`, then open `http://<your-computer-ip>:5173` on the phone (same Wi-Fi network). iOS needs HTTPS for gyro. Use a tunnel (for example `npx localtunnel --port 5173`) or the deployed Pages build.

## Conventions
- Gameplay logic lives in `packages/shared` and must stay free of DOM and three.js imports, so it can run on the server and be ported.
- Tunables live in data: `movement/config.ts`, `weapons/defs.ts`, `maps/*.ts`.
- The client is plain TypeScript + DOM for UI (no framework). The per-frame HUD writes only to cached nodes.

## Visual QA & performance
- `node tools/shots.mjs <weapons|ads|anim|maps|menus|mobile|tablet|finishes|players|spots|walk> <outDir>` takes screenshots with the dev server running. It drives scripted scenarios in Chrome with the real GPU (`spots <out> <map> "x,y,z,yawDeg,pitchDeg;..."` frames any map position).
- `node tools/animstage.mjs <outDir> <run|walk|crouch|slide|air|wallrun|strafe|back|idle> [frames]` renders one avatar driven by synthetic movement on an isolated stage, for checking the procedural animation frame by frame.
- `node tools/bench.mjs <url> <low|medium|high|ultra> [seconds]` flies each map's camera path during an 8-bot match at 1920×1080. It reports CPU and GPU frame time (GPU via timer queries).

Reference (RTX 4070, 1080p, per frame, GPU time):

| Preset | Meridian | Kiln Works | Halcyon |
|---|---|---|---|
| Low | 0.31 ms | 0.17 ms | 0.17 ms |
| High | 1.99 ms | 1.61 ms | 1.59 ms |
| Ultra (GTAO) | 3.65 ms | 3.61 ms | 2.60 ms |

## Rebuilding weapon models
Blender 5.x is used headless (`art/blender/weapons.py`, see docs/ADDING_CONTENT.md). The `.blend` files in `art/blender/weapons/` are the editable sources, and the GLBs in `apps/client/public/models/weapons/` are generated from them.
