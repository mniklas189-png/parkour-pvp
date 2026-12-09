# Deployment

The game has two deployable parts:

| Part | Host | How |
|---|---|---|
| Browser client (static) | GitHub Pages | `.github/workflows/pages.yml` on every push to `main` |
| Multiplayer server (Node + WebSockets) | Render (free web service) | `render.yaml` Blueprint, auto-deploys on push |

Offline modes (bots, time trials, range) work on Pages alone. Online modes need the server.

## 1. GitHub Pages (client)
1. Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions** (already configured for this repo).
2. Push to `main`. The workflow runs the tests, builds with `BASE_PATH=/<repo>/`, and publishes `apps/client/dist`.
3. The game is live at `https://<user>.github.io/<repo>/`.

## 2. Render (game server)
1. Sign in at https://render.com with GitHub.
2. **New + → Blueprint**, select this repository. Render reads `render.yaml` and creates `vector-rush-server`.
3. Wait for the deploy, then open `https://<service>.onrender.com/health`. It should return `ok`.
4. Back on GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable**
   - Name: `VITE_SERVER_URL`
   - Value: `https://<service>.onrender.com`
5. Re-run the **Deploy client to GitHub Pages** workflow (or push a commit). The client now points at your server.

Free Render services sleep after ~15 minutes idle. The first connection can take ~30–50 s while the server wakes; the client waits and shows the connection status.

### Other hosts
`apps/server/Dockerfile` builds a self-contained image (`node server.js`, port `8787` or `$PORT`). It works on Fly.io, Railway, or any VPS. Point `VITE_SERVER_URL` at it. It must be reachable over `https`/`wss` when the client is served from Pages.

### Server environment variables
| Var | Default | Meaning |
|---|---|---|
| `PORT` | 8787 | Listen port (set automatically by Render) |
| `MAX_ROOMS` | 40 | Max concurrent rooms |
| `MAX_CLIENTS` | 300 | Max concurrent connections |

## Releasing updates
- Bump `PROTOCOL_VERSION` in `packages/shared/src/net/protocol.ts` whenever the wire format or simulation changes. Old clients are then told to refresh instead of desyncing.
- Push to `main`: CI tests everything, Pages redeploys the client, and Render redeploys the server.
