# 3D 坦克大战

**[English](README.md) | [简体中文](README.zh-CN.md)**

经典游戏《坦克大战》（Battle City）的 3D 重制版，以单一浏览器构建的形式发布，运行在
vrpai WebGPU/WASM 引擎上。与引擎无关的模拟逻辑位于 `slice/`，WebGPU 渲染与输入位于
`web/`；所有坦克、墙体、道具与特效均由同一份 slice 在代码中程序化生成，仓库不导入任何
3D 模型。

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
（或 `?level=N`）直接打开第 N 关；不带参数时进入战役菜单。

安装只会解包 `web/vendor/` 中两个固定版本的 vrpai 压缩包，没有其他构建步骤。

## 操作

| 操作 | 键盘 | 触屏 | 手柄 |
| --- | --- | --- | --- |
| 移动 | 方向键或 WASD | 屏幕方向键 | 十字键或左摇杆（0.5 死区） |
| 开火 | 空格或回车 | FIRE 按钮 | 按钮 0（A/Cross） |
| 导弹打击 | M | — | — |
| 空中支援 | N | — | — |
| 暂停 | 屏幕上的 `暂停` 按钮 | `暂停` 按钮 | — |
| 菜单 | Tab 或方向键切换焦点，回车确认 | 点击 | 十字键/摇杆切换焦点，A 确认 |

浏览器版本中导弹打击与空中支援仅支持键盘；触屏只提供移动与开火。

## 支持的设备与验证

所有档位通过 `localhost` 上的 HTTPS 运行同一份产物。

| 档位 | 验证方式 | 结果 |
| --- | --- | --- |
| macOS 桌面 | Chromium 158，原生视口，`apple metal-3` | 已在 #1 三档同版本路线对比中验证 |
| 高端 iPhone 档 | 桌面移动视口/触摸模拟，`440x956` @3x，5 个触点（Owner 策略：模拟器或模拟） | p95 10.10 ms，预算 16.7 ms；冷启动可交互 192 ms |
| 低端 Android 平板档 | 平板视口模拟，`1280x800` @2x，Android 14 UA，6 倍 CPU 降速，另做预算可行性分析（Owner 策略） | p95 10.10 ms（6 倍降速），预算 33.3 ms；冷启动可交互 383 ms；后备缓冲上限 `1821x1138` |

移动端数据来自 #6 在候选版本 `e755065`（合入为 `0555876`）上的 600 秒运行。
[`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md) 记录路线
决定、模拟配置与低端平板的可行性分析。

## 游戏内容

- 10 张手工设计的 13×13 关卡，含战役界面（主菜单、选关、暂停、游戏结束、过关），每关
  20 个敌人、最多同时 4 个
- 四种常规敌人（基本、快速、火力、装甲）以及头目坦克及其追踪导弹
- 可摧毁砖墙、不可摧毁钢墙、水域、树丛掩体与老鹰基地
- 六种加成箱：无敌（10 秒）、老鹰护盾（60 秒速射）、导弹打击（10 枚追踪导弹）、冻结
  敌人（10 秒）、额外生命、空中支援（轰炸机掠过）
- 每关独立的 ElevenLabs 循环背景音乐本地内置，可离线播放；首次输入手势解锁，并由同一个
  声音开关控制
- 程序化 vrpai 网格与实例化关卡场景；不导入模型

## 项目结构

- `web/` — WebGPU 启动层：`main.js`（渲染循环、HUD、视口）、`input.mjs`、`screens.mjs`、
  关卡/坦克/轰炸机/导弹视图、HTTPS 开发服务器 `serve.mjs`，以及 `vendor/` 中固定版本的
  vrpai 包
- `slice/` — 与引擎无关的模拟及测试：`game-slice.mjs`、`campaign.mjs`、`screens.mjs`、
  `stage-layouts.mjs`、`bomber-pass.mjs`、`fixtures/`
- `docs/` — [文档索引](docs/README.md) 与历史玩法参考记录
- `kaola-workflow/` — KPM 工作流配置与生成的上下文

## 开发

```sh
node --test slice/*.test.mjs
node --test web/*.test.mjs
node web/stage-report.mjs
```

slice 是不依赖 DOM、引擎或渲染器的纯 ES 模块，浏览器端在 `/slice/` 处加载它。引擎与 SDK
固定在 `web/vendor/vrpai-pin.json`，不会在此重新构建。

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
