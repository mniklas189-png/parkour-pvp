# VECTOR RUSH

A fast, movement-first FPS that runs in the browser. Wall-run, slide, mantle and double-jump through hand-built maps, outgun adaptive bots offline, chase time-trial records, or play private matches with friends over an authoritative server.

**Play:** https://mniklas189-png.github.io/parkour-pvp/

![VECTOR RUSH lobby](docs/menu.jpg)

## Features

- **Movement:** sprint, slide and slide-jump, wall run and wall jump, double jump, mantle and vault, crouch, Source-style air strafing and bunny hopping (jump buffering + coyote time), jump pads, and momentum that carries between all of them.
- **Hotbar** shows the equipped primary, sidearm and a permanent knife slot. Holding the knife boosts movement speed by 17%. Scroll in either direction to cycle through occupied slots, or tap a slot on a phone.
- **Knife models and skins** are in Shop → Catalog → Knives or Loadout → Knife. You start with Flux. Crescent, Forklight, Raven and Razor are bought with CR, while Shard and Zenith are exclusive to crates. Pick a model from its 3D thumbnail, then choose the finish separately. Each model has its own signature finish. Glacier is free. Viper, Sakura and Nebula are bought with CR, and Toxin, Inferno, Eclipse, Prism Shift, Void Wave and Gold Rush come from crates. Each has a matching trail. Press T with a knife selected to cycle through four inspections, letting each animation finish first.
- **Gunplay** includes 14 guns including Stratus and Relay. Helix and Quasar have inset animated dials. Loadout holds exactly one primary, one sidearm and one knife. Everyone starts with Kestrel, P9 and Flux, and every other gun has to be bought or won first. Change your display name in Profile before starting a match. The original 10 guns (2 ARs, SMG, shotgun, sniper, LMG, marksman rifle, 2 pistols, machine pistol) were modeled in Blender with baked ambient occlusion and edge wear, with first-person arms, working optics (see-through reflex/holo/prism sights, iron sights, magnified scope) and procedural fire/reload/equip/inspect animations. Learnable recoil patterns, ADS, hip-fire and movement-based spread, headshot multipliers, damage falloff, hitmarkers, kill confirms, damage numbers and spatial audio.
- **Characters** wear a faceted helmet, luminous visor, articulated scarf and layered racing armour. The equipped skin carries over to the first-person bracers. Procedural animation drives the runner's stride, slides, wall runs and emotes.
- **Combat maps** include *Meridian*, *Kiln Works*, *Halcyon*, *Crucible*, *Afterglow*, *Sunfall*, *Riptide* and *Event Horizon*. Practice movement and weapons at the *Proving Grounds*.
- **Dedicated 1v1 maps** range from *Pulse* (32 × 22 m) and *Hoist* (46 × 32 m) to *Solstice* (60 × 42 m) and *Overpass* (78 × 48 m). Choose one in Vs Bots or a private room, or play the Quick 1v1 rotation.
- **Modes:** Free for All, Team Deathmatch, **1v1 Duel** (round-based, offline vs a bot or online via Quick 1v1 / private rooms), Parkour Time Trials (personal records, splits and ghost runs), Practice Range, offline matches vs bots (3 difficulties), and online public and private rooms with codes and invite links.
- **Shop:** a storefront in the style of a mobile game shop. A horizontal shelf holds the **Daily Gift** (free CR once a day, growing with a streak), **Special Offers** (four items per day at 20 to 50% off, with a countdown), three **Crates** and the **Catalog**. Earn credits from kills, wins, duel rounds and time-trial runs. The Catalog sells 12 guns for permanent loadouts, weapon finishes, knives and knife finishes, character skins and 4 dances. Other players see your skin and finishes online. Purchases are stored on your device.
- **Crates:** Supply (450 CR), Prime (1,100 CR) and Apex (2,400 CR) open with a reveal and show their odds first. Prime always gives Rare or better. Apex holds only epic and legendary exclusives. Duplicates refund CR by rarity, and a duplicate is rerolled twice before you get it. 26 items (characters such as Regent, Oni and Valkyrie, finishes such as Gilded, Obsidian and Damascus, and the knives Shard and Zenith) are **crate exclusives** that can never be bought.
- **Loadout reset:** the update that added crates reset every player's loadout once. Equipped guns and knives go back to Kestrel, P9 and Flux, and credits spent on guns are refunded in full. Skins, finishes and dances you own are kept.
- **Social** includes filtered chat (Enter) and eight customizable emote slots. Other players see your moves and effects in real time. Shop → Emotes has live previews of every move. Buy Loser Dance, Jet Shuffle, Disco Nova or Double Dab with CR, then pick a slot to move it. You can put any of the eight starter emotes back for free.
- **Battle Royale** supports up to 25 runners. Choose *Sundial* (336 m across), *Caldera* (392 m), *Junction* (520 m), or either of the 588 m maps, *Sunscar Expanse* and *Timberfall*. Start with one life and your knife. Brown chests are common: a gun, a medkit and 50 shield. Rare **gold chests** show on the minimap as gold diamonds, light a beacon, and hold two guns that are Rare or better, two medkits and a full shield. Shields absorb combat damage up to 100 points. The storm ignores shields. Inventory lets you compare nearby guns with yours before choosing what to take. Found guns last for that match only. You can carry three kits and heal 60 HP every four seconds. Watch the minimap for the cyan safe circle and dashed next circle. The storm closes in five stages over four to seven minutes, depending on map size. The last runner wins.
- **Loot drops** appear as glowing packs and colored circles on the map. Open a pack to collect supplies and choose a gun. Swapping leaves your old gun and its remaining ammo in the pack. Anything you can't carry stays in the pack. Common weapons deal base damage. Uncommon, Rare, Epic and Legendary weapons add 4%, 8%, 12% and 16% respectively. These bonuses only apply in Battle Royale.
- **Play with friends** via Play → Battle Royale → Create room. Choose a map and bot fill target or turn bots off. Guests can mark themselves ready. Find public lobby joins an open room on your chosen map or creates one for you to host. Share the five-character code or invite link, wait for friends to join, then press Start match. Friends can enter the code under Play → Battle Royale or Private Match. Entry closes at countdown. Eliminated players spectate and the room returns to its lobby after the results. Play solo starts an offline match with 11 bots.
- **Quick 1v1** pairs two people. A three-beat countdown shows both players, the round number and match point. Warm up on the map while you wait for another player. Play 1v1 Duel offline for an immediate bot match.
- **Music** begins with the first click or keypress and fades down during matches. Adjust Music in Settings → Audio.
- **Progress** stays in the same browser and site on this device unless you sign in. When accounts are enabled, **Profile → Create account** copies your credits, items, stats, player name and loadout to the server so you can play on any device. Signing out brings back the device's guest progress. Click the CR balance for a breakdown of the rewards for finishing matches, winning rounds and setting time-trial records.
- **Netcode:** an authoritative 60 Hz server with client-side prediction and reconciliation, entity interpolation, lag-compensated hitscan, input validation and rate limiting.
- **Cross-platform:** keyboard and mouse (raw input, rebinding), gamepad, and touch (floating stick, drag-look, editable button layout, gyro, aim assist). Plays in landscape on phones and tablets.
- **Accessibility:** colorblind team colors, an adjustable interface scale, a high-contrast HUD, on-screen sound cues for gunfire and footsteps, reduced motion (follows the OS setting), full keyboard and controller menu navigation, screen-reader labels, and remappable keys with conflict warnings.
- **Performance** settings include dynamic resolution and quality presets. The renderer batches scenery, pools effects and switches to simplified silhouettes for distant players. The lobby uses a static illustration so it can leave the 3D world idle.

