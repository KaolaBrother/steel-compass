# Steel Compass · 钢铁罗盘

**[English](README.md) | [简体中文](README.zh-CN.md)**

A 3D tank game shipped as one browser build on the vrpai WebGPU/WASM engine. One
story runs through 25 hand-made arenas in five chapters, with a boss at the end of each
chapter; every stage is a polygon world of destructible masonry, steel, sandbag and rock
with its own objective, roster and signature moment. The engine-independent simulation
lives in `slice/`; the WebGPU renderer, input and screens live in `web/`. Walls, props
and effects are procedural code; the tanks, bosses and objective units are authored as
Forma sources in `web/models/src/` and baked into one local `web/models/units.glb`, and
the missile, bomb and bomber into `web/models/ordnance.glb`, with their procedural
builds kept as the fallback.

The [design record](docs/design.md) is the one-page reference for changing the game.
The [capture book](docs/capture-book-v2/README.md) holds real-input frames of the
ten stages of the first release, three bosses and the screens; the earlier grid build's book stays under
[docs/redesign-captures/](docs/redesign-captures/README.md) for reference.

## Play it locally

You need Node.js 20.19 or newer, npm, `openssl` and a browser with WebGPU, such as a current
Chrome.

```sh
git clone https://github.com/KaolaBrother/steel-compass.git
cd steel-compass/web
npm install
npm run serve
```

