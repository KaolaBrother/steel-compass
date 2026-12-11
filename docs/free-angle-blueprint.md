# 蓝图：全向立体坦克战（issue #138）

> 状态：已采纳。Owner 于 2026-12-09 采纳本蓝图和全部 8 项推荐默认值（决策 `i138-owner-accept-r3`）。
> 第 0–2 波的 16 个子任务已登记，清单在 #138；第 3–5 波由切片关口任务（C2）登记。本文是新版的计划，不描述已上线的行为。
> 基线：`main` @ `f353ec5`（v9）。第 0 节是给 Owner 的一页中文摘要，第 1–8 节是给实现者的技术设计（英文）。

## 0. 给 Owner 的一页

### 一句话

把「格子里只能走四个方向的坦克」做成「立体战场上任意方向的坦克动作游戏」：摇杆指哪走哪，炮塔独立瞄准，
绕到背后一炮致命；战场会塌、会炸、会涨潮；每一关打法不同，每一局都能改装自己的坦克。

### 核心循环

| 时间尺度 | 玩家在做什么 |
|---|---|
| 30 秒 | 走位 → 瞄准 → 利用装甲朝向（正面硬、侧面软、背后脆）和战场（高地、掩体、油桶）击毁敌人 |
| 一关，3–5 分钟 | 两到三个阶段的任务（守、护送、破点、占领、猎杀）→ 阶段之间空投「三选一」改装 → 星级与勋章结算 |
| 整个战役 | 一天十关，护送「信标」从清晨的集市打到深夜的围城；星星解锁车体、主炮和支援，勋章解锁变异规则与「远征」模式 |

### 六项创新

1. **全向驾驶，炮塔独立。** 默认智能瞄准，拖动右手区即手动接管，桌面用鼠标指哪打哪。向后拉摇杆是倒车，正面始终对着敌人。
2. **方位装甲与跳弹。** 所有坦克正面硬、背后脆；重甲的正面直接把炮弹弹开，弹飞的炮弹仍然能伤人。v9 里只有 Boss 和壁垒车才有的「绕后」，变成每一辆坦克都遵守的规则。
3. **立体战场。** 阶地、坡道、河道，弧形和斜向的工事。站在高处，炮弹能越过对方躲着的矮掩体。
4. **会变形的战场。** 砖墙一段段垮成瓦砾，油桶连锁，弹药堆殉爆，钟楼和吊车可以打倒，倒下后变成掩体或者桥；还有闸门、吊桥、沙暴、涨落潮。敌人的工兵也会这样对付你。
5. **每关一种打法，全程一个故事。** 守、护送、破点、占领、猎杀五种任务围绕同一个「信标」展开；三个 Boss 都无法正面硬拼，必须绕着打、借助场地打。
6. **越打越强，打完还想再打。** 关内三选一改装、势能连击与花式击杀、车体／主炮／支援搭配、每关三枚勋章、变异规则、十关连打的「远征」。

### 保留下来的

钉死的 vrpai 1.2.0 引擎、100% 代码生成的模型与材质（零外部素材、零外部链接）、WKWebView 的 UV2 安全布局、
10 首无缝循环 BGM（第 N 关仍播第 N 首）、全套合成音效、无闪烁的命中反馈、全屏触控锁定、确定性的 `slice/` 模拟、
一天十关五种生态的结构、七种特种敌人、三场 Boss 战的阶段结构、空袭与导弹齐射、v9 的出兵节奏（15→22 辆，清场即补）。

### 需要您决定的 8 件事

每一项都给了推荐默认值；全部采纳推荐即可直接开工。

**结果：** Owner 已全部采纳推荐值（1C、2B、3B、4B、5C、6A、7B、8B）。第 7 项的具体名字已在切片关口（C2）定为「钢铁罗盘 · Steel Compass」（见下）；存档键名不随名字改变（第 6 节），仓库名未改。

| # | 决策 | 选项 | 推荐 | 理由 |
|---|---|---|---|---|
| 1 | 瞄准与驾驶 | A 双摇杆（右摇杆瞄准，按住连射）· B 全自动瞄准 · C 混合：默认智能瞄准，右手区点按开火、拖动即手动瞄准，鼠标直接瞄准 | **C** | 手机上一只拇指也能打，高手有操作上限，桌面最自然。车体跟随摇杆方向转向，后拉为倒车 |
| 2 | 镜头 | A 固定全景（现状）· B 跟随俯视：朝向固定，随瞄准方向前探，敌多或 Boss 时自动拉远 · C 车后跟随并旋转 | **B** | 场地可以做到两三屏大；手机上坦克的显示尺寸目标是 v9 的 1.7 倍左右；画面不转，摇杆方向永远不会乱。C 在手机上最难看清 |
| 3 | 地形的立体程度 | A 平地加高矮道具 · B 阶地加坡道 · C 在 B 之上再加可从桥下穿行的桥面和跳崖 | **B** | 「高打低能越过矮掩体」一眼就懂，模拟仍然是确定性的。C 留到垂直切片之后再评估 |
| 4 | 任务与基地 | A 十关都是守基地 · B 五种任务围绕一个会移动的「信标」，守基地保留在第 1、3、10 关；基地有血量，不再一击即溃 | **B** | 十关十种打法，仍是同一个故事；一击即溃在全向战场上太不公平 |
| 5 | 成长与重玩 | A 只有掉落道具（现状）· B 加上关内三选一改装和势能 · C 再加车体／主炮／支援解锁、勋章、变异规则、远征 | **C** | 没有货币，没有内购，没有重复劳动；解锁只靠星星和勋章 |
| 6 | 存档迁移 | A 保留已解锁关卡和星星；最高分与最快时间清零（计分和标准时间都变了）；关卡中途的存档从该关开头继续，保留分数与生命 · B 全部重新开始 | **A** | 与 #137 的原意和现行存档规则一致；v1 数据原样留在设备上 |
| 7 | 名字与形象 | A 沿用现名与鹰徽基地 · B 起自己的名字，基地改为原创的「信标」 | **B** | 见下 |
| 8 | 交付方式 | A 直接在主线上改（期间游戏不可玩）· B 新版在独立入口页上生长，v9 保持为线上版本，过了切片关口再一次切换并删除格子代码 · C 永久保留 v9 作「经典模式」 | **B** | 主线始终可玩；不长期维护两套游戏 |

**关于第 7 项。** 这次改动之后，规则、关卡、敌人、目标都是新的，它不再是哪一款老游戏的复刻。沿用老游戏的名字和鹰徽，只会让它被当成翻版，
也把别人的标志带进自己的作品里。所以本蓝图里的关卡、Boss 和基地都按原创形态书写，并建议起一个自己的名字。
备选：「钢铁罗盘 · Steel Compass」（罗盘即 360°）、「信标之日 · Beacon Day」、「一日战线 · One-Day Front」，或由您命名。

**结果（2026-12-10）：** 名字定为 **「钢铁罗盘 · Steel Compass」**。Owner 在切片关口的决策卡上回答「接受」，没有另写名字（决策 `i154-owner-accept-r4`，#154）；
卡上写明这种情况采用排在第一位的备选。名字到切换任务 F5（#180）才写进页面标题、菜单和 README，在那之前 Owner 仍可更改。

### 代价与节奏

- 共 43 个子任务，分 6 波（第 7 节）；采纳时是 41 个，切片关口按实测结果增加了 2 个（第 9.4 节）。第 0–1 波打地基和战斗核心，第 2 波做出**垂直切片**：第 1 关在新系统里完整可玩。
- 切片完成后有一道 **Owner 关口**：您亲手试玩第 1 关，决定继续、调整还是停止。此前 v9 一直是线上版本，没有任何玩家可见的变化。
  **结果（2026-12-10）：** 第 1 关通过了关口的全部自动化验证（第 9.1 节）；Owner 指示不再试玩、按规划继续（#154），第 3–5 波的 27 个任务当天登记。
- 建议采纳后先登记前 16 个任务（第 0–2 波）；其余 27 个在关口之后按实测结果登记，避免把注定要改的任务提前写死。

### 最大的三个风险

| 风险 | 依据 | 对策 |
|---|---|---|
| 帧时间 | v9 的帧成本主要在「每个网格一次绘制」的 CPU 编码上，隐藏的网格也要算（#126）；v9 每个格子一个网格，已经贴着预算 | 新战场把静态世界合并成十几个网格，坦克从 10–12 个网格减到 4 个；场景总网格数不超过 220，写进关卡规则；第 0 波的渲染验证任务先在手机和平板档位上实测 |
| 触屏手感 | 全向驾驶加瞄准是全新的操作 | 智能瞄准兜底；真实多点触控自动化检查（C2 与 F4 用触屏驱动通关）。您于 2026-12-10 免去了切片关口的亲手验收（#154），关口凭自动验证和决定 `i154-owner-accept-r4` 通过 |
| 敌人卡死 | v9 出现过（#120），而 20 个种子的测试没有发现 | 圆形碰撞加滑动、敌人之间软分离、停滞检测；每张图 200 个种子的「无停滞」检查 |

### 不做的事

联机对战、外部美术素材、更换或升级引擎、货币与内购、车后旋转视角、随机生成关卡、无尽模式（等远征验证了需求再说）。

## 1. Audit of v9 (`main` @ `f353ec5`)

### 1.1 What v9 is

A continuous-position simulation with a four-direction model on top: tanks hold real `x, y`
coordinates but a heading that is one of four strings, collide as axis-aligned boxes, and fire
along an axis. Stages are 13×13 tables of tile names on a 2 m cell (26 m arena). The renderer
frames the whole arena with one fixed perspective camera and draws about one mesh per non-empty
cell. `slice/` has 32 test files and 463 tests.

Three findings shaped this blueprint more than the rest:

- **The free-angle pieces already exist in v9, as special cases.** The homing missile and the
  bomber pass are continuous and three-dimensional (`slice/game-slice.mjs:3039`,
  `slice/bomber-pass.mjs`); the bulwark already has frontal armour (`:1040`); the boss already
  has a weak window (`:2197`); the turret is already its own scene node
  (`web/tank-models.mjs:1008`), though nothing turns it.
- **The frame budget is a mesh budget.** #115 and #126 measured that the cost is CPU draw
  encoding per mesh, that hidden meshes still cost, and that lowering the resolution does not
  help. v9 spends that budget
  on one mesh per cell (44–97 tiles a stage) and 10–12 meshes per tank.
- **The sim has no fixed step.** `web/main.js:1309` passes the clamped frame time straight to
  the sim.

### 1.2 Grid-locked: replaced