![Flux knife and hotbar in Crucible](docs/screenshot.jpg)

## Time Trials

Choose **Play → Time Trials**. Start with **Slipstream** for a straight sprint over rails and gaps, try the walls or stepping stones on **Switchback**, then time your double jumps in low gravity on **Apogee**. The seven classic routes keep standard movement and your existing records.

- **Cloudbreak · Medium** uses four launch rings and a descending staircase. Stay centered on the pads and let the launch carry you through each ring.
- **Foundry · Hard** mixes laser slaloms with a fork. Jump the low beams on the narrow left bridge or slide through the wider tunnel on the right. Use a single jump for the laser window.
- **Deadlock · Expert** starts with two wall runs. Jump again at each green kick marker to cross to the opposite platform. Save a double jump for the last gap.

Missing a hoop or touching a red beam costs your boost and sends you to the last gate with the clock running.

**Solo** starts the clock when you move. **1v1** pairs two runners and **Multiplayer** supports 2–8. Select **Find race** and a course to match with other runners on that course, or choose **Private room** and share the invite link or room code. Everyone selects **Ready up** for a shared three-second countdown. Wait for your whole group before readying up.

In an online race, **H** and **F** both recover to the last gate while the clock keeps running. The first finish starts a 30-second deadline for the remaining runners, capped by the course time limit. Equal finish times share a place. Select **Race again** for a rematch. Each finish earns 30 CR. Personal records, ghosts and record bonuses are solo only.