Leave that running and open <https://localhost:8443>. The certificate is made on your own
machine, so the browser warns once: choose to continue. `Ctrl+C` stops the server, and
`PORT=9000 npm run serve` uses another port. Opening `index.html` as a file does not work; the
page needs the server. [More options](#run-the-browser-build) are below.

To put it on a website, follow the [deployment guide](docs/deployment.md).

## Release

The Mac mini Kaola Archiver has listed the static site `3dbattlecity` as
**钢铁罗盘 · Steel Compass** since v10 (v1–v9 used **3D 坦克大战**). The entry point is `web/index.html`.

After a merge to `main`, the 3dbattlecity Delegator asks the VRP-Playground Delegator
to publish that exact merge commit. VRP-Playground builds a self-contained site,
runs `va-admin site import`, reads back each file to verify its SHA-256 and checks
the affected features in WKWebView. It keeps the previous version for
`va-admin site rollback` and records each release in
`Video Archive Server/docs/WEBSITE-ARCHIVE.md` and `.kaola/run/site-3dbattlecity-*`.

## Run the browser build

Requirements:

- macOS with a WebGPU-capable browser. Verified with Chromium 158 on macOS 27.2.1
  (`apple metal-3`, non-fallback adapter).
- Node.js >= 20.19, npm and `openssl` for the local HTTPS server.

From a clean checkout:

```sh
cd web
npm install
npm run serve
```

Open <https://localhost:8443> and accept the self-signed certificate prompt. The first
`npm run serve` writes the certificate into `web/.certs/` (gitignored).
`PORT=<port> npm run serve` changes the port.

The install unpacks the two pinned vrpai tarballs in `web/vendor/`; there is no other
build step — the page runs the shipped ES modules directly through an import map and
resolves every module by relative URL, so it also plays from a nested path on a static
host.

A bare URL boots the main menu. Query parameters:

| Parameter | Effect |
| --- | --- |
| `?run=story` | plays the story from the stage the record stands on |
| `?stage=N` | opens campaign stage N (or a stage id) directly |
| `?run=gauntlet` | opens the Gauntlet (远征) — every stage back-to-back on shared lives, unlocked by clearing the last stage |
| `?day=YYYY-MM-DD` | selects the Gauntlet's day seed and mutator set |
| `?mut=<id>+<id>` | adds unlocked mutators to a stage run |
| `?phase=N` | starts a stage at phase N |
| `?seed=N` | fixes the run seed |
| `?kit=<name>` | opens a proving-kit stage, `?theme=N` choosing its look |
| `?quality=high`, `?quality=medium` or `?quality=low` | forces the quality tier (`full`, `med` and `lite` still work as aliases) |
| `?unlock=all` | opens every stage for testing |
| `?save=0` (or `?autosave=off`) | disables the checkpoint autosave |

## Controls

| Action | Keyboard/mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Drive | Click ground, arrows or WASD | left stick | left stick |
| Small gun (drone) | fires on its own | fires on its own | fires on its own |
| Big cannon | Click an enemy, press Space or click the 大炮 button | tap an enemy, cover or open ground, or the 大炮 button | button 7 |
| Turn the turret | — | — | right stick |
| Lay a mine (after upgrade) | Shift or right mouse button | mine button | button 6 |
| Support | Q | support button | button 2 |
| Companion: follow or hold | E | the companion's plate | button 3 |
| Pause | Escape or P | pause button | — |
| Mute | M during play | — | — |
| Continue a saved run | C on the saved stage's intro | Continue on that intro | — |

A small drone circles the tank and fires on its own at the nearest enemy tank it has a clear
line to. It takes a bunker only when no tank is in range, never shoots a barrel or prop, and
holds fire while a wall, cover or terrain is in the way. Its shell does half a cannon shell's
damage. No aim line, lock line or ray is ever drawn.

Stars level both weapons up on their own; the loadout card shows each level and the stars to
the next. The drone gains 25% damage, 15% faster fire and 3 m range at 5 stars, and a second
drone at 16. The big cannon gains 25% damage, 0.5 s faster recharge and a sixth charge at 7
stars, then 50% damage, 1 s faster recharge and a seventh charge at 19. The drone's weapon is
its own loadout slot: 机炮 drone gun (start), 激光 laser (9 stars) — an instant beam on a tank
in clear line — and 极速小导弹 micro-missiles (21 stars) — three homing missiles that fly over
low cover. Every drone weapon hurts only its target tank and never sets off a barrel or prop.

The turret is the big cannon. It stores up to 5 charges and regains one every 3 s. Each shot
spends a charge and does 9 damage. One shot breaks any masonry, sandbag or timber it hits;
steel and rock stand. The shell splashes 1.75 m around the impact, so an enemy just behind the
broken cover is hurt too. A shot at open ground bursts at that point. The 大炮 button shows the
charge count. With no charge, a tap fires nothing; the button shakes and 大炮充能中 appears.

On desktop a click on an enemy fires the big cannon at it, a click on the ground drives there,
and Space or the 大炮 button fires at the turret's current target, or straight ahead when it
has none. The mouse no longer aims. On touch, keep steering with the left stick while the
other thumb taps; the controls appear only when the pointer is coarse or the first touch has
arrived. The minimap shows your heading, enemies, reinforcement gates and objectives.

## Twenty-five stages, five chapters

| Stage | Chapter | Title | Look | Hour | Boss |
| --- | --- | --- | --- | --- | --- |
| 1 | Old town | 集市广场 | courtyard | sunrise | — |
| 2 | Old town | 老城弯街 | courtyard | sun | — |
| 3 | Old town | 南门货场 | courtyard | sunrise | — |
| 4 | Old town | 双塔大街 | courtyard | sun | — |
| 5 | Old town | 环城铁路 | courtyard | sunset | 装甲列车 (train) |
| 6 | Desert | 碉堡弧线 | desert | sun | — |
| 7 | Desert | 白盐湖 | salt | sun | — |
| 8 | Desert | 绿洲营地 | oasis | sunset | — |
| 9 | Desert | 双峡 | gorge | sun | — |
| 10 | Desert | 运河大桥 | desert | sunset | 桥头守卫 (warden) |
| 11 | Mist river | 河畔星堡 | fort | sunset | — |
| 12 | Mist river | 暮色林地 | forest | moon | — |
| 13 | Mist river | 老水坝 | fort | sunset | — |
| 14 | Mist river | 林中三路 | forest | moon | — |
| 15 | Mist river | 雾湖 | forest | moon | 蜂巢 (hive) |
| 16 | Iron city | 铸造厂 | foundry | moon | — |
| 17 | Iron city | 编组站 | foundry | moon | — |
| 18 | Iron city | 外城墙 | forecourt | cloud | — |
| 19 | Iron city | 兵工厂大道 | forecourt | cloud | — |
| 20 | Iron city | 钢铁城门 | forecourt | cloud | 导弹元帅 (marshal) |
| 21 | Siege | 月下港湾 | harbour | moon | — |
| 22 | Siege | 滩头 | beach | moon | — |
| 23 | Siege | 断后 | siege | flame | — |
| 24 | Siege | 双烽火 | siege | flame | — |
| 25 | Siege | 最后的围城 | siege | flame | 城堡王冠 (crown) |

Every stage is a hand-authored polygon arena of one to three phases; each phase
declares one objective — `defend`, `hunt`, `escort`, `breach`, `hold`, `rescue`,
`intercept` or `push`, the lane battle in which both sides send armies — and beats that
gate and trigger the enemy waves. The bosses wait in stages 5, 10, 15, 20 and 25.

## What is in the build

- A loadout chosen before each stage: three hulls (先锋 Vanguard, 轻骑 Scout,
  堡垒 Bastion), six big-cannon guns (主炮 cannon, 速射炮 autocannon, 榴弹炮 howitzer,
  磁轨炮 railgun, 火箭炮 rocket — a slow shell with a 2.5 m burst — and 手榴弹 grenade — a lob
  to the tapped point within 12 m with a 3 m burst), three drone weapons and four supports
  (导弹齐射 missiles, 空袭 air support, 工事 fortify, 自动炮台 turret). Every stage has a launch tower
  beside the base: Missile Strike opens its hatch and fires ten homing missiles in under
  three seconds, at the enemies nearest the base first. Air support bombs the thickest
  crowd in reach. Fortify raises and hardens the nearby brick walls and mends the tank.
  The turret (扳手 brings it in chapter two) places a gun in front of the tank that aims and fires by itself;
  two stand at once. The other three are available from the start. Stars unlock more hulls
  and guns. The supply card 值守发射 makes the tower fire on its own from time to time, and
  炮台强化 makes the turrets faster and sturdier.
- Eight pickups carried by marked enemies: shield, rapid fire, freeze, heavy shell,
  beacon ward, repair, extra life and a shared support-charge pool.
- Destructible masonry and sandbag cover that cracks and collapses in stages,
  indestructible steel and rock, water that stops tanks while shells cross it, and
  props — barrels, awnings, towers, toppling cover — that fight back.
- Five mutators unlocked with medals — 镜像 mirror, 精英 elite armour, 铁雨 iron
  rain shelling, 夜战 blackout and 急行 earlier reinforcements — and the
  Gauntlet (远征): every stage back-to-back on shared lives with upgrades carried
  over, unlocked by clearing the last stage, with a daily seed and mutator set.
- Both campaign difficulties start with three lives. Easy keeps the previous Standard balance. Standard adds one tank per wave, gives aces five times their Easy health and sends reinforcements throughout all five boss fights.
  Kills within four seconds chain for a score multiplier. Losing no lives and
  beating par each earn bonus points. Clear for one star, lose no lives for two,
  and also beat par for three. Best score, best time and stars are kept per stage.
- One story in five chapters: the main menu starts or continues it, each win leads
  to the next stage, and passed stages can be replayed from the chapter review. Scenes
  open and close every stage and a battle radio speaks during the fight. 语言 in the
  main menu and the pause card sets the words and voices of the story to Chinese or English.
- Companions: 麻雀 Sparrow marks targets, 扳手 Wrench repairs, 铁砧 Anvil draws
  fire and 雨燕 Swift flies a rescue helicopter that prioritizes enemy drones and helicopters. One can come along, follows or holds a place and returns after a fall.
- A main menu, chapter, stage and loadout cards, pause, results and game-over
  screens in one Chinese interface, with a HUD for lives, structure points, score,
  enemies and the objective's danger state.
- Ten light themes from sunrise to a burning night, up to eight dynamic lights, and `high`/`medium`/`low`
  quality tiers: chosen per device, stepped down automatically when frames run slow,
  or set by the player (画质: 自动 / 高 / 中 / 低) in the main menu and in the pause
  card. All models, textures, effects and music cues are procedural or local; nothing
  is fetched from a CDN.
- Checkpoints: an autosave resumes a run mid-stage, and records survive a browser
  restart. Storage keys keep the `3dbattlecity:` prefix
  (`3dbattlecity:checkpoint:v2`, `3dbattlecity:records:v3`,
  `3dbattlecity:gauntlet:run`, `3dbattlecity:quality:session`); v1 and v2 records seed v3
  once. A v1 checkpoint remains a read-only fallback when no usable v2 save exists.

The exact rules, tables and code links are in the [design record](docs/design.md).

## Verification

The ten-stage build of the first release was verified in
[#179](https://github.com/KaolaBrother/steel-compass/issues/179) before the cutover in
[#180](https://github.com/KaolaBrother/steel-compass/issues/180): all ten stages were
cleared by a real-input driver sending genuine key, mouse and touch events, including
its three duels, with zero WebGPU validation messages and zero
uncaught errors; mid-stage saves resumed with no differences; and the two #126 proxy
profiles held the frame budgets — p95 16.7 ms on the phone profile (440×956 at 3×,
CPU throttled 4×) and 33.3 ms on the tablet profile (1280×800, CPU throttled 6×),
with the automatic quality drop engaging `lite` on the heaviest stages. The Owner's
post-release iPhone/iPad checks found newer iPhones smooth and the iPad mini and
older tablets choppy.
[#185](https://github.com/KaolaBrother/steel-compass/issues/185) measured the GPU frame
and replaced the `full`/`lite` presets with the `high`/`low` device tiers described in
the design record. The vrpai delivery route, the
emulation profiles and the low-end tablet analysis are in
[`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md).

## Project structure

- `slice/` — engine-independent simulation and tests: `slice/game-slice.mjs` (the
  arena sim entry), `slice/arena/` (spec, compile, rules), `slice/arenas/` (the
  authored stages and the registry), `slice/ai/` (enemy directors),
  `slice/objectives.mjs`, `slice/loadout.mjs`, `slice/pickups.mjs`,
  `slice/stakes.mjs`, `slice/duel.mjs`, `slice/marshal.mjs`, `slice/crown.mjs`,
  `slice/arena-snapshot.mjs`, `slice/campaign-snapshot.mjs` (the v1 reader),
  `slice/arena-map.mjs`, `slice/gauntlet.mjs`, `slice/mutators.mjs`,
  `slice/upgrades.mjs`, `slice/medals.mjs`, `slice/sim-harness.mjs`,
  `slice/replay.mjs`, `slice/screens.mjs` and `slice/fixtures/`; the rest of the
  suite sits beside them.
- `web/` — the WebGPU build: `web/index.html` loads `web/arena/game.mjs`; the arena
  view, screens and input modules live in `web/arena/`; shared effect, model, audio
  and theme modules sit beside them in `web/`; the HTTPS dev server is
  `web/serve.mjs`, and the pinned vrpai packages live under `web/vendor/`.
- `docs/` — [documentation index](docs/README.md), the design record, the
  save-format rules, three capture books and historical gameplay reference records.
- `kaola-workflow/` — KPM workflow configuration and generated context
  (`context.md`).

## Development

```sh
node --test slice/*.test.mjs web/*.test.mjs
```

The slice is plain ES modules with no DOM, engine or renderer imports; the browser
build consumes it at `/slice/`. The engine and SDK are pinned in
`web/vendor/vrpai-pin.json` and are never rebuilt here. The stage design checks run
with the slice suite; the design record explains the rules they enforce.

## History

The repository began as a Godot 4.4 remake of a classic tank game; the Godot project
was retired in [#7](https://github.com/KaolaBrother/steel-compass/issues/7) after
parity and clean-checkout verification, and the grid browser build that replaced it
was retired in favour of the arena build in
[#180](https://github.com/KaolaBrother/steel-compass/issues/180). The history explains
the `3dbattlecity` name and the `3dbattlecity:` storage prefix, which the saves keep
for compatibility.

- **Last working Godot revision:** `6851309373bef27f97ce7b3b9e4a8c2073305904` (the #13
  revision). Godot `4.4.stable.official.4c311cbee` boots the game headlessly at that
  revision; any revision through `5becbb9` (the last commit before #7) reproduces it.
- **Untouched pre-port baseline:** `ecedce501a15d0558e0e035ee00749e08614936f`.

To reproduce from git history:

```sh
git worktree add /tmp/3dbattlecity-godot-6851309 6851309373bef27f97ce7b3b9e4a8c2073305904
Godot --headless --path /tmp/3dbattlecity-godot-6851309 --import   # once, builds the class cache
Godot --path /tmp/3dbattlecity-godot-6851309                       # then press F5 to play
```

## License

**No commercial use.** This project is source-available under the
[PolyForm Noncommercial License 1.0.0](LICENSE).

- **Allowed:** using, changing and sharing it for any noncommercial purpose, such as personal
  play, study, research and hobby projects. Copies you share must carry the license terms.
- **Not allowed:** any commercial use. The license grants no permission for it.

禁止商用。个人游玩、学习、研究等非商业用途可以使用、修改和分享，分享时须附上许可证条款。

Copyright the project contributors. The [LICENSE](LICENSE) text is what applies.

## Contributing

Issues and improvement suggestions are welcome!