| Area | Where | The assumption |
|---|---|---|
| Stage data | `slice/stage-layouts.mjs` | 13×13 `cells`, `GRID`, `TILE_RULES` by tile name |
| Player movement | `slice/game-slice.mjs:759`–`885` | one axis at a time, box clamps, the corridor assist that snaps to lane centres |
| Headings | `:35`, `:235`, `:1296`, `:1802`, `:2999` | `DIRECTIONS` strings; enemies re-roll among four cardinals |
| Shells | `:979`, `:2975`, `:1125` | half-sizes chosen by axis; a square boundary |
| Enemy movement | `:1808`–`1920`, `:1926` | `moveIntentEnemy` centres on a lane; `sweepTank` sweeps boxes |
| Enemy planning | `slice/enemy-intent.mjs` | a 13×13 Dijkstra with four neighbours, cell occupancy, cardinal `laneTarget`, threat by cell distance and map side |
| Special attacks | `:2099`, `:2154`, `:2107` | the mortar snaps to a cell centre and hits a cell square; the rail fires only along a cardinal lane |
| Boss duels | `:2445`, `:2382`, `:2362`, `:2772` | cardinal lane attacks; an entrance searched over cells; spawn facings fixed to `down` |
| Fortify | `slice/fortify.mjs` | the ±1-cell ring round the base |
| Stage rules | `slice/stage-rules.mjs` | every rule counts cells |
| Bots | `slice/sim-harness.mjs` | the defender and hunter route and shoot by cells |
| Snapshot v1 | `slice/campaign-snapshot.mjs` | heading strings, cell keys (`intentCell`, `avoidCells`, `wallChanges`), a revision hashed from cells |
| World build | `web/stage-plan.mjs`, `web/stage-scene.mjs`, `web/tile-walls.mjs`, `web/tile-water.mjs`, `web/tile-canopy.mjs` | the plan is read from cells; one mesh per wall or tree cell; the ground texture draws 13 grid lines |
| Camera | `web/stage-plan.mjs:496` | `frameView` fits the whole grid; fov 36°, elevation 68°, never follows |
| Actor sync | `web/main.js:131`, `:604` | `FACING[direction]`; `removeCell("col,row")`; no interpolation, turns snap |
| Input | `web/input.mjs:212`–`275`, `:135`–`204` | the floating stick (#133) and the gamepad both snap to four headings; one tap is one shot; no pointer aim |
| Surroundings | `web/campaign-map.mjs:109`, `web/teaching.mjs:5`, `web/hud.mjs:277`, parts of the desert, citadel and siege kits | map thumbnails painted from cells; the move hint measured in cells; threat edges named by map side; a few cell reads |

### 1.3 Carried over

| Layer | Kept | Change needed |
|---|---|---|
| Determinism | the seeded generator and its snapshot (`slice/bomber-pass.mjs:54`); the event list as the one interface (about 65 event types) | heading strings in events become vectors |
| Run structure | `slice/stakes.mjs` (lives, score, chain, stars), `slice/campaign.mjs`, `slice/screens.mjs`, `slice/campaign-map.mjs` | extended for objectives, medals and loadouts |
| Weapons | the homing missile, the bomber pass, the mortar's aim → impact → recover phases, the single special slot, the six non-ability pickups | bound to arena solids; lanes become any angle |
| Bosses | phase thresholds, the cue, the weak window, escorts, the finale (`BOSS_DUEL`, `BOSS_DUELS`) | attacks and entrances redesigned (§3.5) |
| Pacing | rosters of 15–22, empty-field reinforcement, progressive active count (#136) | moved into the director |
| Engine layer | boot, coalesced commits, `web/lighting.mjs` with the theme table, `web/light-pool.mjs`, `web/quality.mjs`, `web/fx-park.mjs`, the WKWebView-safe geometry layout of `web/fx-cards.mjs` | the shadow target follows the camera (the calls are already there, `web/lighting.mjs:150`) |
| Effects | `web/destruction-fx.mjs`, `web/combat-fx.mjs`, `web/shell-fx.mjs`, `web/feel.mjs`, `web/camera-feedback.mjs`, `web/telegraph-fx.mjs`, `web/duel-fx.mjs`, `web/pickup-fx.mjs`, `web/missile-trail.mjs`, `web/bomber-pass-view.mjs`, `web/battle-scars.mjs` | already take world positions; rubble is re-keyed from cells to chunks |
| Tanks | `web/tank-models.mjs`, `web/elite-tank-models.mjs`, `web/tank-geometry.mjs` (`facingYaw` takes any angle) | mesh count cut to four; the turret driven |
| Interface | the UI kit, the HUD band, screens, stage flow, records, checkpoint and continue flow, `web/event-guards.mjs`, `web/touch-controls.mjs`, gamepad polling | new HUD elements (§5.4) |
| Audio | `web/audio.mjs` (all cues synthesised, eight voices; since #181 each cue plays a recorded stem with the synthesised recipe as fallback, §12), `web/bgm.mjs` (ten gapless tracks), `web/flow-score.mjs` | new cues, stereo placement (§5.5) |
| Method | the proxy perf profiles (#126), the real-touch driver (#133, #114), the readability audit (#124), the capture book (#115) | reused as the acceptance checks of the DAG |

### 1.4 Removed at cutover (issue F5)

- `slice/`: `stage-layouts.mjs`, `stage-rules.mjs`, `enemy-intent.mjs`, `fortify.mjs`, the grid
  bots, and the tests that pin grid behaviour: `corridor-assist`, `drive-fire-hit`, `enemy-sim`,
  `boss-sim`, `stage-sim`, `wave-sim`, `specialist-attacks`, `boss-duels`, `boss-staging`,
  `enemy-intent`, `stage-rules`, `stage-layouts`, `desert-stages`, `night-stages`,
  `citadel-foundry`, `fortify`, `campaign-balance`, `game-slice`. The snapshot, replay and
  fixture tests are rewritten for version 2. `slice/fixtures/v1/` stays: those saves must keep
  loading.
- `web/`: `stage-plan.mjs`, `stage-scene.mjs`, `tile-walls.mjs`, `tile-water.mjs`,
  `tile-canopy.mjs`, `eagle-hq.mjs`, the four-heading snap in `input.mjs`, and the cell-reading
  halves of the five biome kits, whose looks move onto the new world view.

Until F5 none of these is touched: the arena build lives in new files beside them.

## 2. Simulation architecture (`slice/`)

The simulation stays what it is today: plain ES modules, no DOM, no engine, one seeded random
source, events out. What changes is the model of space. Everything below is a starting value in
one tuning table; the balance issue (F3 in the DAG) owns the final numbers.

### 2.1 Rules of the new model

1. **World space in metres.** The sim plane is `(x, y)`; the renderer maps it to `(x, z)` and
   draws the sim's height `h` on its `y`. A tank is about 2.2 × 1.6 m; arenas are 44–60 m across
   (v9: 26 m).
2. **Headings are unit vectors**, not strings and not angles. A hull has `(fx, fy)`, a turret has
   `(tx, ty)`. Turning is a rotation toward a target vector by a capped step; hot paths use only
   `+ − × ÷` and `Math.sqrt`. Trigonometry is allowed in arena authoring helpers, which run once
   at compile time.
3. **Fixed step.** `SIM.dt = 1/60`. `web/` owns an accumulator (at most 3 steps per frame) and
   interpolates the two latest states for drawing. v9 steps with the variable frame `dt`
   (`web/main.js:1309`), so a 30 Hz tablet and a 60 Hz phone already run different physics; with
   sliding collision and turn rates that difference becomes visible, and the bot harness would
   no longer measure the game the device plays.
4. **Analog input is quantised at the boundary.** The action carries `move` and `aim` as
   integers in −127…127 per axis. What is recorded is exactly what is applied, so a replay is
   the seed plus the action stream.
5. **State is plain data.** Caches that can be rebuilt (flow fields, spatial hash) are not part
   of the snapshot. The arena's `revision` is a hash of its authored spec, never of compiled
   floats.
6. **Same kinematics for everyone.** Enemy AI outputs the same `move`/`aim` intent the player
   does and goes through the same drive model. One tuning table, one collision path.

Bit-exact replay is guaranteed per JS engine, as today. Cross-engine bit-exactness (a Node-recorded
replay verified in WKWebView) would need deterministic trig in the authoring helpers; no consumer
needs it today, so it is not built.

### 2.2 The action and the tank

| Action field | Meaning |
|---|---|
| `move: { x, y }` | −127…127 per axis, screen-relative; zero when idle |
| `aim: { x, y }` or `null` | a manual aim direction; `null` hands the turret to smart aim |
| `assist` | boolean; `true` lets a manual aim snap to an intercept (§2.7). Touch sets it, mouse and gamepad do not |
| `aimPoint: { x, y }` or `null` | the world point under a mouse pointer, for arcing guns |
| `fire`, `ability`, `support` | booleans |
| `pick: 0, 1, 2` or `null` | the field-upgrade choice while a supply drop is open |

| Tank field | Meaning |
|---|---|
| `id`, `faction`, `unit`, `hull`, `gun` | identity and loadout; `unit` keys the roster row of the tuning table (`UNITS`) that gives the armour class, SP and gun |
| `x`, `y`, `tier`, `h` | position; `h` derives from the arena's height function |
| `fx`, `fy`, `tx`, `ty` | hull and turret headings |
| `vx`, `vy` | velocity; the lateral part bleeds off with surface grip |
| `drive` | signed track speed in m/s; the drive model steers it toward the throttle target, and contact does not reduce it, so a tank keeps its speed along a wall |
| `sp`, `spMax`, `armor` | structure points and armour class |
| `reload`, `reverseTimer`, `invincible` | timers |

### 2.3 Drive model

The stick points where the player wants to go on screen; the hull turns toward it and drives.
There is no strafing: a tank that wants to keep its front toward a threat backs up.

| Rule | Behaviour | Start value (player, Vanguard hull) |
|---|---|---|
| Turn | rotate the hull toward the stick direction at a capped rate; 25 % faster below 20 % speed | 230°/s |
| Throttle | target speed = top speed × stick length × `max(0, cos e)^1.5`, where `e` is the heading error | 6.5 m/s, accelerate 20 m/s², brake 30 m/s² |
| Back-step | stick more than 120° off the heading: drive in reverse without turning. While the nearest enemy in sight and in gun range is inside the hull's front arc, the reverse lasts as long as the stick is held; otherwise it lasts the grace time and the hull then commits to the turn (settled at C2, §9.2) | 0.45 s grace, reverse at 65 % speed; enemy hulls always use the grace |
| Grip | lateral velocity is removed by the surface's grip each step | road 1.0, sand 0.8, mud 0.6, ice or oil 0.15 |
| Slope | ramps slow the climb and speed the descent | −25 % up, +10 % down |
| Turret | slews toward the aim direction independently of the hull | 400°/s |

Enemy hulls use the same model with slower rates (a Heavy turns at 80°/s and slews at 90°/s), so
out-turning a slow turret is a real tactic rather than a script.

### 2.4 Collision: circles that slide

- **A tank moves as a circle** of radius 0.95 m. A circle cannot snag when it rotates and slides
  cleanly along any surface.
- **Static shapes** are circles, capsules (a segment with a radius) and convex polygons of at
  most eight vertices. Wall runs compile to capsules, so the joints between wall chunks produce
  the same normal as the faces around them and a breach has rounded jambs.
- **Resolution** is projection, at most four passes per step: find overlaps through a uniform
  spatial hash (4 m cells), push out along the deepest contact, remove the velocity into the
  surface, repeat. At 60 Hz the fastest tank moves 0.15 m per step, far less than its radius, so
  tanks need no swept test.
- **Tank against tank** is circle against circle, separated by mass share (a boss does not
  move; the player can shoulder a Scout aside). Pairs are processed in id order, twice per step.
  Enemy pairs separate softly, so two enemies can never lock each other in place — the cause of
  v9's #120.
- **Order is fixed**: shapes by compile index, tanks by id. Ties resolve by that order.

### 2.5 Height: terraces, ramps and what they do to shells

The arena is 2.5D: every walkable point belongs to a **tier** (0, 1 or 2, about 1.2 m apart) or
to a **ramp** joining two tiers. `heightAt(x, y)` is flat on a tier and linear on a ramp.

- A cliff edge compiles to a collider for tanks on both of its sides; tiers are changed only on
  ramps. (Ledge drops and drive-under decks are held back; see Owner decision 3.)
- A shell remembers its `originTier` and its current tier. It follows ramps. Crossing a cliff
  edge downward it carries on over the lower ground; meeting a cliff from below it bursts on the
  face.
- **Low cover** (sandbags, parapets, wrecks, rubble) blocks tanks and blocks shells fired from
  its own tier, but not shells whose `originTier` is higher. That one rule is the whole
  high-ground advantage, and it reads at a glance: from above you shoot over what they hide
  behind.
- Arcing weapons (mortar, howitzer, air support, missiles) ignore tiers and cover, as the v9
  mortar already ignores walls.

### 2.6 Shells, armour facing and ricochet

A shell is a point with a small radius, swept each step as a segment against tank hitboxes
(oriented boxes, 2.2 × 1.6 m, turned with the hull), solids, props, the arena outline and other
shells. v9's `segmentContact` generalises from axis-aligned boxes to convex shapes.

**Armour facing** is decided by where the shell came from in the hull's frame: within 55° of
the bow is *front*, within 45° of the stern is *rear*, the rest is *side*. Damage is base
damage × the multiplier of the target's armour class:

| Armour class | Front | Side | Rear | v9 units in this class |
|---|---|---|---|---|
| light | ×0.5 | ×1 | ×1.5 | basic, fast |
| medium | ×0.5 | ×1 | ×2 | power, mortar, rail, the player |
| heavy | ×0 — ricochet | ×0.75 | ×2 | armor, bulwark (front arc widened to 75°) |
| fortress | ×0 | ×0 | weak points only | boss plating |

Health is counted in structure points (SP); the HUD draws two SP as one pip. With a base cannon
damage of 4: a basic tank (4 SP) falls to one side or rear hit or two frontal hits; a Heavy
(12 SP) cannot be hurt from the front at all, takes four side hits or two rear hits. The player
(Vanguard, 8 SP) loses 1 SP to a frontal hit from a basic gun (base damage 2), 2 from the
side, 4 from behind.

- **Ricochet.** A multiplier of 0 means the shell bounces off the plate and flies on, live, and
  the HUD says 「跳弹」. Steel and rock bounce a shell that arrives more than 60° off the surface
  normal; otherwise it bursts. A standard shell bounces once and keeps 85 % of its speed.
- **Masonry** takes the hit: a wall chunk has two damage states, then becomes rubble (low
  cover). Timber is pierced once. Water never stops a shell.
- **Splash** (high-explosive, barrels, mortar) has a full inner ring and a half outer ring, and
  is blocked by full-height solids with one ray per candidate — cover works against explosions.
- **Shell speed** is 22 m/s for the player and 14–18 m/s for enemies. An enemy shell crossing
  12 m takes about 0.75 s, which a moving tank can sidestep. Dodging is new: v9's lanes allowed
  none.

v9 already contains the seeds of all this in axis-aligned form: the bulwark's frontal glance
(`glanceDot`, `slice/game-slice.mjs:1040`), the boss weak window (`:2197`) and the mortar that
ignores walls (`:2154`). The redesign turns three special cases into one rule every tank obeys.

### 2.7 Aim: smart by default, manual on demand

Aim assistance lives in the sim, so it is deterministic and bots and replays see it.

- **Smart aim** (`aim: null`): score every enemy that is in line of sight and in range by
  distance, by angle from the hull's bow (or from the last manual aim for 1.5 s after it ends),
  by turret travel time and by priority (threat to the objective, a telegraphing special, low
  health), with a 15 % bonus for the current target so the lock does not flicker. The turret
  slews to an intercept solution (a quadratic; one `sqrt`) capped at 1.2 s of lead.
- **Manual aim** (`aim` set): the turret follows the given direction. On touch only, an aim
  within 6° of a valid intercept snaps to it.
- **Fire** shoots along the barrel, never along the input: a turret still slewing shoots where
  it points. With smart aim, `fire` held waits until the barrel is within 4° of the solution.

### 2.8 Enemy navigation and steering

**Navigation grid.** `compileArena` rasterises the arena into a 1 m navigation grid (about
2,000–2,600 cells). The grid is how enemies *plan*; they move in continuous space. Each cell
carries: blocked, tier, ramp link, surface cost, breach cost (masonry can be shot through, as
v9's `brickCost`), hazard cost and clearance (a two-pass distance transform; cells closer to a
solid than the tank radius are blocked, cells near solids cost more, so routes keep to the
middle of a passage).

- **Flow fields** per shared goal (the objective, the player's last known position), built by
  Dijkstra with a binary heap — v9's field (`slice/enemy-intent.mjs:112`) with a heap instead of
  its O(n²) scan. A field is rebuilt when the world revision or the goal cell changes, at most
  one field per six steps. Sampling the distance bilinearly gives a continuous direction.
- **A\*** with string-pulling for private goals: a flank point behind the player, a perch on
  high ground. At most two flankers hold a path at once; replanning every 1.5 s.
- **Steering** blends the route direction with separation from other tanks and three short
  feeler rays against the collision world, and emits a `move` vector.

**Roles** replace v9's `raid`/`hunt`/`roam` intents:

| Role | Does | v9 unit that takes it |
|---|---|---|
| Assault | drives on the objective, breaching masonry when that is cheaper than going round | basic, power |
| Hunter | closes on the player and holds mid range | power, basic |
| Flanker | routes to the player's rear arc and attacks from there | fast |
| Sniper | holds a perch with a long sightline, relocates after three shots | rail |
| Artillery | stays out of sight, shells the player's position, flees inside 6 m | mortar |
| Bulwark | keeps its front on the biggest threat; others advance behind it | armor, bulwark |
| Sapper (new) | targets the toys: cover the player uses, bridges, barrels next to the player | — |

**Fairness on a phone**, carried from v9 and extended: at most two enemies (three from stage 7)
hold an *attack token* against the player at once; one special wind-up at a time
(`specialSlotBusy`, `:2046`); every shot is preceded by a 0.3 s barrel glint; a turret needs
0.35–0.6 s after gaining sight before it may fire.

**Perception.** Line of sight is a ray against full-height solids, cliffs and concealment
volumes (canopy, smoke, sandstorm). Enemies keep a last known position for 3 s. Breaking sight
and coming back from another side is therefore real.

**No stuck tanks** is an invariant, not a hope. The ladder: circle sliding → soft separation
between enemies → a stall detector (less than 0.5 m of progress in 1.5 s while wanting to move)
that penalises the local cells and replans (v9's `avoidCells`) → a 0.6 s reverse-and-turn. The
harness asserts that no enemy is stalled for more than 4 s across a 200-seed sweep of every
arena; that number comes from #120, which a 20-seed sweep missed.

### 2.9 Encounters, objectives and the director

A stage is one to three **phases**. Each phase has one objective and a list of encounter beats;
between phases a supply drop lands and the player picks one of three field upgrades (§4).

| Objective | Won when | Lost when |
|---|---|---|
| Defend | the phase's waves are spent | the beacon's SP reach 0 (it has pips, it is not one-hit, and a threat warning precedes every hit, as v9's `beacon-threatened`) |
| Escort | the convoy reaches the end of its authored path | the convoy is destroyed |
| Breach | every strongpoint is destroyed | — (time pressure comes from par and reinforcements) |
| Hold | the capture meter fills; it rises while the player is in the zone with no enemy in it | — |
| Hunt | the marked target is destroyed (both, for a pair of twins) | the target escapes, where the stage says it can |

The **director** replaces the wave timer but keeps v9's pacing rules from #136: rosters of 15–22,
three active units early rising to five or six, and an immediate reinforcement when the field is
empty. A beat names its entry gates, its units and roles, and its trigger (time, units left or
objective progress). Player lives, respawn and the game-over rule stay as in v9.

### 2.10 Step order

One step runs: player intent → director → AI intent → drive integration → collision → turrets
and fire control → shells, beams, mortar timers, missiles → damage → props and hazards →
objectives → pickups and upgrades → reap and spawn → events. The event list remains the one
interface to the renderer and audio; v9's event types (about 65) keep their names where the meaning
is unchanged, and events that carried `direction` strings carry a heading vector instead.

### 2.11 Module plan

`slice/game-slice.mjs` is 3,347 lines, and its movement, shell, enemy, special-attack, duel and
spawn code all assume an axis or a cell (§1.2 lists the lines). Patching free-angle rules into it in place was considered and rejected: nearly every
function would be rewritten anyway, and one file blocks parallel work. The replacement is a thin
orchestrator plus subsystems, each owned by one issue:

| New module | Replaces |
|---|---|
| `slice/geom.mjs`, `slice/kinematics.mjs` | `movePlayer*`, `clamp*`, corridor assist, `sweepTank`, `moveEnemy` |
| `slice/arena/spec.mjs`, `slice/arena/compile.mjs`, `slice/arena/rules.mjs`, `slice/arenas/` | `slice/stage-layouts.mjs`, `slice/stage-rules.mjs` |
| `slice/ballistics.mjs` | `stepShots`, `shotContact`, `damageTank`, `resolveWallHit`, `stepShotPairs` |
| `slice/world-props.mjs` | wall state in `buildStageState`, `slice/fortify.mjs` |
| `slice/nav.mjs`, `slice/ai/steering.mjs`, `slice/ai/roles.mjs`, `slice/ai/director.mjs` | `slice/enemy-intent.mjs`, `thinkEnemy`, `moveIntentEnemy`, `stepWave` |
| `slice/objectives.mjs`, `slice/upgrades.mjs`, `slice/loadout.mjs` | new |
| `slice/missiles.mjs` (extracted), `slice/bomber-pass.mjs` (kept) | homing-missile code inside `game-slice.mjs` |
| `slice/game-slice.mjs` (rewritten, thin) | itself |

`slice/stakes.mjs`, `slice/campaign.mjs`, `slice/screens.mjs`, `slice/campaign-map.mjs` and
`slice/replay.mjs` keep their roles and are extended; `slice/campaign-snapshot.mjs` gains
version 2 (§6); `slice/sim-harness.mjs` gets free-angle bots.

Until the cutover (F5) v9 keeps running on the existing `slice/game-slice.mjs` and keeps
writing version-1 snapshots. The thin orchestrator is therefore built beside it, as
`slice/arena-slice.mjs`, and F5 moves it into place. The aim rules of §2.7 live in
`slice/fire-control.mjs`, used by the player's turret and by every enemy turret.

## 3. Arenas and the interactive battlefield

### 3.1 The arena data model

A stage is no longer a 13×13 table of tile names. It is an **arena spec**: shapes in metres,
written in code with a few combinators, compiled once into what the sim and the renderer need.
"Procedural" keeps its v9 meaning — built by code, no imported assets — and every arena is
authored by hand.

```js
export const STAGE_01 = arena({
  level: 1,
  name: "集市广场 · Market Plaza",
  biome: "courtyard",
  landmark: "the fountain and the bell tower",
  tacticalIdea: "the plaza is round and has no back wall — keep turning",
  size: { w: 44, h: 40 },
  outline: polygon([[-22, -18], [-6, -20], [14, -19], [22, -8], [20, 14], [0, 20], [-21, 15]]),
  terrain: [
    plateau({ tier: 1, shape: polygon([[10, -19], [22, -8], [21, 0], [12, -4]]) }),
    ramp({ from: 0, to: 1, quad: [[8, -6], [12, -4], [10, -1], [6, -3]] }),
    water({ shape: circle(0, 1, 3.2), depth: "deep" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(0, 1, 9.5, 205, 335) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-6, 9], [-2, 11], [3, 10.5]]) }),
    block({ material: "steel", height: "full", shape: box(-14, 5, 3, 2, 28) }),
  ],
  props: [
    barrel(6.5, -3), barrel(7.4, -2.2), ammoDump(-11, 8),
    tower({ at: [15, -9], falls: [[-1, 0.2], [0, 1]], becomes: "low-cover" }),
  ],
  cover: [canopy(circle(-15, -9, 3.5))],
  markers: {
    start: [0, 14], beacon: [0, 17],
    gates: [gate("north", [2, -19]), gate("west-alley", [-21, -3]), gate("east-stair", [21, -4])],
    perches: [[16, -11]],
    supply: [[0, 7]],
  },
});
```

| Spec part | Holds | Compiles to |
|---|---|---|
| `outline` | one closed polygon, concave allowed | boundary colliders, camera limits, nav mask |
| `terrain` | plateaus (tier 1–2), ramps, water (deep or ford, with a flow vector and an optional name), ravines, surfaces (sand, mud, ice, road) | `heightAt`, tier map, cliff colliders, grip and speed table; a ravine is deep water that never drains |
| `solids` | walls along a polyline or an arc, and blocks (box, circle, polygon); a material (masonry, steel, rock, timber, sandbag) and a height (low or full) | capsule and polygon colliders; masonry walls are cut into chunks about 2 m long, each with its own state |
| `props` | the interactive toys of §3.3 | prop state machines |
| `cover` | concealment volumes (canopy, awning, smoke vent, fog bank) | sight blockers that stop neither tanks nor shells |
| `markers` | start, beacon, gates, perches, supply points, objective points, the convoy path | spawn, objective and AI anchors |

`compileArena(spec)` returns colliders with a spatial hash, the chunk list, the height function,
the 1 m navigation grid with clearance, the markers, a budget report and a `revision` hashed
from the spec. It also returns *view descriptors* (the same shapes, grouped by material) so that
`web/` meshes exactly what the sim collides with and `slice/` still imports nothing from `web/`.

### 3.2 Arena rules

`slice/arena/rules.mjs` succeeds `slice/stage-rules.mjs`: every arena passes every rule, the
allow-list stays empty, a failure names the arena, the rule and the place.

| Rule | Check |
|---|---|
| Reach (kept) | every gate has a tank-wide route to within 3 m of every objective when masonry counts as passable |
| Two approaches (kept) | two routes from the gates to each objective, masonry passable, stay a passage width (2.6 m) apart beyond 6 m of their ends |
| Breach cost (kept) | the fewest masonry chunks a tank digs from a gate plus those its line of fire on the beacon then crosses is 1 on stages 1–2, 1–2 on 3–6, 2–3 on 7–10, never 0 |
| Fair start (kept) | two routes leave 6 m around the start a passage width apart beyond 2 m of it; no gate or perch sees it |
| Asymmetry (kept) | at most 60 % of the nav grid's cells have the blocked value of their left–right mirror cell, and at most 60 % that of their top–bottom mirror cell, except on stage 1 |
| Identity (kept) | `landmark` and `tacticalIdea`; a boss stage also declares its boss gate and an open duel floor of at least 12 m |
| No pocket (new) | every walkable cell can reach the start; nothing can be driven into and not out of |
| Width (new) | wherever the start reaches a gate, perch, supply point or objective point, and a gate an objective point, it does so through cells at least 1.3 m (half of 2.6 m) from every solid |
| High ground has an answer (new) | every raised region has two ramps, or one ramp and a route from a gate to its foot that no walkable cell of the region sees beyond 4 m of the foot and the gates |
| Not a grid (new) | at most half of the total wall length lies within 5° of an axis; the arena has at least one curved run and one diagonal sightline (20°–70° off the axes) of 18 m or more |
| Budget (new) | at most 36 wall runs, 160 chunks, 24 props, 8 concealment volumes, 8 lamps and 3,000 nav cells inside the outline |

Lines of sight and fire follow §2.5: water never blocks them; a cliff blocks unless one end stands
on its upper tier; low cover blocks unless one end stands higher; concealment blocks sight only.
A route moves between the four neighbours of a nav cell and changes tier only on a ramp. The
numbers live in `ARENA_RULES` and `ARENA_BUDGET` of `slice/tuning.mjs`.

*Not a grid* is the rule that keeps the next ten arenas from drifting back into corridors.
*Budget* ties authoring to the frame-time limits of §5.2 before anything is drawn.

### 3.3 Battlefield toys

Every toy is a small state machine in `slice/world-props.mjs` with a view in `web/`; every one
changes the navigation grid's revision, so the enemy reacts to what the player did to the map.

| Toy | Behaviour | What the player does with it |
|---|---|---|
| Masonry wall | chunks: whole → cracked → rubble → cleared, one hit each; rubble is low cover until a further hit clears it | opens a flank where there was none; enemies do the same to the player's cover |
| Fuel barrel | one hit; blast 3.5 m; neighbours go 0.12 s later; leaves fire for 4 s | chain a row; cut a street with fire |
| Ammo dump | two hits; blast 5 m; six cook-off shells in seeded directions that ricochet | punishes whatever shelters beside it |
| Topple (bell tower, chimney, crane, marked tree) | shot at the base, it creaks for 1 s and falls along the authored direction nearest the shot; crushes; becomes cover, a wall or a bridge | drop it on a Heavy; bridge a canal; close an alley |
| Gate and switch | a solid that a shot switch, a pressure plate or a timer opens and closes | choose which route exists |
| Sluice | shot at its wheel, its gate swings shut over 2 s; the channels it drains run dry and the fords it floods turn deep for 20 s, then it refills over 2 s; a tank in water that turns deep drowns | open the mill channel; cut the enemy's ford |
| Bridge | a span with SP; destroyed, it takes what stands on it; a drawbridge toggles | deny a crossing; drop a boss |
| Emplacement | a fixed gun with a 120° arc and an immune front; some can be captured by holding their pad | go round it — or take it |

Each biome adds its signature mechanics, introduced in its first stage and tested in its second:

| Biome | Signature mechanics |
|---|---|
| Courtyard | the bell tower (the first topple); market awnings (concealment that burns away) |
| Desert | sandstorm fronts that cross the arena every 35 s and cut sight to 8 m for both sides; oil pipelines that burn along their length when shot |
| River (the fort, then the forest) | a sluice wheel that drains a channel for 20 s, opening one crossing and closing another, and a current that carries tanks downstream in a ford; canopy and fog that conceal, and marked trees that fall to block a trail or bridge a ravine |
| Citadel (the gate forecourt, then the foundry) | a turntable that turns every hull standing on it: a shot at its drive post (or its own timer) turns the disc a quarter turn in 2.5 s and carries every hull on it while each turret keeps its aim; its low parapets lift as it starts and lie across the other axis as it stops, so the open lane, the routes and the lines of sight swap, one nav revision each way; a crucible channel poured on a visible timer, lethal for 6 s: it warns 3 s ahead, when its cells take the molten route cost so enemies go round, kills every hull in the channel while it pours, then cools; it never cuts sight |
| Siege (the harbour by moonlight, then the siege by fire and alarm) | a tide on a 40 s clock: it ebbs over 3 s, lays the sandbars dry and the low quay at ford depth for 17 s, then floods over 3 s; the passability, the nav revision and the water plane move together, the closing water takes the danger route cost so enemies leave the bars, and a tank still on a bar when it closes drowns; it changes routes, never sight; ring-wall sections that warn 3 s ahead (danger cost on the fall side, the alarm tint pulse), then fall outward on their timer, crush every hull within reach on the fall side, clear their chunks and leave a low rubble slab with a breach at each end, so routes and lines of sight both change |

### 3.4 The ten stages

The day arc, the five biomes, the three boss stages and the ten BGM tracks keep their v9 order;
track N still plays on stage N. Every arena is new.

| # | Name | Biome · hour | Phases | Arena | Teaches |
|---|---|---|---|---|---|
| 1 | 集市广场 · Market Plaza | courtyard · morning | Defend → Hunt one Heavy | a round plaza about a fountain; five streets enter at uneven angles; a bell tower | driving, smart aim, the back-step; a Heavy's front bounces shells — circle the fountain to its stern, or drop the tower on it |
| 2 | 老城弯街 · Crescent Street | courtyard · late morning | Escort → Hold the terrace | a crescent street round a hill block cut by diagonal alleys; a rooftop terrace with a stair ramp at each end | high ground shoots over parapets; Scouts come through the alleys for your stern |
| 3 | 碉堡弧线 · Bunker Arc | desert · hard noon | Breach three bunkers → Defend the pass | two dune terraces; an arc of steel bunkers across a pass; a dry wadi behind them | bank a shell off the pass wall into a bunker's rear door; move under the sandstorm; mortar warnings |
| 4 | 运河大桥 · Canal Bridge | desert · golden hour | Hold the bridgehead → **Boss: the Warden** | a canal crossing the arena on the diagonal; one stone bridge, one ford with a current, one dock crane | making and denying crossings |
| 5 | 河畔星堡 · Star Fort | river · dusk | Breach two bastion batteries → Hold the keep | a star fort with four angled bastions inside a moat; a sluice wheel outside | break the line of sight; drain the moat and go in under the walls |
| 6 | 暮色林地 · Twilight Forest | river · blue hour | Escort → Hunt the Ghost | clearings joined by winding trails; a ravine with one log bridge; a watchtower knoll | concealment works both ways; find a hidden gun by its tracer, its sound and its tracks |
| 7 | 钢铁城门 · Citadel Gate | citadel · overcast evening | Breach two winch houses → **Boss: the Marshal** | a fan-shaped forecourt; a curved colonnade of steel pillars; two raised galleries with ammo hoists | pillars break a missile's sight; fronts are walls — go round |
| 8 | 铸造厂 · Foundry Crossfire | citadel · night | Hold three relays in turn → Hunt the Twin Furnaces | two conveyor lanes crossing on the diagonal; a turntable on the crossing; a crucible channel; catwalks | timing a hazard; using the floor against two Heavies that guard each other's stern |
| 9 | 月下港湾 · Moonlit Harbour | siege · moonlight | Escort to the lighthouse → Hunt the gunboat | piers and causeways at angles round a basin; sandbars at low tide; a drawbridge; two coastal guns | reading a clock in the world; capturing an emplacement |
| 10 | 最后的围城 · The Last Siege | siege · fires and alarms | Defend → Breach two siege batteries → **Boss: the Crown** | two concentric ring walls, already breached, with sections still falling; the beacon tower at the centre | everything at once |

Across the campaign: Defend three times, Escort three, Breach four, Hold four, Hunt four, and
three boss duels. No two neighbouring stages open with the same objective.

### 3.5 Bosses

Each boss is built so that it cannot be beaten head-on and never has to be fought head-on. Phase
breaks, the incoming warning, escorts and the 1.5 s finale keep their v9 structure
(`BOSS_DUEL`, `BOSS_DUELS`); what replaces the cardinal lane attacks is below.

**桥头守卫 · The Warden** (stage 4). A casemate assault gun: no turret, the gun fixed in the bow
with 20° of traverse, a hull that turns at 45°/s, and a dozer blade that makes its whole front
arc fortress-class.
- *Weak points:* the two track units (three side hits stop it for 4 s) and the radiator grille
  on the stern (×2).
- *Attacks:* an aimed heavy shell with a visible aim line, then two in quick succession
  (v9's `guard-shot` and `guard-double`, at any angle). Phase 2 adds a dozer charge along a
  marked line; it flattens cover, and stuns the Warden for 3 s if it ends in the bridge abutment
  or a steel pylon.
- *The arena's answer:* bait the charge onto the bridge and shoot out the span; drop the crane
  on it.

**导弹元帅 · The Marshal** (stage 7). A wide launcher with two missile racks and a radar mast.
- *Weak points:* each rack can be shot off, which halves the volley and is the phase break.
  After every volley the racks stand open for 2 s and take double damage — v9's weak window, now
  a place as well as a moment, because the racks open toward the stern.
- *Attacks:* aimed shot and reposition (v9), then volleys of v9's homing missile. A missile
  guides for 0.75 s and then flies straight, so the colonnade matters: lead a missile into a
  pillar, or back into the Marshal. Phase 2 brings a Scout escort and fire from the gallery.

**城堡王冠 · The Crown** (stage 10). A fortress crawler three tanks wide.
- *Phase 1:* a shield collar covers 240° of it and turns at 25°/s. Four corner turrets can only
  be hit through the 120° gap, so the player circles with the gap or banks a shell off the ring
  wall into it.
- *Phase 2:* the collar drops. The Crown sweeps its rail beam through a full circle — outrun it,
  or stand behind a wall section, which the beam then destroys — and shells the player's
  position.
- *Phase 3:* the core opens on the stern only; an escort arrives and missiles join (F3 cut the
  escort from two units to one, §10.2).

Three smaller set-piece encounters close stages 6, 8 and 9:

- **幽灵 · The Ghost** — a Rail elite that is invisible under canopy until it fires.
- **熔炉双子 · The Twin Furnaces** — two Heavies that keep back to back; the pour or the
  turntable separates them.
- **炮艇 · The Gunboat** — it cannot be shot from the shore; the player captures a coastal gun
  and holds its pad through three salvos while the gunboat shells marked ground.

### 3.6 The enemy roster

The seven v9 units stay, each with the role of §2.8 and an armour class of §2.6. One unit is
added, the **Sapper**, because a battlefield that can be reshaped needs an enemy that reshapes
it. Fixed **emplacements** are arena props, not roster units.

## 4. Progression and replayability

Three layers, each answering one question. Nothing here is a currency, a grind or a purchase.

### 4.1 Inside a stage: field upgrades (战地改装)

*"What do I become in this fight?"* Between phases a supply drop lands at a marked point. Driving
onto it pauses the sim and offers three cards from a seeded draw; the pick lasts until the stage
ends. A stage has one or two drops. Twelve cards to start, in four families:

| Family | Card | Effect |
|---|---|---|
| Firepower | 穿甲弹芯 AP core | every front multiplier improves one class: a Heavy's front takes ×0.5 instead of bouncing |
| | 高爆弹 HE shells | 2 m splash; a masonry chunk breaks in one hit |
| | 双发装填 Double tap | two-round burst; reload +25 % |
| | 跳弹大师 Bank shot | one more bounce; a bounced shell deals ×1.5 |
| Mobility | 强化引擎 Tuned engine | +15 % speed; the back-step runs at full speed |
| | 稳定履带 Wide tracks | ignores grip and slope penalties |
| | 快速炮塔 Fast traverse | +50 % turret speed; reload −15 % |
| Protection | 侧裙装甲 Side skirts | side hits count as frontal |
| | 维修无人机 Repair drone | 1 SP back every 6 s after 4 s without a hit |
| | 应急护盾 Reactive plate | absorbs the first hit after 10 s unhit |
| Battlefield | 地雷 Mines | the ability button also drops a mine; three charges |
| | 爆破专家 Demolition | barrels and dumps the player sets off reach 40 % further and do not hurt the player |

### 4.2 Inside a fight: momentum (势能)

*"Why play boldly?"* v9's chain stays (`slice/stakes.mjs`): a kill within four seconds of the
last raises the multiplier from ×1 to ×5, and a hit on the player resets it. Two additions:

- **Style kills** raise the chain one extra step and are named on screen: 背击 (rear), 跳弹
  (ricochet), 连锁 (chain blast), 高地 (from high ground), 碾压 (crush).
- At ×5 the tank enters **超载 Overdrive** for 6 s: reload −40 %. The chain also charges the
  support ability.

So the score, the ability and the spectacle all reward the same thing: flanking and using the
battlefield.

### 4.3 Across the campaign: loadout

*"How do I want to play?"* Chosen on the stage intro card, unlocked by stars.

| Slot | Choices (unlock) |
|---|---|
| Hull | 先锋 Vanguard — 8 SP, 6.5 m/s (start) · 轻骑 Scout — 6 SP, 8.5 m/s, turret 480°/s (6 stars) · 堡垒 Bastion — 12 SP, 5 m/s, front one armour class higher (14 stars) |
| Gun | 主炮 Cannon (start) · 速射炮 Autocannon — four rounds a second, light damage (4 stars) · 榴弹炮 Howitzer — arcs to the aim point over cover and tiers, splash, slow reload (10 stars) · 磁轨炮 Railgun — 0.8 s charge, pierces masonry and one tank (18 stars) |
| Support | 空袭 Air support and 导弹齐射 Missile strike (both are v9 code, kept) · 工事 Fortify (v9's fortify, generalised from the 3×3 ring to the nearest objective or cover) · 烟幕 Smoke — a concealment volume for 8 s |

v9's two ability pickups become one *support charge* pickup, because the ability is now a
choice. The other six pickups stay, restated for the new model: shield, rapid fire, freeze, extra
life, heavy shell (the next three shells ignore front armour) and beacon ward; one is added,
repair (+3 SP).

### 4.4 After the campaign: mastery, mutators, the Gauntlet

*"Why come back?"*

- **Stars** stay exactly as in v9: clear; clear without losing a life; also beat par.
- **Medals**: three per stage, authored for that arena so that each one teaches a use of its
  toys — "drop the bell tower on a tank", "destroy a bunker with a banked shell", "never be hit
  by the Warden's charge". Thirty in all. Medals unlock mutators and paint schemes.
- **Mutators** (变异), picked on the stage card, each with a score multiplier: 镜像 Mirror (the
  arena is flipped — free, because an arena is data), 精英 Elite (every enemy one armour class
  up), 铁雨 Iron rain (marked shelling at random), 夜战 Blackout (lamps off), 急行 Rush
  (reinforcements 30 % faster).
- **远征 Gauntlet**: all ten arenas in one run on one pool of lives; field upgrades carry from
  stage to stage; the day's seed fixes the upgrade draws and two mutators. Best run is a local
  record.

Deliberately left out: an endless mode (until the Gauntlet shows the demand), online
leaderboards (there is no server), random arena generation (the vision of `docs/design.md` is
ten hand-made places).

## 5. Camera, rendering, controls and audio (`web/`)

### 5.1 Camera

v9 frames the whole 26 m arena from a fixed point. The arena build follows the player through a
battlefield two to three screens across.

| Property | Value | Why |
|---|---|---|
| Type | the same `PerspectiveCamera`, fov 36° | the browser route of the pinned SDK passes position, target, up, fov and clip planes only; orthographic and `zoom` are not wired |
| Yaw | fixed, north up | the stick stays screen-relative for the whole game; nobody loses their bearings on a phone |
| Elevation | 58° (v9: 68°) | shows wall faces, slopes and tank sides; a 2 m wall hides 1.25 m of ground behind it |
| Visible ground | 30 m wide in landscape, 17 m wide in portrait (kept at C2, §9.2). The ground in view measures 21.8 m × 46.4 m on a 440×956 phone and 38.4 m × 23.5 m on a 1280×800 tablet | a tank is drawn about 1.7× as large as in v9 on a phone (55 CSS px, 9.0 mm); on a tablet the same widths draw it at 89 px, and F2 adds a wider class for large screens |
| Follow | the target is the player plus 3 m along the aim and 0.35 s of velocity, on a critically damped spring | the view opens toward what the player is aiming at |
| Zoom | the distance scales 1.0 → 1.15 when four or more threats are near or a boss is active, over 0.8 s | zoom is a dolly, never a lens change |
| Limits | the view rectangle stays inside the arena outline plus a 3 m margin | no view of the void |
| Feedback | `web/camera-feedback.mjs` unchanged: it already offsets position and target together | — |
| Directed shots | a stage-intro flyover from the objective to the player, the boss entrance, a push-in on the last kill; all skippable; none during input | the "3D" moments, at no cost to play |

The solver in `frameView` that keeps HUD rectangles and safe-area insets out of the play view
is reused; it now fits a view window around the target instead of the whole arena. Because the
arena is larger than the screen, the HUD gains off-screen arrows (§5.4), and the player hidden
behind a tall structure keeps v9's gold locator ring.

### 5.2 Rendering within the pinned engine

**The budget.** #126 established that frame time on the proxies is CPU draw encoding: every
mesh in the scene costs, hidden or not; draws track unique materials; the shadow pass draws
every mesh created with `castShadow`. So the budget is counted in meshes, and it is enforced by
an arena rule (§3.2) before anything is drawn.

| Part | v9 | Arena build |
|---|---|---|
| Static world | about one mesh per cell (44–97) plus 10–25 surround meshes | at most 16 merged meshes: ground, cliffs, water, steel, rock, static masonry, timber, backdrop, decor |
| Breakable masonry | one mesh per brick cell | at most three meshes per wall run (whole, cracked, rubble), rebuilt when the run is hit; at most 36 runs |
| Toys | — | one mesh each, at most 24 |
| Tanks | 10–12 meshes each, created and disposed per enemy | four each (hull, turret, two track strips), pooled; seven tanks at most |
| Effects in the scene at once | pooled and parked (`web/fx-park.mjs`) | the same pools and caps |
| **Peak total**, transient effects aside | roughly 150–200, counted from the stage data rather than measured in this run | **at most 220**, on a battlefield four to six times the area |

Two things decide how much headroom exists beyond that, and A3 measures both before any content
is built:

1. **Instancing.** The SDK exports `InstancedMesh` with a browser route, and v9 has never used
   it. If it holds on the pinned engine and in WKWebView (160 instances, four matrices rewritten
   per frame, no `commit-error`), all masonry chunks of an arena become three instanced meshes
   and the run-rebuild scheme is not needed.
2. **Culling.** The engine reports frustum-cull statistics, but whether an off-screen mesh still
   costs draw encoding is unknown. If it does, the static world is split into sectors that are
   parked when far from the view; if it does not, nothing is needed.

**Measured in A3 (#142).** The budget scene (169 meshes as runs, 220 padded, 64 instanced)
held p95 at 6.7 ms worst on the phone proxy and 14.8 ms on the tablet proxy, against v9 stage
1 at 9.2 and 13.5 ms in the same passes. The engine culls on the GPU only: from the arena
centre to a corner, the depth stage drops from 62 to 45 draws, but the shadow pass still draws
all 166 casters and the main pass still encodes 175 bundled draws. Sector parking is not needed
inside the 220-mesh budget. `InstancedMesh` holds in Chromium and in WKWebView (three meshes,
480 instance slots, four matrices a frame, two minutes, no `commit-error`), and it cuts the
shadow pass from 166 to 61 draws, so B6 builds masonry as three instanced meshes per arena (whole,
cracked, rubble). A chunk changes state by moving its matrix between them, and the
run-rebuild scheme is dropped.

**Rules every view module obeys** (each one is a defect v9 already paid for):

- Animate by transform, material and engine-global writes; never rewrite a geometry (#123).
- Every custom geometry carries the WKWebView-safe position / normal / uv / uv2 / index layout
  that `web/fx-cards.test.mjs` pins.
- No `alphaTest` cut-outs (#98); never fade a material to exactly 0 (#95); no `visible` writes
  on a `Group` and children-first removal (#125); idle pool members leave the scene (#126).
- `castShadow` is decided at creation.

**What gets visibly better, and how each is paid for:**

| Leap | Technique | Cost |
|---|---|---|
| Sculpted ground: terraces, ramps, cliffs, banks | one vertex-coloured terrain mesh and one cliff mesh from the compiled arena | two meshes |
| A world larger than the screen | the follow camera; the shadow frustum (±17 m, 1024 map, as today) re-centred on the view in whole-texel steps with `set_shadow_target` | none |
| Tanks that aim and ride | the turret node is driven; recoil, pitch and roll on slopes, suspension kick — all transforms | fewer meshes than v9 |
| Things fall, burn and stay | topple animations by transform; fire patches as pooled cards with a light pulse; rubble and wrecks as today's scars | pool members |
| Water with a level | the water surface is one mesh moved on its vertical axis for the tide and the sluice | one transform |
| Light as a mechanic | up to eight authored lamps per arena, the four nearest the view live, cross-faded; the pour's glow and fire patches use the three pulse slots | the same eight lights |
| Weather and alarm | sandstorm and fog as animated `set_fog_density` and `set_fog_color`; the siege alarm as a tint pulse | engine-global writes |

Depth of field, ambient occlusion and the engine's particle emitters exist as raw engine calls
but have never run in this project; they are not part of the plan. The intro flyover may try
depth of field in F2 and keep it only if the proxies hold.

The quality presets of `web/quality.mjs` stay as they are.

### 5.3 Controls

| Device | Move | Aim | Fire | Ability · support |
|---|---|---|---|---|
| Touch | the floating left stick of #133, now passing its full 360° vector (dead zone 0.16, full speed at the ring) | the right half of the screen: a tap fires at the smart-aim target; a drag sets a manual aim direction from where the thumb landed | a tap, or at the reload rate for as long as the thumb stays down, dragging or not (kept at C2, §9.2) | two buttons in an arc above the right thumb |
| Mouse and keyboard | WASD or arrows, eight directions, eased | the pointer, projected onto the ground | left button; Space fires with smart aim, so the keyboard alone still plays | right button or Shift · Q |
| Gamepad | left stick | right stick; released, smart aim takes over | right trigger | left trigger · a face button |

- The fire and special buttons of v9 fire once per tap; holding now repeats at the reload rate.
- Menus, pause, the upgrade pick and the loadout card work on every device, as v9's screens do.
- The full-screen lockdown is unchanged: `web/event-guards.mjs` and the `touch-action`,
  `user-select` and callout rules stay; the aim pad captures its pointer as the stick does.
- Touch controls still appear only for a coarse pointer or after the first touch.

### 5.4 HUD and screens

The constant top band stays. Added: structure pips; a reload ring on the fire button and at the
reticle; an aim line that shortens where the shell would stop; up to eight off-screen arrows
(threats red, the objective gold, pickups white), replacing v9's north / west / east threat
edges; an objective banner with phase progress; momentum and style-kill callouts; a world-clock
slot for the tide and the pour. The stage intro card gains the loadout; the results screen gains
medals; the campaign map repaints its thumbnails from arena view descriptors and shows stars and
medals. All text stays Chinese, icons first.

### 5.5 Audio

- **Music.** The ten gapless tracks and their mapping are untouched (`web/bgm.mjs`): stage N
  plays `web/audio/bgm/stage-NN.mp3`.
- **New synthesised cues**, in `web/audio.mjs`'s existing table: turret servo, reload click,
  ricochet ping (pitched by remaining speed), style-kill stings, masonry collapse, barrel and
  dump blasts, topple creak and crash, gate, bridge break, tide bell, pour hiss, sandstorm,
  supply drop, upgrade picked, Overdrive.
- **Placement.** Cues gain a stereo pan and a level by their position relative to the view
  centre — v9 has none. With enemies off screen, sound is the second way to know where they are.
- **Engine hum** already follows speed (`web/main.js:1333`); it gains a turn component.
- The eight-voice cap, priorities, ducking and unlock-on-gesture stay as they are.

## 6. Saves and records

The two rules of `docs/save-format.md` already cover this change; nothing new is invented.

- **Snapshot.** The arena build must store what a version-1 reader would reject (heading
  vectors, chunk ids, an arena revision), so `SNAPSHOT_VERSION` rises to 2 — the case rule one
  names. The version-2 reader still reads version 1.
- **A version-1 mid-stage save** has valid content for a stage whose content changed. Rule two
  applies as written: the campaign resumes at the start of that same stage with the saved score
  and lives, and Continue says 「从本关开头」. The ten committed v1 fixtures become the test of
  this.
- **Records** (recommended option A of Owner decision 6). A new key,
  `3dbattlecity:records:v2`, is seeded once from `3dbattlecity:records:v1`: `unlockedThrough`
  and each stage's `stars` carry over; `bestScore` and `bestTime` start empty because scoring
  and par change; the teaching flags restart because the hints are new. The v1 key is left
  untouched. Version 2 adds `medals` per stage, the chosen `loadout` and the Gauntlet's best
  run. Unlocks are derived from stars and medals, never stored.
- **Storage keys keep their prefix** whatever the Owner decides about the name, so no player
  loses a save to a rename.

## 7. Delivery DAG

Forty-three child issues in six waves: forty-one at adoption and two added at the gate (D14 and
F7, §9.4). The arena build grows beside v9 on its own entry page
(`web/arena.html`); `web/index.html` keeps shipping v9 until the cutover issue (Owner
decision 8). The Owner adopted this blueprint on 2026-12-09; the issue list of #138 is the
current state of every node below.

**Filing rule:** waves 0–2 (16 issues) were filed on adoption. Waves 3–5 are filed by the
gate issue C2, adjusted to what the vertical slice proved. Twenty-five issues written before the
first playable would be rewritten after it. The tables of waves 3–5 below carry the
adjustments of §9.4. C2 filed them on 2026-12-10, when the Owner waived the hands-on pass and
directed the project to proceed (#154).

```mermaid
flowchart LR
  subgraph W0[Wave 0 · foundations]
    A1[A1 kinematics] ; A2[A2 arena model] ; A5[A5 input]
    A2 --> A3[A3 render spike] ; A2 --> A4[A4 navigation]
  end
  subgraph W1[Wave 1 · combat core]
    B1[B1 shells + armour] --> B2[B2 toys] ; B1 --> B3[B3 enemy AI]
    B1 --> B4[B4 specials] ; B1 --> B8[B8 upgrades] ; B2 --> B8
    B5[B5 tank view] ; B6[B6 world view] ; B7[B7 HUD]
  end
  subgraph W2[Wave 2 · vertical slice]
    C0[C0 objectives + director] --> C1[C1 stage 1] --> C2{{C2 Owner gate}}
  end
  subgraph W3[Wave 3 · content]
    D0[D0 objectives 2] ; DK[D1–D5 biome kits] --> DS[D6–D10 stages] --> DB[D11–D13 bosses]
    DR[D14 stage registry] --> DS
  end
  subgraph W4[Wave 4 · progression]
    E1[E1 loadouts] --> E2[E2 medals + mutators] --> E5[E5 Gauntlet] ; E3[E3 saves] ; E4[E4 teaching]
  end
  subgraph W5[Wave 5 · finish]
    F3[F3 balance] --> F4[F4 verification] --> F5[F5 cutover] --> F6{{F6 Owner sign-off}}
  end
  A1 --> B1 ; A4 --> B2 ; A4 --> B3 ; A3 --> B5 ; A3 --> B6 ; A5 --> B7 ; B2 --> B6
  B3 --> C0 ; B4 --> C0 ; B8 --> C0 ; B5 --> C1 ; B6 --> C1 ; B7 --> C1
  C2 --> W3 ; C2 --> W4 ; DS --> F3 ; E1 --> F3 ; W4 --> F4
```

Seat classes follow the filing rule of the Workflow reference: Elite for cross-component work
and hard trade-offs, Implementer where the deliverable, scope and check are stated, Worker for
one bounded task, Expert for the two Owner gates. Every issue also runs
`node --test slice/*.test.mjs web/*.test.mjs` green and leaves `web/index.html` (v9) untouched
until F5.

### Wave 0 — foundations

**A1 · Free-angle kinematics kernel** — Elite · depends on: none
- In: `slice/geom.mjs`, `slice/kinematics.mjs`, `slice/tuning.mjs` and tests: the drive model
  (§2.3), circle sliding against circles, capsules and convex polygons (§2.4), tank-against-tank
  separation, tiers, ramps and surface grip read from the compiled-arena shape of the appendix,
  the fixed step.
- Out: authoring and compiling arenas, shells, AI.
- Done when a test file proves: (1) 10,000 seeded steps against mixed shapes leave no
  penetration above 1e-6 m; (2) a tank driven at 30° into a straight wall keeps at least 90 % of
  its tangential speed; (3) a 180° turn and a run from rest to top speed take the table's time
  within one step; (4) the same seed and action stream give the same state hash twice;
  (5) six tanks in a 6 m pen end 500 steps with every pair separated; (6) a stick held 180° off
  the heading reverses without turning for the grace time and then turns; (7) on a hand-built
  two-tier world a tank changes tier only on the ramp and is stopped by the cliff from both
  sides.

**A2 · Arena spec, compiler and rules** — Elite · depends on: none
- In: `slice/arena/spec.mjs`, `slice/arena/compile.mjs`, `slice/arena/rules.mjs` and
  `slice/arenas/proving-ground.mjs`, a test arena that uses every spec part (a terrace with two
  ramps, deep water and a ford, a curved masonry wall, steel, low cover, a marker for each toy);
  view descriptors; the revision hash.
- Out: flow fields (A4), toy behaviour (B2), meshes (A3).
- Done when: the proving ground passes every rule of §3.2 with an empty allow-list; each rule
  has a failing fixture that it names correctly; compiling twice is deep-equal and takes under
  50 ms in Node; `heightAt` is continuous across every ramp edge; the budget report equals a
  hand count.

**A3 · Render spike: follow camera, terrain, one free-angle tank** — Elite · depends on: A2
- In: `web/arena.html` (since C1 `web/arena-bench.html`) and `web/arena/`: merged static
  meshes per material from the view descriptors; the follow camera (§5.1); a shadow frustum
  that follows it; one tank at any heading with an independent turret; the fixed-step loop
  with interpolation; a mesh and draw-call readout.
- Out: destruction, toys, HUD, enemies.
- Done when, on the two proxy profiles of #126 with the budget scene of §5.2: p95 frame time is
  at most 16.7 ms (phone) and 33 ms (tablet) over three interleaved passes; the report gives
  draws per pass with the camera at the arena centre and at a corner — which answers whether the
  pinned engine culls what is off screen — and says whether sector parking is needed; the
  report says whether `InstancedMesh` holds in Chromium and in WKWebView (160 instances, four
  matrices rewritten per frame) and so which masonry technique B6 uses; no `commit-error`;
  captures at 1280×720 and 440×956.

**A4 · Navigation grid, flow fields and paths** — Elite · depends on: A2
- In: `slice/nav.mjs`: heap-based flow fields with breach cost and tiers; A\* with
  string-pulling; the line-of-sight query (solids, cliffs, concealment, the tier rule);
  invalidation by world revision, with the refresh of the nav cells a changed chunk, prop or
  bridge touches (through the rasteriser A2 exports).
- Done when: no field direction points into a blocked cell; no route crosses a cell whose
  clearance is below the tank radius; removing a masonry chunk changes the route after one
  rebuild; a 3,000-cell field builds in under 2 ms in Node (median of 100); line of sight is
  symmetric on one tier.

**A5 · 360° input: twin-zone touch, mouse, keyboard, gamepad** — Implementer · depends on: none
- In: `web/arena/input.mjs`, producing the quantised action of §2.2, beside the untouched
  `web/input.mjs`; the controls of §5.3; the existing lockdown of `web/event-guards.mjs`.
- Done when: unit tests cover mapping, dead zone and quantisation; a headless-Chromium check
  with real `Input.dispatchTouchEvent` (the #133 method) holds move, aim and fire with two
  thumbs at once with no selection, callout or scroll; portrait and landscape layouts are
  captured.

### Wave 1 — combat core

**B1 · Shells, armour facing, ricochet, splash** — Elite · depends on: A1, A2
- In: `slice/ballistics.mjs` (§2.5, §2.6).
- Done when tests prove: the facing class on both sides of each arc boundary; a shell that
  bounces off a Heavy's front stays live and can destroy a tank behind the shooter; steel
  bounces beyond 60° and bursts inside it; low cover stops a same-tier shell and passes one of
  higher origin; a cliff stops a shell from below; a full-height wall stops splash; 10,000
  seeded shells at 30 m/s never tunnel a 0.5 m wall; two opposing shells cancel.

**B2 · Destructible walls and battlefield toys** — Elite · depends on: A2, A4, B1
- In: `slice/world-props.mjs`: chunk states and rubble, barrel, ammo dump with cook-off, fire
  patches, topple, gate and switch, bridge, emplacement; the world-revision bump.
- Done when: each toy's state machine is tested; five chained barrels finish in 0.48 s within a
  step; a toppled tower crushes a tank in its footprint and afterwards collides and routes as
  its `becomes` shape; a destroyed bridge removes the route; cook-off repeats under one seed.

**B3 · Enemy AI: perception, steering, roles, tokens** — Elite · depends on: A1, A4, B1
- In: `slice/ai/steering.mjs`, `slice/ai/roles.mjs`, the stall ladder (§2.8);
  `slice/fire-control.mjs`, the aim rules of §2.7 for the player and for enemy turrets;
  free-angle idle, defender and hunter bots in `slice/sim-harness.mjs`.
- Done when, over 200 seeds on the proving ground with six enemies: no enemy is stalled for
  more than 4 s, leaves the outline or overlaps another tank; the token caps hold on every step;
  against the idle bot a Flanker reaches the player's rear arc within 20 s in at least 70 % of
  seeds; a Bulwark keeps its front within 25° of its threat for at least 80 % of its engaged
  time. And tests prove: a smart-aim shot hits a target crossing at constant speed at 6, 12
  and 18 m; the lock does not change between two targets whose scores differ by less than
  15 %; held fire waits until the barrel is within 4° of the solution.

**B4 · Specials, missiles, air support and pickups in the new space** — Implementer · depends on: B1
- In: the mortar at any point with a minimum range; the rail beam at any angle with its
  telegraph, piercing masonry; `slice/missiles.mjs` extracted and bound to arena solids (a
  missile bursts on a full-height one and, as every arcing weapon, ignores low cover and
  tiers); the bomber pass along any authored approach; pickups by circle overlap; the support
  charge.
- Done when: the world-space tests of `homing-missile`, `bomber-pass`, `special-attacks` and
  `bonus-effects` pass against arena fixtures; a beam at 37° hits exactly what a ray at 37° hits.

**B5 · Tank view v2** — Implementer · depends on: A3
- In: any heading, independent turret, recoil, pitch and roll from `heightAt`, suspension kick;
  four meshes per regular tank; pooled enemy views; the eight roster units and three player
  hulls.
- Done when: tests assert the mesh count per unit; a parked view adds no draw; hull and turret
  follow the interpolated sim state; captures of every unit at 0°, 37° and 90°; the 30-luma
  actor-against-ground rule of #124 holds on the proving ground.

**B6 · World view v2: walls that break, toys that move** — Implementer · depends on: A3, B2
- In: masonry runs that split on damage (§5.2), rubble, every toy's view (transform and
  material animation only), the water plane with a level, and `web/destruction-fx.mjs`,
  `web/shell-fx.mjs`, `web/combat-fx.mjs`, `web/battle-scars.mjs` re-pointed at heading vectors
  and chunk ids.
- Done when: after N breaches the scene holds exactly the predicted mesh count; the #123 guard
  proves no geometry is rewritten at run time; a three-minute destruction soak logs no
  `commit-error`; before and after captures.

**B7 · HUD v2** — Implementer · depends on: A5
- In: SP pips, reload ring, aim line, up to eight off-screen threat arrows, objective banner and
  markers, phase progress, momentum and style-kill callouts, ability and support buttons, a
  world-clock slot (tide, pour); the constant top band stays.
- Done when: contract tests pass; the HUD never enters the camera's protected rectangle; captures
  at 440×956 with safe-area insets are legible.

**B8 · Field upgrades and momentum** — Implementer · depends on: B1, B2
- In: `slice/upgrades.mjs` with the twelve cards, the supply drop and pick state, style kills
  and Overdrive in `slice/stakes.mjs`, the pick screen.
- Done when: every card's effect is tested; the offer repeats under one seed; a replay that
  contains a pick ends on the same hash; the pick works by touch, mouse, keyboard and gamepad.

### Wave 2 — the vertical slice

**C0 · Objectives, director and the new orchestrator** — Elite · depends on: B1, B2, B3, B4, B8
- In: `slice/objectives.mjs` (Defend and Hunt), `slice/ai/director.mjs`, the thin orchestrator
  `slice/arena-slice.mjs` with the step order of §2.10, lives and respawn, snapshot version 2
  for an arena stage beside the unchanged version-1 writer, `slice/replay.mjs` on the quantised
  action stream, `runSeedSet` for arenas.
- Done when: a scripted two-phase stage runs headless to both outcomes; save → hydrate →
  continue equals the uninterrupted run at 20 random cut points; a replay ends on the recorded
  hash; the 50-seed bot table prints.

**C1 · Stage 1 end to end: Market Plaza** — Elite · depends on: A5, B5, B6, B7, C0
- In: `slice/arenas/stage-01.mjs` and its encounter; the courtyard look; intro → play → supply
  pick → results in `web/arena.html`; teaching beats for driving, aiming, the back-step and
  armour facing; track 1 and the existing cues for every event that keeps its v9 name.
- Done when: the arena passes every rule; over 50 seeds the idle bot loses and the defender bot
  clears at least 80 %; the 200-seed stall sweep of §2.8 passes; the real-input play-pass driver
  of #114 clears the stage by touch and by keyboard and mouse; p95 holds the budget through the
  heaviest beat; no `commit-error`; a capture set.

**C2 · Vertical-slice gate** — Expert · depends on: C1 · accepted by: the Owner
- In: verification on both proxies and in the WKWebView harness; a table of the drive and aim
  values tried and kept; what the slice proved and what it changes in this blueprint; the Owner
  plays stage 1, answers go, adjust or stop, and chooses the game's name (Owner decision 7); on
  go, waves 3–5 are filed.
- Done when: the Owner's answer is recorded on the issue.
- Result (2026-12-10): stage 1 passed the gate's verification (§9.1). The Owner waived the
  hands-on pass and directed the project to proceed (#154); waves 3–5 were filed the same day.
  The Owner accepted the gate's result (decision `i154-owner-accept-r4`) without writing a
  name, so the game's name is the first candidate, 钢铁罗盘 · Steel Compass (§0, item 7).

### Wave 3 — content (after the gate)

| ID | Title | Class | Depends on | Done when |
|---|---|---|---|---|
| D0 | Objectives: Escort, Breach, Hold; the medal evaluator | Implementer | C0 | each state machine tested to both outcomes; the convoy follows its path and waits for a blocked road; HUD markers; a bot policy per objective; one evaluator decides a medal condition from the event log and the final state, with stage 1's three conditions as the model |
| D1 | Courtyard kit: terrain skin, props, awnings; the beacon, start pad and gate markers | Implementer | B6, C0 | the two signature mechanics tested in `slice/` and captured in `web/`; theme lamps chosen four-nearest of up to eight; biome contact sheet differs from its neighbour by the 12-luma or 20°-hue rule of `docs/design.md`; the beacon, the start pad and the gate markers have their final procedural models, shared by every biome (stage 1 draws discs and a plain post) |
| D2 | Desert kit: sandstorm fronts, pipelines | Implementer | B6, C0 | as D1 |
| D3 | River kit: sluice and current; canopy, fog, felled trees | Elite | B6, C0 | as D1; a drained channel changes routes and water level together |
| D4 | Citadel kit: turntable, crucible pour | Elite | B6, C0 | as D1; a hull on the turntable turns in the sim and on screen alike |
| D5 | Siege kit: tide, collapsing ring walls | Elite | B6, C0 | as D1; the tide changes passability, routes and the water plane on one clock |
| D6 | Stage 2: Crescent Street | Implementer | D0, D1, D14 | arena rules pass; the arena has a terrace with two ramps, the first played stage with tiers, and a capture shows a shot over low cover from the upper tier; 50-seed table and 200-seed stall sweep; the defender bot's median clear time is at least half the stage's par (§9.4); three medal conditions evaluated in `slice/`; the real-input driver clears it by touch and by keyboard; captures |
| D7 | Stages 3–4: Bunker Arc, Canal Bridge | Implementer | D0, D2, D14 | as D6, without the terrace clause |
| D8 | Stages 5–6: Star Fort, Twilight Forest (with the Ghost) | Implementer | D0, D3, D14 | as D7 |
| D9 | Stages 7–8: Citadel Gate, Foundry Crossfire (with the Twin Furnaces) | Implementer | D0, D4, D14 | as D7 |
| D10 | Stages 9–10: Moonlit Harbour (with the Gunboat), The Last Siege | Implementer | D0, D5, D14 | as D7 |
| D11 | Boss: the Warden | Elite | D7 | 50-seed duel table: the hunter bot wins at least 60 %, the idle bot loses, and a bot that never leaves the boss's front arc cannot win; phase events in order; captures |
| D12 | Boss: the Marshal | Elite | D9 | as D11 |
| D13 | Boss: the Crown | Elite | D10 | as D11 |
| D14 | Stage registry and stage-to-stage flow | Implementer | C1 | `web/arena.html` loads stage N from one registry in `slice/arenas/` in place of the stage-1 import of `web/arena/game.mjs`; the results screen offers the next stage and game over offers a retry; an unknown stage is refused with a message; the real-input driver takes the stage |

### Wave 4 — progression (after the gate, beside wave 3)

| ID | Title | Class | Depends on | Done when |
|---|---|---|---|---|
| E1 | Loadouts and records v2 | Implementer | C0 | three hulls, four guns and four supports tested; unlock thresholds read from one table; the loadout is chosen on the intro card; records migrate by §6 |
| E2 | Medals, mutators, campaign map and results v2 | Implementer | E1, D6–D10 | thirty medal conditions evaluated in `slice/`; Mirror passes the arena rules on all ten arenas; the map shows stars and medals |
| E3 | Save migration and version-2 fixtures | Implementer | C0, D6–D10 | every v1 fixture loads by the rule of §6; a committed v2 fixture per stage hydrates; `docs/save-format.md` states the rule |
| E4 | Teaching v2: first-encounter callouts | Worker | D6–D10 | one callout per new unit, toy and biome mechanic, each shown once (the `web/teaching.mjs` pattern) |
| E5 | The Gauntlet | Implementer | E2 | a seeded ten-stage run carries upgrades and lives; the same day's seed gives the same draws; the best run is recorded |

### Wave 5 — finish

| ID | Title | Class | Depends on | Done when |
|---|---|---|---|---|
| F1 | Audio pass (§5.5) | Implementer | C1 | every new event has a sound; the #130 audibility check passes; BGM mapping and gapless loop unchanged |
| F2 | Camera direction: intro flyover, boss entrance, last-kill push; the large-screen view | Implementer | C1 | each shot is skippable, ends on the play framing and never moves the camera during input; a viewport whose short side is at least 600 CSS px gets a wider ground view, starting from the 38 m landscape and 25 m portrait measured at C2 (§9.2), with the shadow frustum sized to the ground in view; both proxies hold |
| F3 | Balance and pacing of the ten stages | Elite | D6–D13, E1, F7 | the 50-seed table per stage and per boss sits in the target bands; par and medal thresholds set from it, with pars rising from stage 1 to stage 10 and the defender bot's median clear time at least half the par on every stage (§9.4); the first-stage difficulty set from the bot table and a real-input pass; what a fallen tower does to a tank it cannot crush is decided (§9.1); a human or real-input pass per stage |
| F4 | Integrated verification and capture book v2 | Elite | F3, E2–E5, F1, F2 | both proxies within budget on all ten stages; WKWebView harness clean; no `commit-error`; every stage cleared by the real-input driver; the page plays from a nested path; the capture book |
| F5 | Cutover | Implementer | F4 | `web/index.html` is the arena build and loads by relative URL as `web/arena.html` does (§9.1); the name the Owner chose at C2 is on the page title, the menu and the READMEs; the grid modules, their tests and v1-only fixtures of §1.4 are deleted; `AGENTS.md` layout, `web/README.md` and `docs/design.md` describe the shipped game; `web/docs-paths.test.mjs` passes |
| F6 | Full-game UAT and release sign-off | Expert | F5 | accepted by the Owner |
| F7 | Enemy shot telegraph on screen | Implementer | C1 | every `barrel-glint` event shows on the firing tank for `FIRE.glint` seconds and pulses that enemy's off-screen arrow; it is drawn from the existing effect pools and adds no mesh to the idle scene; captures at 440×956; both proxies hold |

### Critical path and width

A2 → A4 → B3 → C0 → C1 → **C2** → kits → stages → bosses → F3 → F4 → F5 → **F6**.

Width follows the seats the Owner has granted, not this plan. On 2026-12-10 the project holds
one Elite seat, three Implementer seats, two Expert seats and four Worker seats. The six Elite
issues of wave 3 (D3, D4, D5, D11, D12, D13) therefore run one after another, and waves 3 and 4
together peak at about five seats: one Elite, three Implementer and one Worker.

## 8. Risks, limits and open points

| Risk | Evidence | Answer in this plan |
|---|---|---|
| Frame time | v9 already sits at the proxy budget (#115, #126); the arena is four to six times larger | the mesh budget as an arena rule; A3 measures instancing and culling before content exists; C1 and F4 re-measure |
| Touch feel of 360° drive and aim | new to this game | smart aim as the floor; A5's real-touch check; the real-touch driver clears the slice at C2 and every stage at F4. The Owner waived the hands-on playtest of the slice on 2026-12-10 (#154); the gate passed on automated verification and decision `i154-owner-accept-r4` |
| Stuck or jammed enemies | #120; a 20-seed sweep missed it | circles, soft separation, the stall ladder, a 200-seed no-stall invariant per arena |
| Readability with a moving camera | v9's rule: actors clear the ground by 30 luma (#124) | the rule and its harness carry over; off-screen arrows; stereo placement |
| Scope | 41 issues | one gate after 16; waves 3–5 are filed after it |
| Pinned-SDK surprises | #95, #98, #118, #123, #125 each cost a run | the view rules of §5.2; nothing in the plan depends on an SDK feature v9 has not already shipped, except instancing, which is measured first and has a fallback |

**Limits stated plainly.**

- Tiers are 2.5D. Two walkable surfaces never overlap; a bridge crosses water, not a road.
  Drive-under decks are not planned, and ledge drops are not worth an issue: no played terrace
  traps a tank (Owner decision 3, option C; §9.3, §10.6).
- Bit-exact replay holds per JS engine, as today.
- The numbers in §2 and §4 are starting values. They are written down so that the first
  implementation and its tests agree; F3 sets the shipped values from the bot tables and a play
  pass.
- Formal verification was considered and not used: the design changes no shared state machine,
  writer or protocol; it is deterministic local calculation covered by seeded tests.

**Open points this design left to the gate (C2):** the final drive values (turn rate,
back-step grace); whether the aim pad fires on release or while held; the visible-ground width
per device class. Instancing or run-rebuild for masonry was answered by A3 (§5.2). C2 settled
all of them; the values tried and kept are in §9.2, and the verdict on option C of Owner
decision 3 is in §9.3.

## 9. What the vertical slice proved (C2, #154)

The gate ran on `main` @ `f46365c` (C1, #153) and on its own candidate, which adds one drive
rule (§9.2). The verification report on #154 carries every number below with the command that
reproduces it; the evidence files are under `.kaola/qa/issue-154/`.

### 9.1 Verification

| Check | Result on the candidate |
|---|---|
| Tests | `node --test slice/*.test.mjs web/*.test.mjs`: 1195 of 1195 pass |
| Stage 1, 50 seeds per bot | idle 0/50; defender 45/50 with a median clear of 49.5 s and two of three lives lost at the median; hunter 7/50 |
| Stall sweeps, 200 seeds | no enemy stalled past 4 s (worst 1.92 s under the director, 3.13 s with six enemies) and none left the outline |
| Frame time, three interleaved passes | phone proxy p95 7.0–9.1 ms against 16.7, worst 5 s window 12.4 ms; tablet proxy p95 12.4–14.5 ms against 33.3, worst window 22.2 ms |
| Scene | at most 124 meshes against 220 and 7 lights against 8; no `commit-error` and no tick error in any run |
| Real input | touch clears 7 of 8 seeds (median 52.3 s) and keyboard 8 of 8 (median 43.1 s), through real `Input.dispatchTouchEvent` and key events |
| WKWebView | stage 1 cleared by touch at 440×956 and at 1280×800 on WebGPU: no `commit-error`, no tick error, at most 97 meshes, frames at the display's 60 Hz |
| Static hosting | the page plays by touch and by keyboard from a nested path (`…/web/arena.html` beside `…/slice/`), with no request to the server root |
| Capture set | intro, defend, supply pick, a ricochet off the Heavy, the fallen tower, hunt and results, at 1280×720 and at 440×956 |

What the slice proved:

- **The budget holds with room.** A full fight on stage 1 uses about half the mesh budget and
  about half the frame budget on both proxies. The 220-mesh rule and the eight-light rule stay
  as they are for waves 3–5.
- **Free-angle play works by touch.** The defender bot's decisions, sent through real touch
  events with the stick and the fire thumb down together, clear 7 of 8 seeds; through key
  events they clear 8 of 8.
- **The enemy model holds.** No stall, no exit and no jam in 200 seeds, on the arena that the
  first stage ships.

What the gate found and fixed:

- **The back-step did not keep the front toward the enemy** (§9.2).
- **The touch driver released the wrong finger.** The driver of #153 ended a touch by listing
  the points that stay down. Chromium's `Input.dispatchTouchEvent` releases the points it
  lists, so whenever the fire thumb came up the stick was lifted in its place. On the proxies
  that driver cleared 1 of 6 touch runs of C1's build, in 82–270 s. The gate's driver releases
  each finger by itself and sends a two-finger move twice: the applied stick then stays within
  5° of the wanted one on average, and 5 of 6 touch runs on the proxies clear in 47–70 s. The
  game's input was never at fault. F4 and the stage issues use the gate's driver
  (`.kaola/qa/issue-154/harness/play2.mjs`).
- **The page loaded only from the server root.** `web/arena.html` named its import map and its
  entry script from the root, while its stylesheets and the 76 modules it loads were already
  relative. The four URLs are relative now and a test pins the whole graph, so the page loads
  from any path that keeps `web/` and `slice/` side by side, which a static host needs.

What the slice showed missing, each owned by an issue of §9.4:

- **The barrel glint is not drawn.** `barrel-glint` fires 0.3 s before every enemy shot, but
  no view shows it and it is silent, so the warning of §2.8 never reaches the player. On a
  phone 40 % of the hits on the player come from a shooter that was off screen when it fired.
- **The arena build knows one stage.** `web/arena/game.mjs` imports stage 1; there is no stage
  registry and no next-stage flow.
- **Tiers are unproven in play.** Stage 1 was built flat. Terraces, ramps and the shot over low
  cover are tested in `slice/` and drawn on the bench page, and first played in stage 2.
- **A stage is short.** With a roster of 16 enemies, about v9's count, the defender bot clears
  stage 1 in a median of 49.5 s and real-input runs take 39–68 s, against the three to five
  minutes of the Owner page. The stage's own par is 120 s.
- **The first stage is hard for a first stage.** The winning defender bot loses two of its
  three lives at the median and loses the stage in 5 of 50 seeds.
- **The beacon, the start pad and the gate markers are placeholders**: discs and a plain post.
- **Large screens waste their size.** At the phone's widths a tablet draws the tank at 89 CSS
  px against the phone's 55 and shows no more of the field (§9.2).
- **A tank that cannot be crushed is thrown.** The fallen tower pushes a shielded tank out of
  its footprint by up to 1 m in one step. One seed in 800 shows it as a 0.16 m overlap for one
  step (the sweep's player is invincible); nothing jams.

### 9.2 Values tried and kept

| Open point | Tried | Measured | Kept |
|---|---|---|---|
| Turn rate, Vanguard | 180, 230, 280, 340°/s | a 180° reversal from rest reaches 3 m in 1.32, 1.18, 1.12, 1.05 s; a 90° turn in 0.72, 0.67, 0.65, 0.63 s | 230°/s. A faster hull gains at most 0.13 s and makes showing a flank cheap, which is what the armour rule charges for |
| Back-step grace | 0.25, 0.45, 0.7, 1.0, 1.5 s | reversed before the turn: 0.90, 1.74, 2.80, 4.07, 6.18 m; rear hits in 100 seeded 3 s retreats from an enemy inside 12 m: 24, 24, 13, 32, 8 | 0.45 s. No value keeps the front toward the enemy: a short grace turns the stern to it, a long one reverses for metres when no enemy is near |
| Back-step hold, a new rule | none; the nearest enemy in sight ahead within 10, 14, 18, 26, 30 m | the same 100 retreats: rear hits 24, 24, 2, 1, 0, 0; SP lost 122, 122, 79, 76, 58, 58; deaths 13, 13, 0, 0, 0, 0 | the reverse is held while the nearest enemy in sight and in gun range (`FIRE.range`) is inside the hull's front arc (`ARMOUR.frontArc`). The 50-seed table moves from 44/50 to 45/50 for the defender bot |
| Aim pad | fires while held; fires on release | taps that fire a shell: 197 of 212 and 211 of 226, 93 % in both; a held thumb fires 1.17 shells a second with no tapping, on release every shell costs a tap | fires while held. `fireMode: "release"` stays an option of `web/arena/input.mjs` |
| Ground width, phone | portrait 15, 17, 19, 21 m; landscape 26, 30, 34 m | the tank is drawn at 62, 55, 50, 46 and 75, 66, 58 CSS px; hits from a shooter off screen when it fired: 44, 40, 35, 33 % and 50, 46, 44 % | 17 m and 30 m: 55 px is the 1.7× of Owner decision 2, and a wider view buys little |
| Ground width, tablet and desktop | landscape 30, 34, 38 m; portrait 17, 21, 25 m | the tank at 89, 79, 71 and 99, 81, 68 CSS px; off-screen hits 34, 30, 13 % and 40, 29, 15 % | 30 m and 17 m at the gate. 38 m and 25 m are the starting values of a large-screen class in F2: the 34 m shadow frustum covers neither, so the class comes with a frustum sized to the view |
| Masonry | instancing or run-rebuild | A3 (§5.2) | three instanced meshes per arena, as B6 built them |

### 9.3 Option C of Owner decision 3

Not worth an issue now.

- **Decks to drive under: no.** A deck puts two walkable surfaces over one point. `tierAt` and
  `heightAt` return one value per point and the navigation grid stores one tier per cell, so a
  deck adds a layer to kinematics, navigation, line of sight, shells, the arena rules and the
  mesher. The 58° camera also hides whatever drives under it.
- **Ledge drops: not yet.** A drop is smaller: a cliff edge that stops tanks from one side only
  and a one-way navigation link. But no terrace has been played. D6 plays the first one, and F3
  reopens ledge drops only if its tables show terraces trapping tanks. F3 found none (§10.6):
  ledge drops are not worth an issue.

### 9.4 What changes in waves 3–5

The tables of §7 carry these changes.

| Change | Where | Why |
|---|---|---|
| New issue: the stage registry and stage-to-stage flow | D14; D6–D10 depend on it | the arena build knows one stage |
| New issue: the enemy shot telegraph on screen | F7 | the barrel glint is not drawn |
| The beacon, the start pad and the gate markers get their models | D1 | they are placeholders, and every biome reuses them |
| Stage 2 proves tiers in play | D6 | stage 1 is flat |
| A stage states its length | D6–D10, F3 | a stage is short: the defender bot's median clear time is at least half the stage's par, and pars rise from stage 1 to stage 10 |
| Every stage is cleared by the real-input driver | D6–D10 | free-angle play works by touch only where it is checked |
| A large-screen ground width with its shadow frustum | F2 | large screens waste their size |
| The first-stage difficulty and the fallen tower's push | F3 | the first stage is hard; a tank that cannot be crushed is thrown |
| The shipped page stays relative and carries the chosen name | F5 | a static host needs relative URLs; Owner decision 7 |
| The medal evaluator comes before the stages | D0 | every stage issue declares three conditions and none of them owned the evaluator |
| The verification waits for all it verifies | F3 after F7; F4 after E2–E5, F1 and F2 | the DAG let the cutover pass wave 4, and the balance tables run before shots could be seen |
| Stage 4's ford drifts once the river kit lands | D3, D7 | the current is the river kit's rule and stage 4 is a desert stage |

## 10. Balance and pacing (F3, #178)

F3 ran on `main` @ `22853a3` and on its own candidate. The result comment on #178 carries every
number below with the command that reproduces it; the evidence files are under
`.kaola/qa/issue-178/`. A *before* row is `22853a3`'s stages, AI and tuning run under the
candidate's harness (the stage bot below did not exist before F3); an *after* row is the
candidate merged with `main` @ `1720282` (E2 and the arena save format).

### 10.1 Target bands, stated first

The bands were written into `CAMPAIGN_SIM` (`slice/sim-harness.mjs`) before any stage was
tuned. The stage bot plays every phase with the bot of that phase's objective (escort, breach
or hold; the hunter otherwise) and steps out of a mortar mark; it is a good player that follows
the objective, so the bands sit above what a first-time player clears.

| Stages | Stage-bot clears of 50 | Lives lost at the median win |
|---|---|---|
| 1 | 94–100 % | at most 1 |
| 2–3 | 76–96 % | at most 2 |
| 4–6 | 66–90 % | at most 2 |
| 7–9 | 56–86 % | at most 2 |
| 10 | 46–80 % | at most 2 |

Each boss duel, played from its first phase by the hunter bot, wins at least 90 % (the Warden),
80 % (the Marshal) and 60 % (the Crown); the bot that stands in front wins at most 10 %.

**Par.** A stage's par is the 75th-percentile stage-bot clear rounded up to 5 s, and at least
5 s above the stage before: `par = max(ceil5(p75), par(n−1) + 5)` (`suggestedPar`). Three
stars then go to a clear without a death in the faster three quarters of good runs. The
stage bot's median clear is at least half the par on every stage.

### 10.2 The campaign table

`node slice/arena-table.mjs --campaign`: 50 seeds per stage, 600 s limit.

Before is digest `909f3daf`, after is `539af6b1`. A cell reads *before → after*; *lives* is the
lives lost at the median win.

| Stage | Band | Clears of 50 | Median clear s | p75 s | Lives | Par s | Stars 1/2/3 after |
|---|---|---|---|---|---|---|---|
| 1 | 47–50 | 45 → 49 | 46.7 → 43.3 | 55.4 → 53.6 | 1 → 1 | 120 → 55 | 31/0/18 |
| 2 | 38–48 | 24 → 42 | 76.5 → 68.5 | 78.2 → 73.1 | 2 → 1 | 130 → 75 | 39/0/3 |
| 3 | 38–48 | 44 → 46 | 73.9 → 75.6 | 78.2 → 84.6 | 1 → 1 | 135 → 85 | 42/0/4 |
| 4 | 33–45 | 16 → 42 | 123.7 → 127.6 | 126.2 → 134.2 | 3 → 1 | 180 → 135 | 37/0/5 |
| 5 | 33–45 | 10 → 44 | 119.8 → 115.5 | 122.9 → 121.5 | 3 → 2 | 165 → 140 | 41/0/3 |
| 6 | 33–45 | 40 → 36 | 87.7 → 86.8 | 89.4 → 89.0 | 1 → 1 | 175 → 145 | 32/0/4 |
| 7 | 28–43 | 15 → 33 | 149.6 → 124.3 | 160.1 → 133.0 | 3 → 2 | 195 → 150 | 32/0/1 |
| 8 | 28–43 | 43 → 40 | 113.9 → 112.9 | 116.5 → 117.6 | 2 → 2 | 200 → 155 | 40/0/0 |
| 9 | 28–43 | 45 → 42 | 113.0 → 115.0 | 116.1 → 119.5 | 2 → 2 | 215 → 160 | 40/0/2 |
| 10 | 23–40 | 4 → 30 | 216.3 → 156.9 | 216.3 → 170.1 | 3 → 2 | 300 → 175 | 28/1/1 |

Before, seven stages sat outside their bands, stage 1's median clear was below half its par,
stage 5's par was below stage 4's, and the idle bot won nothing; after, every stage is in its
band, every par is the suggested one and rises, every median clear is above half the par, and
the idle bot still wins 0 of 50 everywhere. The same table on the candidate before it merged
`main`'s E2 and save work gives the same clears, times, stars and medals; only its digest
differs (`96b8705a`), because the merged state carries E2's mutator fields.

| Duel, hunter from phase 1 | Target | Before | After |
|---|---|---|---|
| The Warden (stage 4) | ≥ 45 of 50 | 50, median 27.8 s | 50, median 27.8 s |
| The Marshal (stage 7) | ≥ 40 of 50 | 50, median 39.3 s | 50, median 39.3 s |
| The Crown (stage 10) | ≥ 30 of 50 | 36, median 70.9 s, two lives lost | 50, median 48.4 s, one life lost |

The front bot wins 0 of 50 against each boss, before and after.

Medal rates after, of 50 stage-bot runs: stage 1 bell-toll 0, drum-bloom 0, banked-shell 1;
stage 2 roof-shot 46, rear-lane 26, untouched-convoy 6; stage 3 rear-door 2, under-the-shells
42, fire-line 15; stage 4 span-drop 6, crane-drop 7, span-held 4; stage 5 open-sluice 6,
refilled 0, rear-post 45; stage 6 on-trail 36, unblocked 3, felled 0; stage 7 unbroken 20,
gallery-gun 0, hoist-blast 0; stage 8 turned-apart 0, pour-apart 0, barrel-chain 0; stage 9
clean-convoy 15, bridge-drop 28, quick-sink 22; stage 10 beacon-unscathed 49, wall-crush 0,
unbroken 14. No medal threshold changed: a medal is an authored condition, not a number the
table sets, and each one at 0 needs a deliberate toy the stage bot does not play; its stage's
tests earn it with a scripted run.

What moved the stages into their bands. *Why* is the measurement that prompted the change, taken
when it was made:

| Stage | Change | Why |
|---|---|---|
| 1 | the Heavy has 6 SP; the escort and the stragglers attack the beacon instead of hunting the player | the first stage lost 5 of 50 (§9.1) |
| 2 | the roof-top hold needs 24 s, not 30 s; the alley tail comes at 15 s, not 7 s, and the second stairs wave at 18 s, not 12 s; Power tanks and hunters in the rush, the capture and the last alleys become basic units and assaults; the director holds two at once, not four | 24 of 50 cleared |
| 3 | each bunker has 18 SP, not the strongpoint default of 10 | 49 of 50 cleared, above its band, at 10 SP and again at 16 SP once the AI fixes landed |
| 4 | the two holds need 40 s and 35 s, not 36 s and 31 s; the last wave's Armor bulwark becomes a Power assault | 9 of 50 cleared |
| 5 | the battery guard's Armor becomes a Power hunter and the relief's Power tank a basic assault | 2 of 50 cleared; as an assault the Power tank jammed in the crowd at the battery approach (4.7 s in the director sweep) |
| 7 | each winch house has 240 SP, not 380; the relief's sapper and the last stand's Power tank become basic assaults | 15 of 50 cleared |
| 8 | the stokers arrive at 4 s, not 20 s | 83 of 100 cleared once the AI fixes below landed, on the top edge of its band |
| 9 | a breakwater wave (a basic hunter and a Scout) joins at 30 % of the escort; the roster grows from 16 to 18 | 45 of 50 cleared once the stage bot played the escort, above its band |
| 10 | each siege battery has 200 SP, not 400; the last stand's Power hunter is a basic one; the Crown has 84 SP in phases of 24, 32 and 28, its rail beam deals 3, and phase 3 brings one escort | 4 of 50 cleared |

### 10.3 The first stage

`node slice/arena-table.mjs --stage 1 --seconds 600`, 50 seeds per bot. Before (`22853a3`):

| Bot | Clears | Median clear s | Lives lost (median) | Stars 1/2/3 |
|---|---|---|---|---|
| idle | 0/50 (beacon 18, lives 32) | — | 3 | 0/0/0 |
| defender | 45/50 | 46.4 | 1 | 43/0/2 |
| hunter | 46/50 | 50.8 | 1 | 38/0/8 |
| escort, breach, hold (the stage bot's modes) | 45/50 | 46.7 | 1 | 33/0/12 |

Digest `0c4bd7db`.

After:

| Bot | Clears | Median clear s | Lives lost (median) | Stars 1/2/3 |
|---|---|---|---|---|
| idle | 0/50 (beacon 18, lives 32) | — | 3 | 0/0/0 |
| defender | 49/50 | 44.8 | 1 | 47/0/2 |
| hunter | 49/50 | 47.7 | 1 | 40/0/9 |
| stage | 49/50 | 43.3 | 1 | 31/0/18 |

Digest `73666711`, with `--bots idle,defender,hunter,stage`.

The par falls from 120 s to 55 s, because 120 s gave three stars to any clear without a death.

### 10.4 Supports, loadouts and the railgun

No stage carrier dropped a support charge before F3, so E1's four supports never fired in the
campaign. One early basic unit per stage now carries one (`carrier: "support-charge"`).

The E1 hulls, guns and supports against the table: 30 seeds per stage, stage bot, the starting
loadout changed in one slot at a time (`createArenaSlice(stage, { seed, loadout })` driven by
`createStageBot("stage")`; a support row starts with two charges):

| Loadout (one slot changed) | St 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Vanguard · Cannon · Missiles (the start) | 29 | 25 | 28 | 25 | 27 | 21 | 22 | 23 | 26 | 18 |
| Scout | 29 | 11 | 27 | 20 | 19 | 20 | 15 | 18 | 23 | 7 |
| Bastion | 25 | 27 | 27 | 30 | 30 | 20 | 30 | 30 | 30 | 20 |
| Autocannon | 28 | 20 | 25 | 29 | 23 | 20 | 12 | 21 | 23 | 9 |
| Howitzer | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| Railgun | 3 | 6 | 2 | 0 | 2 | 6 | 0 | 0 | 0 | 0 |
| Missiles, two charges | 29 | 24 | 28 | 23 | 23 | 21 | 19 | 24 | 28 | 20 |
| Air support, two charges | 29 | 23 | 29 | 28 | 29 | 25 | 20 | 22 | 26 | 16 |
| Fortify, two charges | 29 | 24 | 27 | 25 | 27 | 22 | 22 | 23 | 25 | 21 |
| Smoke, two charges | 29 | 19 | 26 | 27 | 26 | 18 | 21 | 24 | 23 | 18 |

The four supports land within a few clears of each other, so none is a trap. The Bastion, the
14-star hull, clears 30 of 30 on stages 4, 7, 8 and 9; the Scout, with 6 SP, falls to 11 on
stage 2 and 7 on stage 10; the Autocannon trails the Cannon from stage 5 on. These are the
unlock's trade-offs as E1 set them, measured by a bot that does not use the Scout's speed or
the Bastion's slowness against it, so no hull or gun value changes in F3.

The stage bot aims straight at what it sees, so the Howitzer, which arcs to an aim point over
cover, and the Railgun, which charges for 0.8 s before it fires, measure the bot, not the gun.
The table found one real defect there: a trigger while the Railgun charged restarted the
charge, so with rapid fire and Overdrive (reload 0.48 s, shorter than the charge) the gun
never fired. A trigger is now ignored while the gun charges.

### 10.5 Enemy jams the sweeps found

The 200-seed director sweep (`node slice/arena-table.mjs --stage N --sweep`, idle, defender and
hunter bots, the player invincible) failed on stages 5 and 6 at `22853a3` and found more as the
stages changed. Each was fixed where it arose:

- An assault that has its target in its sights stops driving into the intact chunk on its
  breach route (stage 6: 10.3 s against the masonry arc).
- A yield spot, aside or behind, is never taken on another tank, a strongpoint or a wreck: a
  strongpoint, even destroyed, is a solid body the nav grid does not hold (stage 5: 5.7 s
  between the batteries; stage 3: a mortar backing into the hunter behind it traded yields
  with it for 4.6 s; stage 5: a Power tank stepping aside onto a Scout, 4.4 s).
- An artillery unit keeps a firing spot while it still hides it inside its range, instead of
  choosing a new one every step (stage 3: a mortar in the inner corner of the bunker line,
  21.4 s and 12.5 s).

After, every stage passes: no seed of 200 stalls past 4 s for any bot. The worst stall per
stage is 1.97, 3.75, 3.78, 2.45, 3.52, 2.57, 2.55, 2.65, 2.77 and 2.75 s (stages 1 to 10).

The six-enemy sweep (`node slice/arena-sweep.mjs --arena N`) keeps the D7 convention: its
stalls are residuals, reported and not gated.

Worst stall and the seeds past 4 s (idle / defender / hunter), 200 seeds each:

| Arena | `22853a3` | Candidate |
|---|---|---|
| 1, 2, 5, 6, 10 | not run | 3.13, 3.55, 3.88, 3.40, 3.67 s; none |
| 3 | 5.60 s; 0 / 0 / 2 | 3.93 s; none |
| 4 | 59.98 s; 3 / 3 / 4 | 59.98 s; 2 / 2 / 2 |
| 7 | 4.73 s; 1 / 1 / 1 | 6.18 s; 1 / 1 / 3 |
| 8 | 4.48 s; 1 / 1 / 0 | 3.22 s; none |
| 9 | 4.67 s; 2 / 2 / 0 | 3.37 s; none |

The 59.98 s on arena 4 is the sweep's own spawn point: seed 89 places a Scout in blocked cells
by the north gate, where the director never spawns. The rest are crowds of four to six units at
one approach: arena 4's at the north gate (4.18 s and 4.58 s), arena 7's round its mortar's
firing spot beside a bulwark (4.02–6.18 s). Arena 7 is worse than before; its director sweep,
the gate, passes (2.55 s).

### 10.6 Decisions

- **A tank that cannot be crushed is set clear, not thrown.** A topple or a falling wall
  section that lands on a tank it cannot crush (shielded or a boss) sets that tank at the
  nearest free point on its own tier in the same step, searched in 0.25 m rings out to 4 m
  (`COLLISION.clearStep`, `COLLISION.clearReach`; `placeClear` in `slice/kinematics.mjs`).
  Before, the solver threw it up to 1.65 m and could leave it inside the new solid. The tank
  keeps its SP; the topple still crushes every tank it can.
- **Ledge drops: not worth an issue.** §9.3 reopened them only if the tables showed terraces
  trapping tanks. Every enemy stall past 4 s in the director and six-enemy sweeps of all ten
  stages, before and after, is on tier 0; none is at a terrace edge. Drive-under decks stay
  out (§9.3).

### 10.7 Real-input pass and stage length

The real-input driver (`.kaola/qa/issue-178/harness/clear.sh N touch …`) plays the shipped page
in Chrome at 440×956 CSS px (DPR 3): the stage bot decides, and every move, aim, fire, support
and pick goes in as CDP touch events on the on-screen controls, the stage's intro card and its
pick screen. The driver tries seeds in order until one clears.

| Stage | Cleared on | Time s | Lives left | Before it |
|---|---|---|---|---|
| 1 | seed 1 | 35.4 | 2 | — |
| 2 | seed 1 | 64.1 | 2 | — |
| 3 | seed 1 | 72.5 | 1 | — |
| 4 | seed 1 | 139.3 | 1 | — |
| 5 | seed 1 | 119.0 | 1 | — |
| 6 | seed 1 | 90.1 | 2 | — |
| 7 | seed 2 | 124.1 | 1 | seed 1 lost at 126.6 s |
| 8 | seed 2 | 118.5 | 1 | seed 1 lost at 111.9 s |
| 9 | seed 1 | 109.3 | 2 | — |
| 10 | seed 2 | 158.4 | 2 | seed 1 lost at 128.0 s |

Every stage cleared by touch, with no `commit-error`, tick error or page error in any run.

**Stage length.** The Owner page promises 3–5 minutes a stage. The stage bot's median clears run
from 43 s (stage 1) to 157 s (stage 10), and the real-input clears above take 35–158 s. F3's
rule — pars rise, and the median clear is at least half the par — holds; the 3–5 minutes do not.
Reaching them takes larger rosters or longer phases, which is stage content, not balance; it is
left to the Owner as an open point on #178.

### 10.8 Open points

- The Howitzer and the Railgun need a bot that uses them as a player would before their
  numbers can be judged.
- Stage length against the 3–5 minutes of the Owner page (§10.7).
- Every table runs without E2's mutators, which reached `main` while F3 ran; a mutator's
  balance is E2's.
- Ten medals need a deliberate toy the stage bot does not play and are never earned in its
  runs: bell-toll, drum-bloom, refilled, felled, gallery-gun, hoist-blast, turned-apart,
  pour-apart, barrel-chain and wall-crush. Each is earned by a scripted run in its stage's tests
  (`slice/medals.test.mjs` for stage 1, `slice/stage-NN.test.mjs` for the rest).

## 11. Integrated verification (F4, #179)

F4 ran on `main` @ `020492e` (F3 merged) and on its own candidate, which fixes the three defects
of §11.4. The result comment on #179 carries every number below with the command that
reproduces it; the evidence files are under `.kaola/qa/issue-179/`. The three frame-time passes ran
on the candidate's HUD commit `5c256d9` and were confirmed on the final candidate `4ab1667`
(§11.2); every other check ran on `4ab1667`, whose last change is the teaching chip's anchor and
text (§11.4). The capture book v2 is
[capture-book-v2/README.md](capture-book-v2/README.md).

### 11.1 Verification

| Check | Result on the candidate |
|---|---|
| Tests | `node --test slice/*.test.mjs web/*.test.mjs`: 1605 of 1605 pass |
| Frame time, three interleaved passes, all ten stages | phone proxy p95 7.8–10.1 ms against 16.7, worst 5 s window 14.2 ms; tablet proxy p95 14.1–17.6 ms on stages 1–9 and 16.0–28.4 ms on stage 10 against 33.3, worst window 45.3 ms (§11.2) |
| Scene | at most 175 meshes against 220 and 7 lights against 8 in the 60 runs (192 meshes in a stage-10 rerun); no `commit-error`, tick error or page error |
| Real input, Chromium | every stage cleared by touch on the phone proxy and by keyboard on the tablet proxy, through `Input.dispatchTouchEvent` and key events (§11.3) |
| Real input, WKWebView | every stage, each boss with it, cleared by touch at 440×956 and at 1280×800 on WebGPU; no `commit-error`, tick error or page error in 34 runs; at most 185 meshes and 7 lights; frames at the display's 60 Hz (§11.3) |
| Screens by touch | map → stage card → stage → a loadout change on the card → pause and resume → reload → Continue → pause → map → Gauntlet entry, at 440×956 and at 1280×720, with no `commit-error`, tick error or console message |
| Static hosting | from `/games/3dbc/web/arena.html` beside `/games/3dbc/slice/`, stage 1 cleared by touch in 34.4 s and by keyboard in 31.9 s, and the screens flow passed; of 2,722 requests, 2,714 were files under `/games/3dbc/` and 8 were the browser's own `/favicon.ico` |

### 11.2 Frame time

`.tmp/issue-179/harness/perf.sh` plays each stage with the stage bot of §10.1 held invincible,
so that every run reaches the stage's last phase: touch on the phone proxy (440×956, DPR 3, CPU
4× slower), then keyboard on the tablet proxy (1280×800, CPU 6× slower), stage 1 to 10, three
times over. p95 is the present interval of the frames the page submits.

| Stage | Phone p95 ms | Phone worst window | Tablet p95 ms | Tablet worst window | Meshes | Lights |
|---|---|---|---|---|---|---|
| 1 | 8.7–9.6 | 13.7 | 15.1–15.4 | 23.9 | 114 | 7 |
| 2 | 9.3–10.1 | 13.0 | 16.6–17.5 | 23.1 | 122 | 7 |
| 3 | 9.4–10.1 | 14.0 | 15.8–17.1 | 22.3 | 129 | 7 |
| 4 | 9.0–9.5 | 12.4 | 15.2–15.7 | 24.3 | 130 | 7 |
| 5 | 9.7–9.8 | 13.3 | 16.7–17.0 | 25.6 | 167 | 7 |
| 6 | 8.9–9.8 | 14.2 | 15.5–17.6 | 26.3 | 126 | 7 |
| 7 | 8.5–9.7 | 14.0 | 14.1–15.9 | 21.4 | 133 | 6 |
| 8 | 7.8–9.5 | 11.1 | 14.5–16.0 | 21.3 | 130 | 7 |
| 9 | 8.8–9.4 | 13.4 | 14.5–16.0 | 23.8 | 135 | 7 |
| 10 | 9.5–10.1 | 13.1 | 16.0–28.4 | 45.3 | 175 | 7 |

The machine was shared with other projects' builds (load average 18–62). Stage 10's 28.4 ms
pass ran under that load with a p50 of 16.6 ms; two reruns of it gave 21.9 and 16.6 ms. On the
phone proxy, stage 8's first pass ran to the 300 s cap without clearing: the invincible bot
stalled in the last phase, and the frame numbers of the run stand.

These passes ran on the candidate's HUD commit `5c256d9`. After its last change (`4ab1667`, the
teaching chip's anchor) one more pass ran on the final candidate, under a load average of 21–58:
tablet p95 16.8–22.7 ms on all ten stages and phone 9.7–13.0 ms on stages 3–10, but phone 30.2
and 31.6 ms on stages 1 and 2, with the median frame at 7.6 and 9.0 ms. Three interleaved A/B
runs of those two stages on the phone proxy then gave 9.4–13.4 ms on `4ab1667` and 8.8–13.5 ms
on `5c256d9`: the two spikes were the machine's load, not the change.

What it shows:

- **The budget holds on every stage.** The heaviest stage, 10, peaks at 175 meshes against
  220; the phone proxy stays at most 10.1 ms against 16.7, as on the slice (§9.1). The tablet
  proxy, at 6× CPU, is where the margin is smallest: 17.6 ms on stages 1–9 against 33.3.
- **Content did not cost frame time on the phone.** Stage 1 measured 7.0–9.1 ms at C2 with
  124 meshes; stage 10, with its boss and strongpoints, measures 9.5–10.1 ms.

### 11.3 Real input

`clear.sh <stage> <mode>` plays the stage bot's decisions through real input with every other
rule of the page in force (the player can die and the stage is lost with its lives): touch is the left
stick and the right fire thumb on the phone proxy, keyboard is WASD with Space, which fires along
the aim that fire control leads. A stage counts as cleared on the first seed that clears it.

| Stage | Touch: cleared on | Time s | Keyboard: cleared on | Time s |
|---|---|---|---|---|
| 1 | seed 1 | 29.3 | seed 1 | 30.9 |
| 2 | seed 1 | 70.7 | seed 1 | 84.1 |
| 3 | seed 1 | 81.3 | seed 2 | 67.2 |
| 4 | seed 1 | 138.5 | seed 1 | 129.3 |
| 5 | seed 2 | 121.6 | seed 1 | 103.5 |
| 6 | seed 1 | 95.6 | seed 1 | 89.6 |
| 7 | seed 6 | 127.5 | seed 2 | 132.7 |
| 8 | seed 4 | 114.2 | seed 1 | 112.0 |
| 9 | seed 1 | 120.0 | seed 1 | 113.5 |
| 10 | seed 2 | 142.8 | seed 2 | 184.2 |

Every run, lost or won, had no `commit-error`, tick error or page error. Stage 9's touch run
logged one Chromium warning from the pinned SDK's `CanvasTexture` (a `getImageData` readback
without `willReadFrequently`); it is a performance hint, not an error.

The bosses of stages 4 (the Warden), 7 (the Marshal) and 10 (the Crown) fall in each of these
clears, since a boss stage ends only with its boss. Touch took six seeds on stage 7 and four on
stage 8, where the keyboard took at most two: all five lost touch runs of stage 7 fell in the
Marshal's duel, and stage 8's three in its first two phases. The stage bot is tuned to clear
56–86 % of runs on stages 7–9 (§10.1), so a few lost seeds are inside its band; whether a
person playing by touch meets the same wall at the Marshal is a playtest question, not one these
runs answer.

`wk.sh <size> "<stages>"` drives the same page in WKWebView (`WKArena`, a Swift host), with the
stage bot's decisions sent as synthetic touch pointer events: a tap on the loadout card's start,
the stick, the fire thumb with an aim drag, the support button and the supply pick.

| Stage | 440×956: cleared on | Time s | 1280×800: cleared on | Time s |
|---|---|---|---|---|
| 1 | seed 1 | 29.8 | seed 1 | 29.8 |
| 2 | seed 1 | 66.6 | seed 1 | 73.9 |
| 3 | seed 1 | 69.0 | seed 1 | 70.2 |
| 4 | seed 1 | 132.3 | seed 1 | 130.6 |
| 5 | seed 1 | 115.3 | seed 1 | 131.9 |
| 6 | seed 1 | 112.3 | seed 1 | 92.9 |
| 7 | seed 2 | 126.0 | seed 1 | 127.4 |
| 8 | seed 5 | 108.4 | seed 4 | 130.7 |
| 9 | seed 1 | 123.8 | seed 1 | 119.5 |
| 10 | seed 5 | 185.0 | seed 2 | 225.0 |

The present interval's median is 17 ms in every run and its p95 19 ms, except stage 10's
winning run at 1280×800 at 32 ms. Stage 8 again takes the most seeds; its lost runs fall in its
first two phases, as in Chromium.


### 11.4 What F4 found and fixed

- **The HUD band overlapped on phone portrait.** The band is three columns: the stage and lives,
  the objective, the enemy count and score. At 440 px wide the objective column had 32 px with
  the momentum badge showing and 0 px at 390 px, so the objective's title and pips ran over
  both sides; without the badge it still overlapped by 6, 31 and 46 px at 440, 390 and 360 px,
  against the 120 px the objective needs. Up to 559 px in portrait, the objective now has its
  own 40 px second row, the momentum badge sits at that row's right end and the pause button
  moves down with the band. Landscape and tablet keep one row. No overlap remains at 360, 375,
  390 or 440 px portrait, or at 768×1024, 956×440 and 1280×800.
- **The band named the momentum multiplier twice.** A `×N` label beside the score repeated the
  momentum badge's multiplier and was drawn over the badge at every width; it is removed.
- **A teaching chip anchored to a strongpoint drew at the page's top-left corner.** A shell
  that glances off a bunker, battery or winch house opens the armour hint at that strongpoint,
  but the page resolved hint anchors among the enemies only, so the chip was never placed.
  `anchorTank` (`web/arena/teaching.mjs`) now resolves the player, the enemies and the
  strongpoints, and the armour hint no longer names stage 1's bell tower on every stage.

The touch-feel rows of §0 and §8 now record the Owner's waiver of the hands-on C2 playtest
(#154) and the real-touch clears that stand in its place.

No defect larger than these was found; F4 files no new issue.

## 12. Release polish (F6, #181)

F6 played the build `main` shipped at `f151340` end to end by real input, fixed what it found,
raised the look, the units and the sound under the Owner's directive of 2026-12-11, and verified
the result. The report on #181 carries every number below with its command; the evidence files
are under `.kaola/qa/issue-181/`, and the before and after captures are
[release-captures/README.md](release-captures/README.md). `slice/` is unchanged: every stage,
rule and number of §10 stands.

### 12.1 What the playthrough found

The shipped build cleared all ten stages by touch at 440×956 and by keyboard at 1280×720 with no
`commit-error`, tick error or page error, at most 170 meshes and 7 lights; the loadout change,
pause, Continue after a reload, the map and the Gauntlet entry all worked. What it showed:

- **Two teaching chips on neighbouring anchors covered each other.** `chipSpot`
  (`web/arena/teaching.mjs`) placed each chip against the protected rectangles only; it now also
  avoids the chips already placed in the frame and tries three rings of spots.
- **The supply cards carried an English subtitle** under each Chinese name; it is removed.
- **Every load asked for `/favicon.ico` and got a 404** (the eight stray requests of §11.1). The
  page now links `web/emblem.svg`, the compass mark the map also wears.
- **The map was a bare grid of numbered tiles.** It now opens with the emblem, the name, the
  line 「十道战场 · 自清晨至围城之夜」 and each stage's name under its tile.
- **A boss's or objective's name label sat on the unit it named.** The label now sits above the
  marker arrow, and the HUD band draws over any marker that slides under it.
- **The HUD band and the phase chips showed over the scene behind the loadout card.** They are
  hidden while the intro is up, from the first paint.
- **A blown ammunition dump left a near-black block** that read as a hole in the ground; its
  char colour is lifted to a burnt grey.
- **The world read as flat colour** — ground, road, water and walls of one tone each — and the
  units as box builds. That is the look work of §12.2.

Stage length is left as shipped: the clears of §12.3 run 33–209 s against pars of 55–175 s.

### 12.2 What landed

- **Surfaces.** Every world layer carries one procedural 128 px detail tile mapped in world
  metres (`web/arena/detail-patterns.mjs`, `web/arena/world-detail.mjs`): paving, cobble,
  sand, turf, earth, slab, plate, crag, plank, sack and masonry. The contact shade is baked into vertex colours on a ground mesh
  refined to half a metre only near solids, so no occlusion pass runs. Destructible masonry
  wears the brick tile with a shaded foot (`web/arena/masonry.mjs`). The world keeps its mesh
  count but for one apron mesh.
- **Units.** The player hulls, the enemy tanks, the three bosses and the objective units
  (batteries, winch houses, strongpoints, the two convoys and the gunboat) are modelled in
  Forma, one source each under `web/models/src/`, and baked by
  `web/models/bake.mjs` into one file, `web/models/units.glb`: 20 models, 32,582 triangles
  (856–3,576 a unit), 1,387,716 bytes, loaded once by relative URL. `web/glb-geometry.mjs`
  reads it and `web/arena/tank-view.mjs` draws each unit as the same four meshes as before, so
  the mesh budget is unchanged; a failed fetch leaves the procedural builds in place. Forma's
  JavaScript package is a build-time tool only (GPL-3.0-or-later); nothing of it ships.
- **Look pass.** One WGSL pass on the engine's composer chain (`web/arena/look-pass.mjs`), on
  the `full` preset only: an ink outline from the depth gap to the four neighbours, cloud
  shadows drifting in world space, a split tone, a contrast curve, saturation and grain. A
  storm fades the outline and the clouds in four steps, so the whiteout stays a whiteout.
- **Sound.** Each cue is one to three layers: one of 14 recorded stems (`web/audio/sfx/`,
  359 KB in all) when it has decoded, the seeded recipe of `web/audio/sfx-synth.mjs` otherwise.
  Effects and music meet on one bus with a shared reverb, a compressor and a ceiling. Measured
  offline: effects alone rose from −27.8 to −16.1 LUFS; the worst-case mix peaks at −1.07 dBFS
  with no full-scale sample, where the old mix reached +1.54 dBFS without ducking.
- **Screens.** The map header and stage names, the label and intro fixes of §12.1, and the
  emblem as the page icon.

Three defects of this work itself were found and fixed before release:

- **The game could not clear the look pass.** The engine rejects an empty composer chain whose
  `textures` is a list; a drop to `lite` therefore kept the pass. The empty chain now carries a
  map.
- **The outline turned a sandstorm into a wireframe view** of everything inside it; the storm
  veil above is the fix.
- **The sound warm-up ran inside the first seconds of play.** The first tap queued 59 recipe
  renders on the main thread: 318 ms in all and 56 ms at worst on the phone proxy, in frames
  the quality monitor of `web/quality.mjs` was sampling. The recipes now render from page load,
  back to back while no frame is on screen yet, and the monitor is not fed a frame a warm-up
  slice stretched. All 72 recipes are ready before the first tap in the proxy runs, and the
  warm-up work left after the tap fell from 318 ms to 49 ms on the phone proxy (§12.3).

### 12.3 Verification

The Owner scoped the last round on 2026-12-11 (two directives on #181): after the last three
edits — the sound warm-up, the screen tag at boot and the band's place over the markers — only
what those edits touch was verified again, and the frame-time comparison stopped at one
interleaved pass instead of three. The table says which tree each check ran on: "sweep tree" is
the candidate before those three edits, "final tree" the candidate as committed.

| Check | Result |
|---|---|
| Tests, final tree | `node --test slice/*.test.mjs web/*.test.mjs`: 927 of 927 pass |
| Real input, Chromium, sweep tree | every stage cleared by touch at 440×956 and by keyboard at 1280×720 (table below); 26 runs with no `commit-error`, tick error or page error; at most 177 meshes against 220 and 7 lights against 8 |
| Real input, Chromium, final tree | stages 5, 9 and 10 cleared by touch and by keyboard in the six frame-time runs (player held invincible), and stage 1 by both under the static-host check; no `commit-error`, tick error or page error |
| Real input, WKWebView, sweep tree | stages 5, 9 and 10 cleared by touch at 440×956 and at 1280×800 on WebGPU; 8 runs with no `commit-error`, tick error or page error; at most 178 meshes and 7 lights; the look pass installed (`ok`), 20 unit models and 14 of 14 stems loaded |
| Real input, WKWebView, final tree | stage 5 at 440×956 cleared on seeds 1 and 3 of three (123.5 and 121.8 s), the shipped build run in turn clearing seeds 1 and 2 of three; stage 10 at 1280×800 cleared on seed 2 (240.7 s); 10 candidate runs with no `commit-error`, tick error or page error, the look pass installed, 20 models and 14 stems loaded, frames at p50 17 ms and p95 19 ms. A first attempt at stage 5, run beside the static-host check, lost four seeds before clearing the fifth |
| Frame time, one interleaved pass, final tree | phone proxy p95 10.7–12.4 ms against 16.7; tablet proxy 18.3–21.2 ms against 33.3; the shipped build beside it 10.3–11.3 and 17.5–22.5 ms (table below) |
| Opening seconds, final tree | all 72 recipes rendered before the first tap; warm-up work after the tap 49 ms on the phone proxy and 87 ms on the tablet proxy, against 318 ms before the fix; first five seconds of stage 5 at p95 13.2 and at most 14.5 ms on the phone proxy in two runs (15.1 and 18.8 before), 27.7 and 39.6 ms on the tablet proxy (32.3 and 33.1 before), where the load decides more than the change |
| Automatic quality, final tree | at 60 Hz with the phone proxy's 4× CPU, candidate and shipped build each kept `full` in 2 of 4 runs and dropped to `lite` in the 2 that ran under a load average of 37–51 |
| Screens by touch, sweep tree | map → stage card → stage → a loadout change → pause and resume → reload → Continue → pause → map → Gauntlet entry, at 440×956 and at 1280×720, with no `commit-error`, tick error or console message |
| Mutators and Gauntlet, sweep tree | stage 1 played with `elite` and `rush` on (lost at 129.7 s, no error); the Gauntlet's first stage cleared twice by touch under the day's 铁雨 and 急行 |
| Static hosting, final tree | from `/games/3dbc/web/index.html` beside `/games/3dbc/slice/`, stage 1 cleared by touch in 35.0 s and by keyboard in 28.8 s, and the screens flow passed; all 2,786 requests were files under `/games/3dbc/` and none failed, `models/units.glb` and the 14 stems among them |

`clear.sh` as in §11.3, a stage counting as cleared on the first seed that clears it:

| Stage | Touch: cleared on | Time s | Keyboard: cleared on | Time s |
|---|---|---|---|---|
| 1 | seed 1 | 32.7 | seed 1 | 34.6 |
| 2 | seed 1 | 83.5 | seed 2 | 71.8 |
| 3 | seed 1 | 76.1 | seed 1 | 76.9 |
| 4 | seed 1 | 140.7 | seed 1 | 148.1 |
| 5 | seed 1 | 115.8 | seed 1 | 120.4 |
| 6 | seed 1 | 90.0 | seed 2 | 91.2 |
| 7 | seed 1 | 136.8 | seed 1 | 153.3 |
| 8 | seed 2 | 128.4 | seed 1 | 105.5 |
| 9 | seed 1 | 119.7 | seed 1 | 109.2 |
| 10 | seed 3 | 153.0 | seed 2 | 208.7 |

On the shipped build the same sweep took up to five seeds by touch (stages 8 and 10) and
cleared in 29.6–180.3 s; the six lost runs here are the stage bot's variance, since `slice/` is
unchanged.

Frame time, `perf-ab.sh`: the method of §11.2, candidate and shipped build run in turn on the
three heaviest stages under a load average of 25–144.

| Stage | Phone p95 ms, candidate | shipped | Tablet p95 ms, candidate | shipped | Meshes, candidate | Lights |
|---|---|---|---|---|---|---|
| 5 | 10.7 | 10.7 | 20.7 | 22.5 | 169 | 7 |
| 9 | 12.4 | 10.3 | 18.3 | 17.7 | 141 | 6 |
| 10 | 11.6 | 11.3 | 21.2 | 17.5 | 184 | 7 |

The median frame costs the candidate 7.3–7.9 ms on the phone proxy against 6.5–8.2 for the
shipped build, and 11.8–13.6 ms on the tablet proxy against 11.3–14.0. The worst five-second
window reached 19.3 ms on the phone proxy and 39.6 ms on the tablet proxy for the candidate,
15.6 and 33.0 ms for the shipped build. An earlier smoke pass of the sweep tree gave phone
11.6 and 14.0 ms and tablet 21.4 and 22.0 ms on stages 5 and 10.

### 12.4 Limits

- **No real device.** Phone and tablet numbers are the CPU-throttled Chromium proxies of §11.2
  and the WKWebView host on a Mac. The sound was measured, not auditioned by ear, and no
  hardware Safari run was made.
- **The quality monitor is unchanged.** On the automatic path it still drops a device to `lite`
  for the page when 7 of 120 frames pass 22 ms, and `lite` has no look pass and no bloom. Under
  a machine load average above 40 the proxy dropped the shipped build and the candidate alike;
  with the load under 36 both held `full` (§12.3).
- **The vrpai GLB reader is not merged upstream.** `web/glb-geometry.mjs` is offered to
  `KaolaBrother/vrpai-cli` as pull request 2769 (issue 2768); the game keeps its own copy until
  a pinned SDK carries it.

## Appendix: interfaces the wave-0 issues share

These four shapes let A1–A5 start in parallel. A change to one of them is a change to this
document first.

1. **Action** — §2.2. Produced by `web/arena/input.mjs`, by bots and by replays; consumed only
   by the sim step. C0 (`slice/arena-slice.mjs`) fixes the boundary: `normalizeAction`
   rounds and clamps `move` and `aim` to −127…127, keeps `aimPoint` only when finite, turns
   every flag into a boolean and `pick` into 0, 1, 2 or `null`. `stepArenaSlice` applies
   exactly that form, and `slice/replay.mjs` records it run-length packed.
2. **Compiled arena** — `compileArena(spec)` of `slice/arena/compile.mjs` returns `{ revision,
   size, outline, solids, chunks, tiers, ramps, water, surfaces, props, cover, markers, weather,
   nav, budget, view }`. `revision` is a 16-hex-digit hash of the authored spec. `solids[i]` is
   `{ id, shape, material, height, tierMask, chunkOf }` with `id` equal to `i` and `shape` one of
   `{ circle: [x, y, r] }`, `{ capsule: [x0, y0, x1, y1, r] }`, `{ polygon: [[x, y], …] }`. The
   order is fixed: the outline's edges (`material: "boundary"`, every tier), cliffs, deep-water
   banks (`material: "water"`, `height: "none"`: they stop tanks and never shells), walls and
   blocks with their authored material, then prop colliders (`material: "prop"`).
   A solid stops a tank whose `tier` bit is set in `tierMask` (bit 0 is the ground). A cliff
   edge is a solid with `material: "cliff"` whose mask holds the tiers on both of its sides; a
   ramp's two side edges are cliffs too. `chunkOf` is the index of the masonry chunk the solid
   is, else `null`; `chunks` is `[{ id, run, solid, a: [x, y], b: [x, y] }]`, masonry walls cut
   into capsules about 2 m long. `tiers` is `[{ tier, shape }]` for the raised regions (tier 0 is
   everywhere else) with a polygon shape that may be concave. `ramps` is `[{ id, from, to,
   polygon, origin: [x, y], axis: [x, y], length }]`: a convex polygon whose parameter
   `s = ((p − origin) · axis) / length` runs 0 at the `from` edge to 1 at the `to` edge, with
   height `(from + (to − from) s)` times `TERRAIN.tierHeight`; its upper edge lies on an edge of
   its plateau and its lower edge meets ground of its lower tier, which the compiler checks.
   `surfaces` is `[{ kind, shape }]` with `kind` a key of the grip table; the last region that
   contains a point wins and the rest is `road`; any of the three shapes, a polygon possibly
   concave. `water` is `[{ id, depth: "deep" | "ford", flow: [x, y], shape }]`; a bridge deck
   opens the banks it crosses and carries a rail on each side. `props` is `[{ id, kind, …the
   authored fields, solids }]` with `solids` the ids of its colliders and, for a bridge, its
   `deck` polygon. A pipeline (D2) adds `sections: [{ a: [x, y], b: [x, y], buried, solid }]`,
   its path cut into lengths of about 2 m; a section outside every `buried` arc-length span has a
   low capsule collider as `solid`, a buried one has `solid: null`. `cover` is
   `[{ id, kind, shape }]`. `markers` is `{ start, beacon,
   gates: [{ name, at }], perches, supply, objectives: [{ name, at }], convoy }`. `weather` is
   `{ storm }`, with `storm` `null` or `{ kind: "sand", heading: [x, y], from, to }`: a unit
   heading and the outline's extent along it. The spec's `weather` key is present only when
   authored, so an arena without weather keeps its revision.
   `nav` is `{ origin, cell, columns, rows, blocked, chunk, tier, ramp, distance, clearance,
   cost }` over a 1 m grid, one typed-array entry per cell: `blocked` is 1 where a tank centre
   cannot stand (outside the outline, in deep water off a deck, or closer than the tank radius to
   a solid of the cell's tier); `chunk` is the masonry chunk + 1 when masonry alone blocks the
   cell; `ramp` is the ramp index + 1, and cells of different tiers are neighbours only on a
   ramp; `distance` is the exact distance to the nearest solid within `ARENA.clearanceProbe`;
   `clearance` is the two-pass chamfer transform of `distance`; `cost` is the step cost with its
   surface, ford, hazard (barrel and dump blast radii), near-wall and breach terms, `Infinity`
   where no breach opens the cell. `rasterizeNav(createWorld(arena), nav, { rect, active })`
   refreshes a rectangle of it after the world changes; with
   `active`, a prop's `deck` opens the water under it only while its `deckSolid` (else its first
   collider) is active, and a barrel's or dump's hazard term counts only while its collider is. The spatial hash is the one A1's
   `createWorld` builds from `solids`, and `heightAt` and `tierAt` are A1's over that world.
   `budget` is `{ wallRuns, chunks, props, concealment, lamps, navCells }`. `view` is
   `{ solids: [{ material, height, solids }], runs: [{ run, material, height, chunks }],
   terrain: { tiers, ramps, surfaces }, water, cover, props, lamps }`, indices into the arrays
   above grouped for meshing, so that every solid, chunk, terrain region and water body appears
   exactly once; `lamps` holds the authored lamp positions.
3. **Sim state read by the view** — tanks as in §2.2; shells `{ id, x, y, h, dx, dy, faction }`;
   chunks `{ id, state }`; props `{ id, kind, state, t }`; cover
   `{ id, kind, state, t }`; objective `{ kind, status, progress, markers }`; gates
   `{ name, state }` (`idle` or `warning` when the director is about to use the gate);
   `worldRevision` and `sightRevision`.
   B2 (`slice/world-props.mjs`) fixes the world part. `createWorldProps(arena)` returns the
   rebuildable context: a live copy of the arena whose `solids` add every collider a toy can
   gain (a topple's fallen shapes, a bridge's banks under its deck, a drawbridge's leaf, a switch
   post) behind the compiled ones, the planner, its world and the ballistics context over them;
   `isActive(id)` is the one liveness, mirrored into the world's `masks` for tanks.
   `createWorldPropsState(ctx, { seed })` is plain data: `{ step, worldRevision, sightRevision,
   rng, nextFire, chunks, props, cover, fires }`, plus `storm` when the arena has one (D2:
   `null` between fronts, else the band `{ front, s, lo, hi, ux, uy }` of `slice/weather.mjs`
   on the world clock, mirrored to `planner.storm`; `canSee` fails beyond `STORM.sight` when
   the line touches the band), and `syncWorldProps(ctx, state)` rebuilds the colliders, cover
   activity and nav from it. Chunk `state` is `whole`, `cracked`, `rubble` (the solid turns
   `low`) or `cleared` (the solid is inactive). Prop `state` by kind: barrel `idle`, `fused`,
   `spent`; ammo dump `intact`, `damaged`, `spent`; topple `standing`, `creaking`, `fallen`
   (with `dir`); barrier `closed`, `open`, `closing` (waits for its doorway to clear); bridge
   `intact`, `destroyed` (with `sp`), a drawbridge `lowered`, `raising`, `raised`, `lowering`;
   emplacement `active`, `destroyed` (a low wreck), with `faction`, `sp`, aim `ax, ay` and pad
   `hold`; pipeline `intact`, `burning`, `spent`, with its damage `tick` and
   `sections: [{ state, due, fire }]` (`intact`, `burning`, `burnt`), its burning sections
   blocking nav cells within `PROPS.pipeline.fire`. Cover `state` is `intact`, `burning` or
   `burned`; only an awning burns, a burning awning still conceals, and a burned one is inactive
   for sight. `t` is the time in the current state. `fires` is
   `[{ id, x, y, radius, until, tick }]`, a pipeline section's fire adding `pipe` and `section`.
   `stepWorldProps(ctx, state, tanks, shells, events)` runs after `stepShells` and reads its
   `wall-hit` events.
   C0 fixes the rest: `arenaView(sim)` returns `{ time, phase, phases, outcome, score, lives,
   tanks, beacon, shells, chunks, props, cover, objective, gates, worldRevision, sightRevision,
   supply }`.
   `objective` is `{ kind: "defend" | "hunt", status: "active" | "won" | "lost", progress,
   markers }`, with `progress` running 0 to 1 (beacon SP lost, or the hunt target's SP lost). The beacon is a
   static target `{ id: -1, unit: "beacon", armor: "structure", x, y, fx, fy, sp, spMax }`;
   the `structure` armour class takes ×1 from every side. A tank may carry `carrier` (the
   pickup it drops) and `marked` (the hunt target).
   C1 (`web/arena.html`, `web/arena/game.mjs`) reads `phase` 0-based, as `arenaView` and
   `phase-changed` carry it, and adds one for the arena HUD model's `objective.phase`. Each
   upgrade card in `CARDS` of `slice/upgrades.mjs` also carries `desc`, the Chinese rules line
   the pick screen shows; `text` stays the English design note and is the fallback.
   `createWorldView` and `createWorldMeshes` take an optional `look`; `"courtyard"` dresses the
   existing ground, decor, cliff and backdrop layers (paving, the fountain rim, houses, terrace
   capstones, ramp steps and parapet caps) without adding a mesh; `"desert"` (D2) adds ripples,
   ruts, wadi plates, bunker slabs and backdrop dunes the same way. The arena HUD clock gains the
   kind `storm` (`沙暴`, the time to the next front or the time the front takes to pass). The
   beacon, start pad and gate markers are shared procedural meshes. The beacon material follows
   its remaining SP thirds, a gate glows and pulses in its `warning` state, and marker changes
   are material or transform writes after creation. An awning's posts are part of the static
   decor; its striped cloth is one procedural mesh per authored awning, glows and shrinks
   while `burning`, and leaves the scene in the `burned` end state. `arenaMarkers(sim)` is the
   lightweight `{ beacon, gates }` subset of the view read by those meshes. The arena takes the
   four nearest authored lamps and cross-fades them inside the light pool's fixed four lamp
   slots; the pulse slots stay reserved for fire, explosions and pickups.
   E1 (`slice/loadout.mjs`) adds the loadout. `createArenaSlice(stage, { seed, lives, score,
   loadout })` takes `{ hull, gun, support }`, and the state keeps it as `loadout`; an unknown
   choice falls back to `LOADOUT.start` (Vanguard, Cannon, Missile strike). The player tank's
   `hull` is the `HULLS` key of its hull (`vanguard`, `scout`, `bastion`; the enemy fast unit's
   hull key is `fast`), `gun` its `GUNS` key, and a hull whose front is one class higher adds
   `frontArmor`, the class its front zone reads. The state adds `lobs` (the Howitzer's shells in
   flight, `{ id, owner, faction, x0, y0, h0, x1, y1, h1, t, duration, damage, blast }`, drawn
   by `lobPose`), `charge` (the Railgun's charge, `null` or `{ shot, t, duration }`) and `air`
   (`null` or the arena bomber pass). The world state adds `smoke` (`[{ id, x, y, radius,
   until }]`, mirrored to `planner.smoke`; `canSee` fails when a sight line touches a cloud) and
   `fortify` (`null` or `{ chunks, until }`; a fortified chunk's solid reads `material: "steel"`
   and takes no damage). The snapshot and the replay record carry `loadout`. Unlocks are
   derived from stars through `UNLOCKS` of `slice/tuning.mjs` and never stored.
4. **Events** — v9's names where the meaning is unchanged. New: `shell-ricochet`,
   `armour-hit { zone }`, `chunk-cracked`, `chunk-collapsed`, `prop-triggered`, `prop-settled`,
   `cover-triggered`, `cover-settled`, `fire-started`, `fire-ended`, `objective-progress`,
   `phase-changed`, `supply-landed`, `upgrade-offered`, `upgrade-picked`, `style-kill { kind }`,
   `overdrive-started`, `overdrive-ended`, `storm-front { front }`, `enemy-stalled` (harness only).
   B1 (`slice/ballistics.mjs`) fixes the shell events: every shell–tank contact is
   `armour-hit { shell, target, zone, multiplier, damage, ricochet, heading }` with `zone` one of
   `front`, `side`, `rear`; a bounce off armour, steel or rock is
   `shell-ricochet { shell, x, y, heading, speed, surface, target, solid }` with the new heading
   and the shell's speed after the bounce; SP taken
   is v9's `tank-hit` with `sp` in place of `health` and `cause` `shell` or `splash`; a shell that
   stops on a solid is v9's `wall-hit` with `solid`, `material`, `chunk` (the masonry chunk, for
   B2) and `prop`, and `pierced: true` when it went through timber. `shot-fired`, `shots-collided`,
   `shot-expired` and `tank-destroyed` keep their v9 meaning; headings are vectors.
   B3 (`slice/fire-control.mjs`, `slice/ai/`) adds
   `barrel-glint { at, owner, x, y, heading, target }`. An enemy gun emits it `FIRE.glint` s
   before every shot; F1 gives it the quiet placed `turret-servo` cue (the listening pass under
   #175 re-checked it against staying silent). B3 also fixes
   `enemy-stalled { id, x, y, level }`, with `level` the stall-ladder rung. Each `UNITS` row of
   `slice/tuning.mjs` gains `hull` (a `HULLS` key) and `roles`. `GUNS` gains `reload`.
   B2 adds `damage` (the shell's) to `wall-hit` and fixes the world events:
   `chunk-cracked`, `chunk-collapsed` and `chunk-cleared { at, chunk, run, x, y, state, revision }`;
   `prop-triggered { at, prop, kind, state, x, y, … }` when a toy starts to act (a barrel or dump blast
   carries `blast`, a captured emplacement `captured` and `faction`); `prop-settled { at, prop,
   kind, state, revision, x, y }` when it comes to rest; `fire-started { at, fire, prop, x, y, radius,
   until }` and `fire-ended { at, fire, x, y }`; a pipeline section's pair adds `section` and
   `revision` (and `prop` on `fire-ended`), and its first `prop-triggered` carries `section`.
   An awning records `cover-triggered { at, cover, kind, state, x, y }` when fire reaches it
   and `cover-settled { at, cover, kind, state, revision, sightRevision, x, y }` when it has
   burned away. Every event that changed a collider or active cover carries the new
   `worldRevision` as `revision`, otherwise `null` or absent. SP taken by a toy is `tank-hit`
   with `cause` `splash`, `fire`, `crush` or `fall`. Cook-off shells are `shot-fired` with
   `source` `neutral` and `owner` `prop:<id>`; an emplacement's shells carry its `faction`. The
   numbers live in `PROPS`, `MASONRY` and `BURN` of `slice/tuning.mjs`.
   B4 fixes the special, missile, air-support and pickup seams. `slice/special-attacks.mjs` keeps
   v9's serializable attack shape `{ kind, stage, remaining, duration, aim, direction }`; mortar
   and rail timing and damage live in `SPECIALS` in `slice/tuning.mjs`. A mortar aim is the exact
   world point, its blast is B1 `splash`, and a start inside `SPECIALS.mortar.minRange` is refused.
   A rail beam is emitted as `shot-fired` or `enemy-shot-fired` with `special: "rail"` and
   `beam: true`; it is a zero-radius ray at any heading, follows the shell low-cover and cliff
   rules, pierces masonry and timber with `wall-hit { pierced: true }`, and stops at the first
   other full-height solid or opposing tank. Its SP damage uses the normal `armour-hit` and
   `tank-hit` events with `cause: "beam"`. `specialSlotBusy` keeps the one hostile aiming pattern
   or enemy missile rule.
   For those seams `slice/ballistics.mjs` also exports its shape ray, oriented tank ray, hull
   distance and SP damage helpers, and `fireShell` accepts the additive `pierceFront` option used
   only by a heavy-shell pickup: a front-zone hit then uses the target's side multiplier.
   `slice/missiles.mjs` owns the extracted v9 homing projectile. `createMissileState`,
   `createArenaMissileContext`, `stepArenaMissiles` and `stepMissileEffects` are the arena seam:
   full-height solids and the outline stop the missile in the ground plane, while low cover,
   water and tier cliffs never do; arena targets use their oriented tank hitbox and `h` ground
   height. Arena target damage is `tank-hit` with `cause: "missile"` followed by the unchanged
   `missile-impact` event; wall contacts use the arena `wall-hit` shape plus `missile`.
   `slice/bomber-pass.mjs` keeps the v9 bomber and adds `approach`, an ordered ground-plane
   polyline of `[x, y]` or `{ x, y }` points (the bomber's z is the arena y). The aircraft follows
   every segment at its speed and continues on the last heading after the authored end.
   `createArenaBomberPass` derives rectangular despawn bounds from the arena outline but starts
   and stops bombing by the polygon itself. `stepArenaBomberPass` resolves every bomb through B1
   `splash`, so blast damage is `tank-hit` with `cause: "splash"` and full-height solids block it.
   `slice/pickups.mjs` uses canonical pickup types `shield`, `rapid-fire`, `freeze`, `extra-life`,
   `heavy-shell`, `beacon-ward`, `repair` and `support-charge`; the v9 aliases are
   `invincibility` → `shield`, `freeze-enemies` → `freeze`, `eagle-ward` → `beacon-ward`, and
   `missile-strike` or `air-support` → `support-charge`. Collection is circle overlap of the
   pickup radius and tank radius. `firePickupShell` consumes `heavyShell`; a heavy shell whose hit
   zone is front uses the target's side multiplier instead. `absorbBeaconHit` is the objective
   seam for the one-hit ward and emits v9's `beacon-ward-absorbed` because the ward meaning is
   unchanged. Timed pickup effects keep v9's `bonus-effect-applied` and `bonus-effect-expired`.
   C0 (`slice/arena-slice.mjs`, `slice/objectives.mjs`, `slice/ai/director.mjs`) adds
   `phase-changed { at, phase, phases, objective }`; `objective-progress { at, kind, status,
   progress, cause, sp?, spMax? }`, whose `cause` on a settled objective is `spent`,
   `destroyed`, `beacon` or `escaped`; `beat-started { at, phase, beat, units }`; and
   `target-escaping { at, enemy, x, y }`. v9's names keep their meaning:
   `beacon-threatened { at, source, x, y, beacon, shells, enemies }` precedes every hit on the
   beacon and names the threats; `enemy-spawned { at, enemy, unit, variant, role, x, y,
   heading, carrier, marked, phase }`; `enemy-spawn-blocked`; `player-destroyed`;
   `player-respawned`; `missile-strike-started`, `missile-launched`,
   `missile-strike-complete` for the support strike; `beacon-ward-absorbed`;
   `level-complete` with v9's stars; and `game-over { cause }` with `beacon`, `escaped` or
   `lives`.
   E1 adds the loadout's events. The Howitzer's shot is `shot-fired` with `lob: true`, `to` and
   `flight`, and it lands as v9's `mortar-impact` with `owner` and `gun: "howitzer"`. The
   Railgun emits `rail-charge-started { at, owner, shot, x, y, duration }`, then its beam as
   `shot-fired` with `special: "rail"`, `beam: true` and `end`, one `armour-hit` and
   `tank-hit { cause: "beam" }` per tank it reaches (it passes through `GUNS.railgun.pierce`
   of them). Air support uses v9's `air-support-called { at, x, y, heading }`,
   `air-support-complete` and the bomber pass's `bomb-*` and `bomber-*` events. Fortify emits
   `fortify-started { at, x, y, chunks, until }`, v9's `wall-kind-changed` with `chunks`, `kind`
   (`steel`, then `masonry`) and `until`, and `chunk-raised { at, chunk, run, x, y, state,
   revision }` for each chunk it rebuilds once no tank stands in it. Smoke emits
   `smoke-deployed { at, smoke, x, y, radius, until }`. A double-tap burst follows only a
   direct shell.
5. **River kit (D3, #158)** — additions only; v9 and the shapes above keep their meaning.
   The arena spec may carry `look` (`"fort"` or `"forest"` for the river; absent, the view uses
   `biome`), which enters the revision only when present. `water({ shape, depth, flow, name })`
   carries `name`, unique per arena, onto its `water` entry; `flow` is in m/s.
   `ravine({ shape, name })` compiles to a `water` entry `{ depth: "deep", flow: [0, 0],
   ravine: true }` with its banks. `sluice({ at, drains, floods, gate })` names the bodies it
   drains (at least one, never a ravine) and floods (fords), and a gate polyline; it compiles to
   a prop with one wheel collider (`PROPS.sluice`). `tree(options)` is a topple of form `tree`.
   `fogBank(shape)` is a `cover` entry of kind `fog`, a concealment like a canopy.
   `createWorldProps` adds the sluice's extra solids behind the compiled ones: the flood bodies'
   banks (outside bridge decks) and the gate capsules (part `gate`); the drain bodies' compiled
   banks become the sluice's `drain-bank` parts. Every solid added after compilation now starts
   inactive, so the first sync rasterizes the nav around it. The live arena's `water` is a copy
   whose `depth` the sluice rewrites: a drained body is `"dry"`, a flooded ford `"deep"`.
   Sluice `state` is `idle`, `draining`, `drained`, `filling`; the colliders, the live depth and
   the nav flip together at the end of `draining` and of `filling`, each with one
   `worldRevision` bump and `prop-settled`; `draining` and `filling` start with
   `prop-triggered`. A tank in a body whose live depth is deep and off a deck takes `tank-hit`
   with `cause: "drown"` and owner `prop:<id>`. `slice/world-props.mjs` exports
   `sluiceDrained(prop)`, `sluiceClosure(prop)` (0 open … 1 shut), `sluiceWaters(arena)`
   (`[{ prop, drains, floods }]` as water ids) and `waterLevels(arena, state)` (a water id → a
   level offset in metres, `−PROPS.sluice.drop·k` for a drain and `+rise·k` for a flood).
   `slice/kinematics.mjs` exports `currentAt(world, x, y)`, the flow of the ford holding the
   point (live depth `"ford"`), which `driveTank` adds to the position every step for every
   tank; `createWorld` keeps `currents`. `ARENA_VIEW.weather.fog` holds the view's fog-bank
   tuning: as the player's tank nears a bank, `web/arena/weather.mjs` eases the scene fog
   (`set_fog_density`, `set_fog_color`, engine-global, no mesh) to the density that hazes the
   view's focus by `haze` at the camera's distance.
6. **Citadel kit (D4, #159)** — additions only; v9 and the shapes above keep their meaning.
   The arena spec may carry `look` `"forecourt"` or `"foundry"`. `turntable({ at, post, radius,
   axis, spin, period })` is a disc (`PROPS.turntable.radius`) with a drive post outside it;
   `axis` (normalized on compile) is the lane of its first orientation, `spin` is `1` or `-1`,
   and `period` (seconds, or `null`) turns it on its own. It compiles to a prop with the post
   circle and the two low parapet capsules of orientation 0; `createWorldProps` adds the
   parapets of orientations 1–3 behind them (part `parapet`, `dir` = orientation), and only the
   parapets of the current orientation are active while the disc is idle. `slice/arena/compile.mjs`
   exports `turntableParapets(prop, k)` (the two segments of orientation `k`) and
   `turntableTurns()` (4). Turntable `state` is `idle` or `turning` with `index` (0–3) and
   `left` (steps); a shot at the post (or the period) starts a turn with `prop-triggered
   { index, spin, revision }`, and the end of `PROPS.turntable.travel` lays the parapets of the
   next orientation with `prop-settled { index, revision }`; shots while it turns are ignored.
   `crucible({ at, path, width, period, first })` is a vessel circle at `at` and a channel
   polyline `path`; `slice/arena/compile.mjs` exports `crucibleSegments(prop)` and
   `inChannel(prop, x, y, reach)`. Crucible `state` is `cool`, `warning`, `pouring`, `cooling`
   with `next` (time of the next pour); `warning` (`PROPS.crucible.warn` s before the pour)
   and the end of `pouring` each commit the nav with one `worldRevision` bump; `pouring`
   starts with `prop-triggered { until }` and no revision, and every live tank `inChannel`
   takes `tank-hit` with `cause: "pour"` and owner `prop:<id>`. While a crucible is `warning`
   or `pouring` (`crucibleMolten(state)`) the nav cells within half its width plus a tank's
   radius add `NAV_COST.molten`, and the path pull never shortcuts through such a cell; sight
   and fire are unchanged. `slice/world-props.mjs` exports `turntableAngle(prop, state)`
   (radians, the disc's current angle) and `crucibleClock(prop, state, time)`
   (`{ pouring, seconds, total }`). The world keeps `spins` (`[{ prop, x, y, r2, cos, sin,
   rate }]`, the discs turning this step); `slice/kinematics.mjs` exports `spinAt(world, x, y)`
   and `carryTank(world, tank)`, which `driveTank` applies every step: it turns the position,
   heading and velocity about the hub and leaves the turret's world aim alone.
   `slice/ai/steering.mjs` exports `againstSpin(world, tank, dir, throttle)`, which `navigate`
   applies so a steering enemy cancels the carry, and `hazardEscape(planner, tank)`, the
   nearest open cell below the molten cost, which a squad brain takes as its goal while it
   stands in a molten cell (`STEERING.escapeCells` bounds the search). In `web/`, the HUD world
   clock gains kind `pour` (`浇注将至` before, `浇注` during), a crucible's pour takes one
   light-pool pulse slot (`ARENA_VIEW.world.pourPulse`), and the turntable's disc toy is posed
   at `rotation.y = −turntableAngle`.
7. **Siege kit (D5, #160)** — additions only; v9 and the shapes above keep their meaning.
   The arena spec may carry `look` `"harbour"` or `"siege"`. `tide({ at, bars, quays, period,
   first })` names the deep bodies it lays dry at low water (`bars`, at least one) and turns to
   ford depth (`quays`), never a ravine and never a body in both lists; `period` and `first`
   default to `PROPS.tide`, and `period ≥ 2·travel + low`. It compiles to a prop with no
   collider; `createWorldProps` turns the bodies' compiled banks into its `tide-bank` parts,
   inactive while the tide is open. `collapse({ path, side, time })` marks the masonry chunks
   whose midpoints lie within `PROPS.collapse.match` of the polyline `path` (an error when none
   does) and falls to `side` (`1` left of the path's direction, `-1` right) at `time` seconds
   (`time ≥ warn`); it compiles to a prop with `chunks`, `sections` (the chunks' segments in path
   order), `slab` (the sections offset by `wallRadius + reach/2` to the fall side, clipped by
   `inset` at both ends), `length`, `warn` and `at` (the arc-length midpoint), and no collider;
   `createWorldProps` adds the slab as low capsules (part `slab`, radius `PROPS.collapse.rubble`),
   active once it has fallen. `slice/arena/compile.mjs` exports `collapseSlab(prop)` and
   `inFall(prop, x, y, pad)` (on the fall side of a section, within `wallRadius + reach + pad`).
   Tide `state` is `high`, `ebbing`, `low`, `flooding` with `next` (time of the next ebb);
   `ebbing` starts with `prop-triggered { until }` and no revision; the end of `ebbing`, the
   start of `flooding` and the end of `flooding` each commit with one `worldRevision` bump
   (`prop-settled`, `prop-triggered`, `prop-settled`). While the tide is `low` or `flooding`
   (`tideOpen(state)`) the live `water` of its bars is `"dry"` and its quays `"ford"`; while it
   is `flooding` its bodies carry `rising: true`. Collapse `state` is `standing`, `warning`,
   `fallen`; `warning` starts `warn` s ahead with `prop-triggered { until, revision }` and
   sets the prop's live `warning`; the fall kills every live tank `inFall` with
   `tank-hit { cause: "crush", owner: "prop:<id>" }`, clears its chunks (one `chunk-cleared
   { prop, revision: null }` each) and commits chunks and slab with one bump on
   `prop-settled { chunks, revision }`. A tank in a body whose live depth is deep drowns under a
   tide as under a sluice (`cause: "drown"`). The nav cells in a rising body or in a warning
   section's fall reach add `NAV_COST.danger`; `nav.mjs` and `hazardEscape` treat any cost at or
   above `min(NAV_COST.molten, NAV_COST.danger)` as lethal. `slice/world-props.mjs` exports
   `tideOpen(state)`, `tideLevel(state)` (0 high … 1 low), `tideClock(prop, state, time)`
   (`{ open, state, seconds, total }`), `tideWaters(arena)` (`[{ prop, bars, quays }]` as water
   ids) and `collapseClock(arena, state, time)` (`{ prop, warning, seconds, total }` of the next
   section to fall, or `null`); `waterLevels` gives a tide's bodies `−PROPS.tide.drop·k`. In
   `web/`, the tide's bodies form the water layer `water-tide-<prop>`, moved by `position.y`
   to `waterLevels`; `WORLD_PALETTE.bed` and `water` may be overridden by a look's `palette`
   (`bed.bar`, `bed.quay`); the HUD world clock gains kinds `tide` (`退潮将至`, `涨潮将至`)
   and `collapse` (`危墙`, and `城墙将塌` while a section warns, when it wins over the tide);
   `ARENA_VIEW.weather.alarm` (`tint`, `temperature`, `rate`, `mix`, `linger`) drives
   `createAlarm` of `web/arena/siege.mjs`, which pulses `set_tint` and `set_temperature` while a
   section warns and for `linger` s after it falls, then writes the hour's grade back.
8. **Stages 7 and 8 (D9, #165)** — additions only; v9 and the shapes above keep their meaning.
   `objective(name, at, { form })` may carry `form`, and the compiled marker keeps it only when
   present. A breach point and a hold zone carry `form` (`null` when absent), and a strongpoint
   tank carries its point's `form`; `viewKindOf` poses a strongpoint as its `form`, else
   `strongpoint`, and `OBJECTIVE_VIEW_KINDS` gains `winch` (stage 7's winch house, in the
   forecourt palette, its steel shutter on the front). `arenaMarkers(sim)` gains
   `zones: [{ name, state, fill }]` over the stage's hold phases, `state` one of `idle`,
   `active`, `contested`, `held`; `createMarkerViews` stands a foundry relay pylon on every
   objective marker of form `relay` and gives it the material `marker`, `live`, `warning` or
   `held`. A hunt objective takes `marks` (default 1) and keeps `targets`, `marks` and `down`:
   `markTarget` takes up to `marks` units, the hunt is won when `down ≥ marks`, `target` is the
   first live mark, `markers` lists every live mark and `sp`, `spMax` and `progress` sum them;
   the HUD marks every unit in `targets`. The director accepts a hunt phase that marks one
   unit, or two that both have role `twin`; `phaseMarks(phase)` counts a phase's marks.
   `ROLE_NAMES` gains `twin` (numbers in `ROLES.twin`): the lower id leads as a bulwark at
   `lead` throttle and waits while its mate is off its stern by more than `together` and at
   most `wait` m; the other docks `gap` m behind it facing away, through `brain.dock`, turning
   in place and then creeping along its axis. A docking follower's action carries `hold`,
   as the player's already may, so it can back onto the stern. `slice/ai/roles.mjs` exports `twinMate`,
   `twinStern`, `twinsApart` and `twinsTogether`. The state gains `twins` (`null`, or
   `{ together, split }`) and a tank `spunAt` and `moltenAt`, the last time a turntable carried
   it and it stood on a molten cell. A formed pair that comes apart emits
   `twins-split { at, enemies, cause, x, y }` when a twin was turned (`turntable`) or stood in
   the pour (`pour`) within the last `ROLES.twin.cause` s; drifting apart emits nothing. A split
   pair that docks again emits `twins-joined { at, enemies, cause, x, y }`. F1 plays them as
   `duel-break` and `duel-close`. In the harness the hunter bot runs the hunt action in a hunt
   phase, as the defender and the objective bots do; the breach bot fires on the nearest
   visible enemy before the strongpoint, circles by the flank point when it stands in front of
   a strongpoint, and steps round a strongpoint that screens its threat.
9. **Stages 9 and 10 (D10, #166)** — additions only; v9 and the shapes above keep their meaning.
   A tank may carry `length` and `width` (m); `rayTank`, `rayTankHitbox` and the hull distance
   of `splash` use them in place of `HALF_LENGTH`/`HALF_WIDTH` when present. A tank may carry
   `gunners`, a list of shell owners: a hit from any other owner deals nothing and emits
   `tank-hit { damage: 0, blocked: true, immune: true }`. `emplacement({ …, crew })` with
   `crew: true` is a capture emplacement that keeps `crew: true` in its compiled prop; its live
   state gains `manned` (a tank of the holding faction alone on the pad), a player-held crew gun
   fires only while `manned`, and a crew gun reloads in `PROPS.emplacement.crewReload` s. The
   context gains `pads` (the pads of the crew emplacements, in prop order). A hunt objective
   may carry `gunboat: { stations }` (two or more points on the water); the director then wants
   no marked unit in that phase. `beginPhase` creates `state.gunboat` (`null` otherwise) with
   `createGunboat(world, spec, { id, gunners })` of `slice/objectives.mjs`: an enemy tank of
   unit `gunboat`, armour `structure`, no gun, `OBJECTIVES.gunboat.length`×`width`, `gunners`
   the crew guns' `prop:<id>` owners and `sp` = `salvos` × the emplacement gun's damage; it is
   marked as the hunt's target and joins the live tanks. `stepGunboat(boat, view, events)` sails
   at `speed` from station to station (no nav, no collision), moors `hold` s at each, and
   `mark` s after mooring marks the player's position (else a crew pad) with
   `gunboat-marked { at, enemy, x, y, radius, until, salvo }`; `warn` s later it emits
   `gunboat-shelled { at, enemy, x, y, radius, salvo }` on the same ground and splashes `damage`
   within `blast`, sparing enemies. The boat keeps `stations`, `station`, `moored`, `salvo` (marks
   so far) and `mark` (`null` or `{ x, y, until, salvo }`). F1 plays the events as `warning` and
   `mortar-blast`. The objective view gains `nav`, and an escort convoy also waits
   (`cause: "blocked"`) while the point it looks ahead to is lethal and its own cell is not, so
   it holds at a flooded tide bar and moves on at low water. Steering: a navigator whose route
   is `ROUTE_NONE` no longer `wants` to move, so a tank cut off from its goal (a raised
   drawbridge over high water) holds instead of climbing the stall ladder. In the harness the
   escort bot steps ahead of the convoy to `clearAhead` m up its path when it blocks the road,
   and in a gunboat hunt the hunter, defender and objective bots stand on the pad of the crew
   gun nearest the boat (`padSlack`), leave marked ground by `blast + markClear` and fire on
   the nearest visible enemy. Stage 10's breach points carry `form: "battery"`. In `web/`,
   `OBJECTIVE_VIEW_KINDS` gains `convoy` (allied; harbour palette by default, courtyard palette
   when the arena look is courtyard), `gunboat` (harbour palette)
   and `battery` (siege palette); `capturePoses` poses a live gunboat; the game poses the player
   view by `id`, not by faction, so the allied convoy gets its own view; `web/arena/shelling.mjs`
   draws one ring of radius `blast` on the marked ground that brightens until the salvo lands;
   the HUD labels the boat `炮艇` and marks the ground `炮击` (kind `threat`); `aimStop` stops on
   the gunboat. `ARENA_HUD.maxPips` (10) caps a structure's pip row: a structure whose SP
   exceeds `spPerPip × maxPips` folds `spMax / maxPips` SP into each pip, so the two batteries
   of 400 SP and the stage 7 winch houses of 380 SP no longer overflow the HUD. Stage 10 has
   two phases (defend, then breach); its boss gate and duel floor
   stand ready for D13 (#169) to add the boss phase.
10. **The Ghost (D8, #164)** — additions only; the shapes above keep their meaning. A hunt beat
   unit authored `role: "ghost"` (a `ROLES` key) spawns with `ghost: true`. A ghost tank is
   `hidden: true` whenever `concealedAt(arena, x, y)` (exported by `slice/nav.mjs`, the id of
   the covering canopy or fog entry, else `null`) is not `null` and its `revealUntil` has
   passed; a ghost that commits a special holds `revealUntil` through the attack plus
   `GHOST.reveal` s. The sim emits `ghost-hidden { at, enemy, x, y }` and
   `ghost-revealed { at, enemy, x, y }` on the flip, and `ghost-track { at, enemy, x, y, fx,
   fy }` each `GHOST.trackStep` m it moves while concealed; the view drops `hidden` tanks from
   the poses, the HUD and the aim line, and draws `ghost-track` decals that fade over
   `GHOST.trackFade` s. `ctx.visible(a, b)` reports a pair seen when `canSee` does or when one
   member is a ghost that is not `hidden`, so a concealed ghost cannot be auto-aimed and a
   revealed one can.
11. **The Warden (D11, #167)** — additions only; v9 and the shapes above keep their meaning.
   `createArenaSlice(stage, { phase })` starts at that phase index (default 0), and
   `createArenaSession` and the arena page's `?phase=N` (1-based) pass it on. A hunt objective
   may carry `boss` (one of `DUEL_ENCOUNTERS` of `slice/duel.mjs`, so far `warden`); the
   director then accepts the phase with no beats, wants no marked unit, and requires the arena's
   `boss` (gate and duel floor). `beginPhase` creates `state.duel` (`null` otherwise):
   `{ encounter, stage, t, boss, phase, phases, gate, floor, escorts, navigator, seen, moving }`
   with `stage` one of `waiting`, `incoming`, `entrance`, `fight`, `break`, `finale`, `done`.
   It waits for the intermission and an empty field (at most `DUEL.wait` s), emits
   `boss-incoming { at, encounter, x, y, duration }`, spawns the boss at the gate
   `DUEL.incoming` s later (`enemy-spawned` with `unit: "warden"`, `variant: "boss"`,
   `marked: true`), drives it onto the floor (`duel-entrance-completed`, at most `DUEL.entrance`
   s), breaks the phase at each `WARDEN.thresholds` SP (`duel-phase-broken { phase, duration,
   shellsCleared }`, then `boss-phase-changed` `DUEL.phaseCue` s later) and ends with
   `duel-finale-started` and, `DUEL.finale` s later, `tank-destroyed` and
   `boss-destroyed { encounter, cause }`. Enemy shells are cleared at a break and the finale;
   escorts follow `WARDEN.escorts` (empty for the Warden, as for v9's guard). A tank may carry
   `spFloor`: `applyDamage` deals no more than `sp − spFloor` and never destroys it, and the
   `tank-hit` event reports the damage dealt. A tank may carry `weak` (per-zone multipliers that
   replace its armour class's) and `grille { cos, multiplier }` (a rear hit within that cone
   of the stern axis takes `multiplier`); `zoneMultiplier(tank, armor, zone)` of
   `slice/ballistics.mjs` reads `weak`, and `armour-hit` gains `grille` on a tank that has one.
   `UNITS.warden` (armour `fortress`, front arc 75°) rides the new hull `HULLS.casemate`; a hull
   may carry `slowTurnBoost`, which replaces `DRIVE.slowTurnBoost`. The Warden keeps
   `warden { attack, cycle, pause, tracks, stopped, stunned, stun, sunk, lastHit }`; `attack`
   is `{ kind, stage, t, aim, shots, fired, glints, lock, line, run }`, `kind` one of `shot`,
   `double`, `charge`, `stage` one of `aim`, `run`, `recover`. Every attack starts with
   `duel-commitment-started { kind, phase, duration, heading }`; each shell is preceded by a
   `barrel-glint` `FIRE.glint` s earlier and leaves along the lock taken at the first glint.
   The charge's `line` (`chargeLine(ctx, tank, length)`) runs to the first non-masonry solid
   facing it and names it in `solid`; `warden-charge { to, heading }` starts the run, the blade
   flattens the masonry ahead (`flattenChunks(ctx, state, ids, events, at, by)` of
   `slice/world-props.mjs`, one `chunk-cleared` each with `by`), and
   `warden-charge-ended { cause, stunned, travelled }` ends it with `cause` one of `spent`,
   `ram` (4 SP to the player, `tank-hit { cause: "ram" }`), `pylon` (a steel solid),
   `abutment` (a standing bridge's own solids), `blocked` or `track`; `pylon` and `abutment`
   stun for `WARDEN.charge.stun` s. Three side hits on one track (`warden-track-hit { track,
   hits, of }`) stop the Warden for `WARDEN.track.stop` s. Each stun or stop is a weak window
   (`duel-weak-window-opened { cause, duration }` and `-closed`). A fall from the span
   (`tank-hit { cause: "fall" }`) sinks it: the phase breaks and the finale follows. The pause
   between attacks is drawn from the sim's seeded random in `WARDEN.pause`. `arenaView(sim)`
   gains `duel` (`null`, or the duel's stage, phase, boss id, attack summary with `locked` and
   `line`, `stunned`, `stopped`, `tracks` and `sunk`). Stage 4 gains two steel pylons
   (`CANAL_PYLONS`) and the phase `{ objective: { kind: "hunt", boss: "warden" }, beats: [] }`.
   In the harness: the bot `front` holds `DUEL_SIM.frontRange` m off the boss's bow and fires
   when aligned; `runDuelTable({ stage })` and `formatDuelTable` play `DUEL_SIM.bots` from the
   boss phase (`slice/arena-table.mjs --stage 4 --duel`; `--phase N` starts any table or sweep
   at phase N); `runArenaStage` records the duel events in `duel`; the stage sweep tracks the
   boss's stall through `state.duel.navigator`; and the hold bot fights as the hunter does once
   its last zone is held. In `web/`, `BOSS_VIEW_KINDS` is `["warden"]` (four meshes: hull with
   blade and stern grille, tracks, the fixed gun as the turret mesh);
   `web/arena/duel-lines.mjs` lays a dashed aim line along the bow while a shot aims and a
   chevron strip over the charge line while the charge aims and runs, by transform and material
   only; the HUD objective names the boss (`桥头守卫`) and shows its SP; callouts announce
   `boss-incoming` and each weak window; `ENEMY_LOOKS` gains `warden`; F1 plays
   `warden-charge` as `overdrive`, a stunning `warden-charge-ended` as `steel-break` (else
   `tank-clank`) and `warden-track-hit` as `weak-hit`.
12. **The Marshal (D12, #168)** — additions only; v9 and the shapes above keep their meaning.
   `DUEL_ENCOUNTERS` gains `marshal`. `DUEL_SPECS` of `slice/duel.mjs` maps each encounter to its
   tuning (`WARDEN`, `MARSHAL`), and `state.duel.phases` and the harness's event order come from
   `spec.phases.length`. `BOSS_KINDS` of `slice/bosses.mjs` is the one table the slice reads
   per boss; `bossKind(encounter)` returns `{ spec, create, action, beforeDrive, afterDrive,
   fire, impact, hits, interrupt, phase, broken, down, cause, summary }`, and `arena-slice.mjs`
   names no boss. `UNITS.marshal` (armour `fortress`, SP 120, gun `power`, front arc 75°) rides
   the new hull `HULLS.launcher`. The Marshal keeps `marshal { attack, cycle, pause, racks,
   sunk, lastHit }`, where `racks` is `[{ side: "left" | "right", lost }]`. It carries
   `spFloor` (`MARSHAL.racks.sp` × (live racks − 1)). A damaging hit that reaches the
   floor loses the rack on the hit's lateral side (the remaining rack otherwise) and emits
   `marshal-rack-lost { enemy, rack, racks, x, y, cause }`. The first lost rack breaks the
   phase and the second starts the finale. `weak` is `MARSHAL.weak` (side 0.5, rear 1). `attack`
   is `{ kind, stage, t, … }` with `kind` one of `shot` (`aim`/`recover`, as for the Warden),
   `reposition` (`stage: "move"`, `to`, with `marshal-reposition { to }`: a free nav cell
   sidestepped 30–110° off the bow, 3–4.5 m out) and `volley` (`warn`, `launch`, `open`;
   `count`, `launched`, `racks`). A volley starts with `duel-commitment-started { kind:
   "volley", duration, count, racks }`. It launches `MARSHAL.volley.perRack` homing missiles
   per live rack (so a lost rack halves the volley) through `launchHomingMissile`, each with
   `missile-launched { source: "enemy", owner, rack }`. It then opens the stern: `weak.rear`
   becomes `MARSHAL.racks.multiplier` for `MARSHAL.racks.open` s, between
   `duel-weak-window-opened { cause: "racks", duration, racks }` and
   `duel-weak-window-closed { cause: "racks" }`. A missile may carry `bodies` (tanks it can strike
   besides its target). `arenaMissileContact` skips the source body until `missile.clear` is
   set (the first step whose segment misses it), so a missile led back into the Marshal
   strikes it. `hitTarget` receives the contact as a fifth argument, and `missile-impact` gains
   `struck`. A phase break and the finale clear enemy missiles
   (`missile-expired { cause: "cleared" }`), and `duel-phase-broken` and `duel-finale-started`
   gain `missilesCleared`. `player-destroyed` gains `phase`, so a medal clause can name one
   phase. `arenaView(sim).duel` spreads `kind.summary(boss)`; the Marshal's is `{ attack
   { kind, stage, t, aim, locked, to, count, launched }, racks [{ side, sp, max, lost }], open,
   sunk }`. Stage 7 gains the phase `{ objective: { kind: "hunt", boss: "marshal" }, beats: [] }`
   (par 195), and its unbroken medal counts losses in phase 0 only. In `web/`,
   `BOSS_VIEW_KINDS` is `["warden", "marshal"]`: four meshes, namely a wide low hull with a
   radar mast, the tracks, a small turret and its barrel. `web/arena/marshal-racks.mjs` draws
   the two racks by transform and material only. They lift and glow red through the volley
   warning, and their stern hatches swing open in gold for the weak window. A lost rack leaves
   the scene children-first. `snapshot()` reports `{ shown, racks, mode, tone, warns, opens,
   lost }`, and the arena snapshot carries it as `marshalRacks`. `duel-lines.mjs` draws the
   Marshal's aim line over `MARSHAL.range`. The HUD names `导弹元帅` and calls `导弹齐射`,
   `弹架打开 · 打尾部` and `击落弹架`. F1 plays the volley commitment as `warning`,
   `marshal-reposition` as `tank-clank` and `marshal-rack-lost` as `steel-break`.
13. **The Crown (D13, #169)** — additions only; v9 and the shapes above keep their meaning.
   `DUEL_ENCOUNTERS`, `DUEL_SPECS` and `BOSS_KINDS` gain `crown` (`slice/crown.mjs`). A
   tank may carry `body`, its collision radius, which `staticPenetration`, `resolveStatic` and
   `separateTanks` of `slice/kinematics.mjs` read instead of `TANK.radius`. A tank may carry
   `gap { x, y, cos, multiplier }`: a shell that strikes it from outside the cone of half-angle
   `acos(cos)` around the unit bearing `(x, y)` (`inGap(tank, x, y)` of `slice/ballistics.mjs`)
   is stopped with `armour-hit { collar: true, damage: 0 }`; one inside deals
   `damage × multiplier`, and a zero multiplier ricochets a shell that has bounces left.
   `armour-hit` on such a tank carries `collar`. `UNITS.crown` (armour `fortress`, SP 120, gun
   `power`, front arc 75°) rides the new hull `HULLS.crawler` (1.8 m/s, 35°/s). `CROWN` holds
   its size (`length`, `width`, `body`), its three phases' SP (`sp`) and `weak`, the
   collar (240° at 25°/s), the corner turrets, each phase's attack cycle (`phases`), the
   escorts of phase 3 and the attacks `salvo`, `sweep`, `barrage`, `volley` and `missile`. The
   Crown keeps `crown { attack, cycle, pause, collar, turrets, goal, hold, mark, marks, sweeps,
   lastHit }`; `collar` is the gap's hull-relative angle in radians, and `turrets` is
   `[{ index, sp, max, lost }]` at `turretPoint(tank, index)` (the corners `[1,1]`, `[1,-1]`,
   `[-1,-1]`, `[-1,1]` of bow and starboard, inset `CROWN.turrets.inset`). `gapHeading(tank)`
   and `turretInGap(tank, index)` read the collar. In phase 1 the hull takes damage only
   through the gap, and only while a live turret stands in it; the damage goes to the nearest
   such turret (`crown-turret-lost { enemy, turret, turrets, x, y, cause, bounced }` at 0 SP)
   and `sp` is reset to `spFloor` plus the turrets' SP, so no other hit counts. The last turret
   breaks the phase and the collar (`gap`) is removed. Phase 2 takes damage on the sides and
   rear, phase 3 on the rear (×2) only; the finale follows at phase 3's floor. Every attack
   starts with `duel-commitment-started { kind }` (`salvo`, `sweep`, `barrage` or `volley`);
   `salvo` and `volley` need sight of the player. A salvo fires one shell per live turret from
   its turret point, each after a `barrel-glint` carrying `turret`. A sweep warns at `from` for
   `CROWN.sweep.warn` s, then turns a beam a full circle at `CROWN.sweep.turn`°/s
   (`crown-sweep-started`, `crown-sweep-ended`); `beamTrace(ctx, tank, ux, uy, length)` stops at
   the first full-height solid, a masonry chunk that blocks it is flattened once the beam has
   passed (`crown-beam-blocked { chunk, solid }`, then `chunk-cleared` with `by`), and a tank
   on the beam is hit once per sweep (`crown-beam-hit`, `tank-hit { cause: "beam" }`). A
   barrage sets `crown.mark { x, y, until, salvo, radius }` on the player
   (`crown-shelling-marked`) and lands `CROWN.barrage.warn` s later (`crown-shelled { hits }`).
   A volley launches homing missiles from the stern (`missile-launched` with `launcher`). Beam
   and barrage damage land in the `impact` hook. `boss-phase-changed` gains `encounter`.
   `arenaView(sim).duel` spreads the Crown's summary `{ attack { kind, stage, t, aim, angle,
   from, turn, swept, end, count, launched }, collar { x, y, open } | null, turrets [{ index,
   sp, max, lost, inGap }], mark, core, sunk }`. Stage 10's boss gate moves to the east, and it
   gains the phase `{ objective: { kind: "hunt", boss: "crown" }, beats: [] }` (par 300); its
   unbroken medal counts losses in phases 0 and 1 only, and the stage is the campaign's last.
   In the harness, the hunter rides the collar's gap (`CROWN_SIM`), takes the stern once the
   sides close, and steps out of marks and the beam's reach. In `web/`, `BOSS_VIEW_KINDS` gains
   `crown`: four meshes, namely a stepped deck and keep with merlons, a bow blade, the stern
   panel and four corner bases, the tracks, and a drum turret with twin rails.
   `web/arena/crown-view.mjs` draws, by transform and material only, the 240° collar yawed to
   the gap (it sinks and leaves after phase 1), the four corner turrets (gold in the gap, red
   while a salvo aims, each leaving when lost), the stern core (dim, then pulsing gold when the
   rear is weak) and a world-frame beam strip (dim at `from` while it warns, bright along
   `angle` out to the beam's `end`). `snapshot()` reports `{ shown, collar, turrets, exposed,
   core, beam, beamAngle, drops, lost, warns, burns, opens }` as the arena snapshot's
   `crownView`. A second shelling ring with the Crown's radius and warning shows `crown.mark`
   (`crownShelling`). The HUD names `城堡王冠` and calls `光束横扫`, `击毁角炮`, `护盾落下` and
   `核心开启 · 打尾部`. F1 plays the sweep and volley commitments as `warning`,
   `crown-turret-lost` as `steel-break`, `crown-sweep-started` as `rail-charge`,
   `crown-sweep-ended` as `duel-close`, `crown-beam-blocked` as `masonry-crack`,
   `crown-beam-hit` as `rail-crack`, `crown-shelling-marked` as `warning` and `crown-shelled`
   as `mortar-blast`.
14. **Balance and pacing (F3, #178)** — additions only; v9 and the shapes above keep their
   meaning, and only values change in the stages. `slice/sim-harness.mjs`:
   `createStageBot("stage")` (`STAGE_BOT`) plays each phase with the bot of its objective
   (`escort`, `breach`, `hold`; `hunter` otherwise) and steps out of a mortar mark;
   `runArenaStage` takes `medals: true` and then returns the earned medal ids as `medals`;
   `CAMPAIGN_SIM` holds the bands, the duel targets and the par rule; `campaignBand(number)`,
   `suggestedPar(p75, previous)`, `runCampaignTable({ registry, seeds, seedBase, seconds })`
   and `formatCampaignTable(table)` build the campaign table, which `slice/arena-table.mjs`
   prints with `--campaign`. `slice/kinematics.mjs` adds `placeClear(world, tank)`: a tank
   overlapping a solid is moved to the nearest free point on its tier, searched in rings of
   `COLLISION.clearStep` out to `COLLISION.clearReach` (eight directions a ring, the one most
   along the contact normal first); a topple or falling wall section calls it for every tank
   that survives the fall. Stage units carry `carrier: "support-charge"` (one per stage). A
   Railgun trigger while the gun charges is ignored. `UNITS.crown` has SP 84, `CROWN.sp` is
   `[24, 32, 28]`, phase 3 brings one escort and the sweep deals 3; the pars are in §10.2.
