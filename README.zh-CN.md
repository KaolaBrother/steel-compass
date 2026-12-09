# 3D 坦克大战

**[English](README.md) | [简体中文](README.zh-CN.md)**

经典游戏《坦克大战》（Battle City）的 3D 重制版，以单一浏览器构建的形式发布，运行在
vrpai WebGPU/WASM 引擎上。十张手工设计的关卡承载从阳光下的砖墙庭院到夜间围城的一整天
战斗。与引擎无关的模拟逻辑位于 `slice/`，WebGPU 渲染、输入与界面位于 `web/`；所有坦克、
墙体、道具与特效均由代码程序化生成，仓库不导入任何 3D 模型。

本页描述
[`ec1d46d`](https://github.com/KaolaBrother/3dbattlecity/commit/ec1d46d2ecf58202f8b8037930ff9e5a5b4cb1c8)
（#115 验证合入版本）的构建。此后的文档提交不改变游戏。改版前后的
[截图册](docs/redesign-captures/README.md)与改游戏前应读的
[设计记录](docs/design.md)分别记录视觉与规则。

旧版 Godot 4.4 工程（`project.godot`、`scenes/`、`scripts/`）已在完成对齐与干净检出验证后，于
[#7](https://github.com/KaolaBrother/3dbattlecity/issues/7) 中移除。最后可用的版本记录见下文
「Godot 基线（历史复现）」。

## 运行浏览器版本

环境要求：

- macOS，以及支持 WebGPU 的浏览器。已在 macOS 27.2.1 + Chromium 158（`apple metal-3`，
  非回退适配器）上验证；页面的 WebGPU 要求提示也接受 Safari 18 及以上版本。
- Node.js >= 20.19 与 `openssl`（macOS 自带），用于本地 HTTPS 服务器。

在干净检出中运行：

```sh
cd web
npm install
npm run serve
```

打开 <https://localhost:8443> 并接受自签名证书提示。首次运行 `npm run serve` 会把证书写入
`web/.certs/`（已被 gitignore）。`PORT=<端口> npm run serve` 可更换端口。`?stage=N`
（或 `?level=N`）直接打开第 N 关；不带参数时进入战役菜单。`?quality=lite` 或
`?quality=full` 可强制画质档位，`?unlock=all` 为测试打开全部关卡。

安装只会解包 `web/vendor/` 中两个固定版本的 vrpai 压缩包，没有其他构建步骤。

## 操作

| 操作 | 键盘 | 触屏 | 手柄 |
| --- | --- | --- | --- |
| 移动 | 方向键或 WASD | 屏幕方向键 | 十字键或左摇杆（0.5 死区） |
| 开火 | 空格或回车 | FIRE 按钮 | 按钮 0（A/Cross） |
| 导弹打击 | M | 导弹按钮 | — |
| 空中支援 | N | 轰炸机按钮 | — |
| 暂停 | Escape 或 P | `暂停` 按钮 | Start |
| 菜单 | Tab 或方向键切换焦点，回车确认 | 点击 | 十字键/摇杆切换焦点，A 确认 |

导弹打击与空中支援是充能能力：每拾取一个导弹打击或空中支援加成箱增加一格，最多两格，未
充能时按钮不可用。触屏的两个能力按钮以两个充能点显示当前格数，位于 FIRE 旁。声音开关在
菜单页脚、游戏 HUD 和暂停面板中都是同一个按钮。暂停面板提供 `继续`、`重新开始`、`地图`
和声音开关。任意按键、点击或手柄按键会跳过开场卡或结算计数，该次输入不会触发其他动作。

## 十个关卡、五个生物群系、一天

| 关卡 | 生物群系 | 一天的时段 | 首领 |
| --- | --- | --- | --- |
| 1–2 · 砖墙庭院 · 老城小巷 | 砖墙庭院 | 清晨 → 上午 | — |
| 3–4 · 沙漠碉堡线 · 运河大桥 | 沙漠前哨 | 正午 → 黄金时刻 | 桥头守卫（第 4 关） |
| 5–6 · 河畔要塞 · 暮色森林 | 河畔要塞 | 黄昏 → 蓝调时刻 | — |
| 7–8 · 钢铁城门 · 铸造厂火线 | 钢铁城堡 | 阴云傍晚 → 夜晚 | 导弹元帅（第 7 关） |
| 9–10 · 月下港湾 · 最后的围城 | 夜间围城 | 月光 → 火光与警报 | 城堡王冠（第 10 关） |

三场首领决斗分别在第 4、7、10 关。每关都是手工设计的 13×13 棋盘，拥有自己的地标、战术
主题、敌方编成和标准时间（par）。

以下四张 440×956 手机截图取自 #115 的截图册：

| 第 1 关 · 砖墙庭院 | 第 4 关 · 沙漠前哨，首场决斗 |
| --- | --- |
| ![第 1 关 440×956](docs/redesign-captures/after/stage01-440x956.jpg) | ![第 4 关 440×956](docs/redesign-captures/after/stage04-440x956.jpg) |
| **第 7 关 · 钢铁城堡，第二场决斗** | **第 10 关 · 夜间围城，最终决斗** |
| ![第 7 关 440×956](docs/redesign-captures/after/stage07-440x956.jpg) | ![第 10 关 440×956](docs/redesign-captures/after/stage10-440x956.jpg) |

[截图册](docs/redesign-captures/README.md)还包含十关的 1280×720 截图、主菜单、战役地图、
结算画面和一场首领决斗，每项都有同一确定性运行下的改版前后对照。

## 游戏内容

- 十张 13×13 关卡、五个生物群系；每关有 15–22 个单位的编成，最多同时四个在场。七种敌人
  （普通、快速、重炮、装甲、迫击炮、轨道炮、盾墙）以游荡、追猎或突袭意图进入；三个首领
  以决斗形式登场，有入场、承受双倍伤害的弱点窗口、阶段转换和终场。
- 可摧毁的砖墙、不可摧毁的钢墙、阻挡坦克但允许炮弹穿越的水面，以及坦克与炮弹都能通过、
  但会遮蔽其下单位的树冠。老鹰基地被摧毁即结束本局。
- 八种加成箱：无敌（6 秒）、连发（8 秒）、冰冻敌军（4 秒）、重型炮弹（三发，伤害 +1）、
  老鹰护盾（12 秒钢墙环，结束后恢复为砖墙）、额外生命、导弹打击充能和空中支援充能。
- 每局三条命，额外生命最多九条，无损通关最多五条。四秒内连续击杀可把倍率提升到 ×5；
  每关对无损、限时达标和围墙完好分别给分。通关得一星，无损再加一星，限时达标得第三星。
  每关记录最佳得分、最佳用时和星级，通关第 N 关解锁第 N+1 关。
- 主菜单立体场景、战役地图、关卡开场、暂停、结算和游戏结束界面采用统一中文界面，HUD
  显示生命、生命值、得分、连击、剩余敌人和首领血条。
- 十套关卡主题沿一天推进，最多八盏动态灯，`full`/`lite` 两档画质并可单向自动降档。所有
  模型、贴图、特效和音乐都在本地程序化生成或内置，不从 CDN 获取。

确切的规则、表格与对应代码见[设计记录](docs/design.md)。

## 支持的设备与验证

十关整合版本已在
[#115](https://github.com/KaolaBrother/3dbattlecity/issues/115) 中验证：从菜单通关全部十关，
包括第 4、7、10 关的决斗，WebGPU 验证消息和未捕获错误均为零；macOS WKWebView 夹具能加载并
绘制每一关；各生物群系和每场决斗的中途存档都能无差异恢复。验证使用代理配置，不是物理设备：

- 手机档：440×956、3 倍像素比、CPU 降速 4 倍。`full` 的 p95 为 9.5–14.0 ms，预算 16.7 ms。
- 平板档：1280×800、CPU 降速 6 倍。`full` 的 p95 为 13.8–34.3 ms，预算 33.3 ms；第 6 关
  有一次在机器高负载下测得 34.3 ms，最重的关卡会自动降档到 `lite`。

物理 iPhone/iPad 运行是 Owner 在发布后按 #115 记录的步骤。vrpai 交付路线、模拟配置与低端
平板分析见 [`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md)。

## 项目结构

- `slice/` — 与引擎无关的模拟及测试：`game-slice.mjs`、`campaign.mjs`、`encounters.mjs`、
  `enemy-intent.mjs`、`stage-layouts.mjs`、`stage-rules.mjs`、`stakes.mjs`、
  `campaign-snapshot.mjs`、`campaign-map.mjs`、`sim-harness.mjs`、`replay.mjs`、
  `bomber-pass.mjs`、`screens.mjs` 与 `fixtures/`；其余模块与测试位于同一目录。
- `web/` — WebGPU 渲染、输入与界面：`main.js`、`input.mjs`、`screens.mjs`、`hud.mjs`、
  `stage-flow.mjs`、`stage-panels.mjs`、`campaign-map.mjs`、`menu-diorama.mjs`、
  `touch-controls.mjs`、`stage-plan.mjs`、`stage-scene.mjs`、`stage-themes.mjs`、
  `lighting.mjs`、`light-pool.mjs`、`quality.mjs`、瓦片/特效/坦克模块、`biomes/`、
  `audio/`、HTTPS 开发服务器 `serve.mjs`，以及 `vendor/` 中固定版本的 vrpai 包。
- `docs/` — [文档索引](docs/README.md)、设计记录、存档格式规则、改版截图册与历史玩法参考记录。
- `kaola-workflow/` — KPM 工作流配置与生成的上下文（`context.md`）。

## 开发

```sh
node --test slice/*.test.mjs
node --test web/*.test.mjs
node web/stage-report.mjs
```

slice 是不依赖 DOM、引擎或渲染器的纯 ES 模块，浏览器端在 `/slice/` 处加载它。引擎与 SDK
固定在 `web/vendor/vrpai-pin.json`，不会在此重新构建。关卡设计检查随 slice 测试运行；设计
记录说明了这些检查强制执行的规则。

## Godot 基线（历史复现）

Godot 4.4 工程曾作为浏览器版本的对齐参考，已由
[#7](https://github.com/KaolaBrother/3dbattlecity/issues/7) 移除。移植对它的唯一游戏性改动是
#22 的同时触控（`scenes/game.tscn`、`scripts/touch_controls.gd`）。

- **最后可用的 Godot 版本：** `6851309373bef27f97ce7b3b9e4a8c2073305904`（#13 版本）。
  Godot `4.4.stable.official.4c311cbee` 可在该版本无头启动游戏，并运行
  `docs/reference/tile_probe.gd` 直至 `TILE-PROBE-END`，无脚本错误；从该版本到 `5becbb9`
  （#7 之前的最后一个提交）之间 Godot 目录未再变化，因此该区间内任意版本均可复现。
- **未改动的前移植基线：** `ecedce501a15d0558e0e035ee00749e08614936f`；#11 与 #12 的探针
  已验证其可无头启动并运行。

从 git 历史复现步骤：

```sh
git worktree add /tmp/3dbattlecity-godot-6851309 6851309373bef27f97ce7b3b9e4a8c2073305904
Godot --headless --path /tmp/3dbattlecity-godot-6851309 --import   # 首次运行，建立类缓存
Godot --path /tmp/3dbattlecity-godot-6851309                       # 然后按 F5 游玩
```

在该历史检出中运行 `Godot --headless --path /tmp/3dbattlecity-godot-6851309 -s docs/reference/tile_probe.gd` 可重新运行瓦片探针。该基线已退役，不属于发布产物。

## 许可证

本项目采用 MIT 许可证（沿用本 README 历史版本中的声明）。注意：仓库当前没有独立的
`LICENSE` 文件。

## 贡献

欢迎提交问题和改进建议！