Aim for the orange gate, look for the next one in cyan and cross the green finish. On speed courses, hit a gate at 7 m/s or faster to gain 5% speed. Chain four for 20%. A slow crossing or a recovery clears the boost. Falling or pressing **H** puts you back at the last gate with the clock running. In solo, press **F** for a fresh run.

Hold **Tab** to compare splits against your personal best. In solo, finish for 30 CR and earn another 60 CR for a new record. Race your best ghost on the next attempt.

## Shop and chests

Scroll the shelf with the wheel, drag it or swipe. Release anywhere to browse, or use the tabs to jump straight to a category. Opening a crate saves the reward immediately. **Skip**, **Space**, **Enter** or **Esc** fast-forward the reveal. Reduced motion goes directly to the reward. You can equip a new item from that screen.

In Battle Royale, opened chests show the shield and medkits you gained. Pick up a weapon or close the bag immediately. The match stays live.

## Controls (default)

| Action | Keyboard/Mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD | Left stick | Left-side floating stick (push past ring = sprint) |
| Look | Mouse | Right stick | Drag right side / gyro |
| Jump / double jump / wall jump | Space | A | JUMP |
| Crouch / slide | C | B | SLIDE |
| Sprint | Shift (auto-sprint on by default) | L3 | — |
| Fire / Aim | LMB / RMB | RT / LT | FIRE / AIM |
| Inventory | I | D-pad left | BAG |
| Open chest or view loot / Heal | F / H | Right stick click / D-pad down | OPEN / HEAL |
| Reload / Swap | R / Q or mouse wheel | X / Y | RLD / SWAP |
| Primary / Sidearm / Knife | 1 / 2 / 3 | Cycle with Y | Tap a hotbar slot |
| Restart solo trial | F | R3 | RESET |
| Return to last gate | H | D-pad down | GATE |
| Hold to see trial splits | Tab | Back | SPLITS |
| Inspect weapon | T | D-pad right | VIEW |
| Emote wheel | Tap or hold B, then use the mouse or 1–8 | Hold D-pad up (right stick) | EMO button |
| Chat | Enter | — | CHAT button |
| Scoreboard / Pause | Tab / Esc | Back / Start | TAB / II |

To emote, stand still on the ground. Hold B, move toward a gesture and release. You can also tap B, scroll or use the arrow keys, then click or press Enter. Press B again to cancel. Moving ends the animation.

![Emote wheel](docs/emotes.jpg)

Wall-run happens automatically when you jump at a wall with speed while holding forward. Mantles trigger when you push into a ledge mid-air, and vaults when you jump at waist-high cover while sprinting.

## Mouse input notes

The game requests raw (unaccelerated) pointer-lock input. Chrome and Edge on Windows/macOS grant it. Firefox and Chrome on Linux don't, and the operating system's pointer speed then applies. **Firefox on Linux (Wayland)** also discards sub-pixel mouse motion. With a reduced system pointer speed, very slow movements may not turn the camera. Chrome handles this correctly, so play in Chrome on Linux for full mouse precision. Press F3 in a match to see the active mouse mode.

## Repository layout

```
packages/shared   Pure TypeScript simulation: movement, physics, weapons, maps, bots, game rules, protocol
apps/client       Vite + Three.js browser client (rendering, input, audio, UI)
apps/server       Node + ws authoritative game server
tools/            Map validator, visual QA screenshots (shots.mjs), GPU benchmark (bench.mjs)
art/blender/      Weapon sources: modeling library + build script, .blend files
tests/            Unit, simulation, protocol and Playwright browser tests
docs/             Development, deployment, architecture, content and Unity-port guides
```

## Quick start

```bash
npm install
npm run dev          # client on http://localhost:5173
VR_HOST=127.0.0.1 npm run dev:server   # local multiplayer and accounts on port 8787
npm test             # unit + simulation + server tests
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ADDING_CONTENT.md](docs/ADDING_CONTENT.md) and [docs/UNITY_PORT.md](docs/UNITY_PORT.md).

## License

The code uses the MIT license. Barlow Condensed and JetBrains Mono are self-hosted via Fontsource under the SIL Open Font License. The lobby shows the in-game Ash runner carrying a Kestrel above the skybridges on Afterglow.
