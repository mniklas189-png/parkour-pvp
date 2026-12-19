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
| `DATABASE_URL` | none | Postgres connection string for player accounts (see below) |
| `VR_DATA_DIR` | `./.data` locally | Folder for the JSON account store when there is no database |
| `VR_TRUST_PROXY` | off outside Render | Set to `1` only behind a trusted reverse proxy that appends the client IP to `X-Forwarded-For`. |

## 3. Optional player accounts

Guests play without an account and keep their progress in the browser. **Profile → Create account** copies the current guest's credits, items, stats, player name and loadout to the server. Signing in loads that account's save. Signing out restores the guest save on that device. Graphics, controls and ghost recordings stay on the device.

### Enable accounts on Render

1. Create a persistent PostgreSQL database near the game server, for example on [Neon](https://neon.tech). Use a database user that can create tables.
2. In the Render service's environment, set `DATABASE_URL` to the database connection string. Keep this secret on the server. The client only needs the public HTTPS address in `VITE_SERVER_URL`.
3. Redeploy the server. It creates `vr_accounts` and `vr_sessions` and logs `[accounts] using postgres store`.
4. Check that `https://<service>.onrender.com/account/status` returns `{"enabled":true}`. Create a test account from Profile, change the player name, wait for the save confirmation and sign in from a second browser to verify sync.

Without a database or an explicit persistent data directory, the server disables accounts on Render so a redeploy cannot erase players' saves. Guest play and multiplayer still work.

### Other deployments

`DATABASE_URL` takes precedence. Without it, a single local server uses `accounts.json` in `VR_DATA_DIR` or the server's working directory under `.data/`. Mount a persistent volume for Docker and keep this directory outside the public web root. Use HTTPS for public deployments.

The server hashes passwords with scrypt, stores only hashes of session tokens and rate limits authentication attempts. Sessions expire after 180 days of inactivity. Accounts have no email address or password reset. The game client calculates rewards and inventory. Account sync does not validate purchases or match results.

## Releasing updates
- Bump `PROTOCOL_VERSION` in `packages/shared/src/net/protocol.ts` whenever the wire format or simulation changes. Old clients are then told to refresh instead of desyncing.
- Push to `main`: CI tests everything, Pages redeploys the client, and Render redeploys the server.
