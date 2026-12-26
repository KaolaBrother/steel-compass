# 钢铁罗盘 · Steel Compass

**[English](README.md) | [简体中文](README.zh-CN.md)**

一款以单一浏览器构建形式发布的 3D 坦克游戏，运行在 vrpai WebGPU/WASM 引擎上。一个
故事贯穿五章二十五张手工设计的战场，每章最后一关有首领；每一关都是由可破坏的砖石、
钢铁、沙袋与岩石构成的多边形世界，拥有自己的目标、敌方编制与标志性场面。与引擎无关的
模拟逻辑位于 `slice/`，WebGPU 渲染、输入与界面位于 `web/`；墙体、道具与特效由代码
程序化生成，坦克、首领与目标单位以 Forma 源文件（`web/models/src/`）编写并烘焙为本地的
`web/models/units.glb`，导弹、炸弹与轰炸机烘焙为 `web/models/ordnance.glb`，同时保留程序化构建作为回退。

[设计记录](docs/design.md)是改动游戏前应读的一页参考。
[截图册](docs/capture-book-v2/README.md)收录了首个版本的十关、三个首领与各界面的真实输入
运行截图；先前网格构建的截图册保留在
[docs/redesign-captures/](docs/redesign-captures/README.md) 供参考。

## 在本地运行

需要 Node.js 20.19 或更新版本、npm、`openssl`，以及支持 WebGPU 的浏览器（例如新版 Chrome）。

```sh
git clone https://github.com/KaolaBrother/steel-compass.git
cd steel-compass/web
npm install
npm run serve
```

保持它运行，打开 <https://localhost:8443>。证书是在你自己的电脑上生成的，浏览器会提示一次，
选择继续访问即可。`Ctrl+C` 停止，`PORT=9000 npm run serve` 可换端口。直接双击 `index.html`
打不开，页面必须经过这个服务器。[更多选项](#运行浏览器版本)见下文。

要放到自己的网站上，看[部署指南](docs/deployment.zh-CN.md)。

## 发布

Mac mini 上的 Kaola Archiver 收录了静态站点 `3dbattlecity`，入口为 `web/index.html`。
目录标题从 v10 起为「钢铁罗盘 · Steel Compass」，v1–v9 为「3D 坦克大战」。

合入 `main` 后，3dbattlecity 的 Delegator 请 VRP-Playground 的 Delegator 按该合并提交发布。
VRP-Playground 构建自含静态包，用 `va-admin site import` 导入，逐文件读回核对 SHA-256，
再用 WKWebView 验证受影响的功能。保留上一版供 `va-admin site rollback` 回退。
发布记录保存在 VRP-Playground 的 `Video Archive Server/docs/WEBSITE-ARCHIVE.md`
和 `.kaola/run/site-3dbattlecity-*`。

## 运行浏览器版本

环境要求：

- macOS，以及支持 WebGPU 的浏览器。已在 macOS 27.2.1 + Chromium 158（`apple metal-3`，
  非回退适配器）上验证。
- Node.js >= 20.19、npm 与 `openssl`，用于本地 HTTPS 服务器。

在干净检出中运行：

```sh
cd web
npm install
npm run serve
```

打开 <https://localhost:8443> 并接受自签名证书提示。首次 `npm run serve` 会把证书写入
`web/.certs/`（已 gitignore）。`PORT=<port> npm run serve` 更换端口。

安装会解包 `web/vendor/` 中两个固定的 vrpai tarball，没有其它构建步骤——页面通过
import map 直接运行随附的 ES 模块，且所有模块都按相对 URL 解析，因此在静态主机的
嵌套路径下同样可以游玩。

裸 URL 打开战役地图。查询参数：

| 参数 | 作用 |
| --- | --- |
| `?stage=N` | 直接进入第 N 关 |
| `?run=gauntlet` | 进入远征——通关最后一关后解锁的全部关卡连打，共用生命、改装延续 |
| `?day=YYYY-MM-DD` | 选择远征的日期种子与今日变异 |
| `?mut=<id>+<id>` | 为关卡添加已解锁的突变 |
| `?phase=N` | 从第 N 阶段开始一关 |
| `?seed=N` | 固定本局种子 |
| `?kit=<name>` | 打开试验场套件，`?theme=N` 选择其外观 |
| `?quality=high` 或 `?quality=low` | 强制画质档位（`full` 与 `lite` 仍可作为别名使用） |
| `?unlock=all` | 解锁全部关卡（测试用） |
| `?save=0`（或 `?autosave=off`） | 关闭自动存档 |

## 操作

| 动作 | 键鼠 | 触屏 | 手柄 |
| --- | --- | --- | --- |
| 驾驶 | 点击地面、方向键或 WASD | 拖左摇杆 | 左摇杆 |
| 小炮（无人机） | 自动开火 | 自动开火 | 自动开火 |
| 大炮 | 点击敌人、按空格或点「大炮」按钮 | 点敌人、掩体或空地，或点「大炮」按钮 | 按键 7 |
| 转动炮塔 | — | — | 右摇杆 |
| 布雷（获得改装后） | Shift 或鼠标右键 | 地雷按钮 | 按键 6 |
| 支援 | Q | 支援按钮 | 按键 2 |
| 暂停 | Escape 或 P | 暂停按钮 | — |
| 静音 | 战斗中按 M | — | — |
| 继续存档 | 在存档对应的关卡介绍页按 C | 在同一页点「继续游戏」 | — |

一架小型无人机环绕坦克飞行，自动攻击视线畅通的最近敌方坦克。射程内没有坦克时才打碉堡；
不打油桶等物件；与敌人之间有墙、掩体或地形遮挡时不开火。无人机炮弹伤害为普通炮弹的一半。
画面不显示任何瞄准线、锁定连线或射线。

两门炮按星星自动升级，出战配置卡上显示当前等级和下一级所需星星。无人机 5 星时伤害 +25%、
射速 +15%、射程 +3 米，16 星时增加第二架。大炮 7 星时伤害 +25%、回弹快 0.5 秒、存弹 6 发；
19 星时伤害 +50%、回弹快 1 秒、存弹 7 发。无人机武器单独一栏：机炮（初始）、激光（9 星，
光束瞬间命中视线内的坦克）、极速小导弹（21 星，一次三枚追踪小导弹，越过矮掩体）。
所有无人机武器只伤害目标坦克，不会引爆油桶或物件。

炮塔就是大炮：最多存 5 发充能，每 3 秒回 1 发；每炮消耗 1 发，伤害 9。
砖石、沙袋、木质掩体一炮就开，钢板和岩石打不坏。炮弹在落点周围 1.75 米溅射，
掩体后面的敌人也会受伤；打空地时在点击处爆开。「大炮」按钮显示剩余充能；
没有充能时点击不开炮，按钮会抖动并提示「大炮充能中」。

电脑上点击敌人用大炮打它，点击地面开过去；空格或「大炮」按钮朝炮塔当前目标开炮，
没有目标时向正前方开炮。鼠标不再控制瞄准。触屏上一只手拖左摇杆驾驶，另一只手点屏开炮；
触屏控件在设备使用粗指针或首次触摸后出现。小地图显示己方朝向、敌军、增援入口和任务目标。

## 二十五关、五章

| 关卡 | 章节 | 标题 | 外观 | 时刻 | 首领 |
| --- | --- | --- | --- | --- | --- |
| 1 | 老城 | 集市广场 | 庭院 | 日出 | — |
| 2 | 老城 | 老城弯街 | 庭院 | 晴昼 | — |
| 3 | 老城 | 南门货场 | 庭院 | 日出 | — |
| 4 | 老城 | 双塔大街 | 庭院 | 晴昼 | — |
| 5 | 老城 | 环城铁路 | 庭院 | 日落 | 装甲列车 |
| 6 | 大漠 | 碉堡弧线 | 沙漠 | 晴昼 | — |
| 7 | 大漠 | 白盐湖 | 盐湖 | 晴昼 | — |
| 8 | 大漠 | 绿洲营地 | 绿洲 | 日落 | — |
| 9 | 大漠 | 双峡 | 峡谷 | 晴昼 | — |
| 10 | 大漠 | 运河大桥 | 沙漠 | 日落 | 桥头守卫 |
| 11 | 雾河 | 河畔星堡 | 堡垒 | 日落 | — |
| 12 | 雾河 | 暮色林地 | 林地 | 月夜 | — |
| 13 | 雾河 | 老水坝 | 堡垒 | 日落 | — |
| 14 | 雾河 | 林中三路 | 林地 | 月夜 | — |
| 15 | 雾河 | 雾湖 | 林地 | 月夜 | 蜂巢 |
| 16 | 铁城 | 铸造厂 | 铸造厂 | 月夜 | — |
| 17 | 铁城 | 编组站 | 铸造厂 | 月夜 | — |
| 18 | 铁城 | 外城墙 | 城门 | 阴天 | — |
| 19 | 铁城 | 兵工厂大道 | 城门 | 阴天 | — |
| 20 | 铁城 | 钢铁城门 | 城门 | 阴天 | 导弹元帅 |
| 21 | 围城 | 月下港湾 | 港湾 | 月夜 | — |
| 22 | 围城 | 滩头 | 海滩 | 月夜 | — |
| 23 | 围城 | 断后 | 围城 | 战火 | — |
| 24 | 围城 | 双烽火 | 围城 | 战火 | — |
| 25 | 围城 | 最后的围城 | 围城 | 战火 | 城堡王冠 |

每一关都是手工制作的多边形战场，含一到三个阶段；每个阶段声明一个目标——
`defend`（防守）、`hunt`（猎杀）、`escort`（护送）、`breach`（破袭）、`hold`（坚守）、
`rescue`（救援）、`intercept`（拦截）或 `push`（推线，双方各自出兵）——并以节拍点控制敌军的
入场与触发。首领在第 5、10、15、20、25 关。

## 构建内容

- 每关开战前选择配装：三种车体（先锋、轻骑、堡垒）、六种大炮（主炮、速射炮、
  榴弹炮、磁轨炮、火箭炮——飞得慢、命中处溅射 2.5 米，手榴弹——抛到 12 米内的点击处、范围 3 米）、
  三种无人机武器与四种支援（导弹齐射、空袭、工事、自动炮台）。导弹由基地旁的发射塔打出，一次最多十枚追踪导弹；
  空袭会呼叫轰炸机沿航线投弹；自动炮台放在车前，自己瞄准开火。炮台到第二章由扳手交给你，其余三种从一开始就能用，
  星星可解锁更多车体和火炮。
- 八种由标记敌军携带的补给：护盾、速射、冰冻、重型炮弹、信标守护、维修、
  额外生命，以及共享的支援充能。
- 可分阶段开裂、坍塌的砖石与沙袋掩体，不可破坏的钢铁与岩石，能挡坦克而炮弹
  可以越过的水面，以及会反击的道具——油桶、雨棚、哨塔与可推倒的掩体。
- 勋章可解锁镜像、精英、铁雨、夜战和急行五种突变。通关最后一关后解锁远征，
  全部关卡连打，共用生命、改装延续，按日期种子给出一组今日变异。
- 战役每关开局有三条生命。简单沿用原标准难度。标准每波多一辆坦克，王牌的血量是简单的五倍，五场首领战都有持续增援。四秒内连杀可获倍率加分。
  不损失生命和用时低于标准各有加分。通关得一星，未损失生命得两星，同时快于标准得三星。
  每关记录最佳得分、最佳用时与星级，打赢一关就进入下一关，过了的关可以在章节回顾里重玩。
- 剧情：每关前后有对话，战斗中有电台。主菜单和暂停卡里的「语言」可以把字幕和配音切成中文或英文。
- 伙伴：麻雀标记敌人，扳手修理，铁砧吸引火力，雨燕驾驶救援直升机，优先打击敌方无人机和直升机。可带一名出战，倒下后会归队。
- 关卡介绍、配装卡、暂停、结算与失败界面，全部为中文界面；
  HUD 显示生命、结构点、得分、敌军与目标的危险状态。
- 十套灯光主题，从日出到战火之夜，最多八盏动态灯，`high`/`low` 两档画质：
  按设备自动选择、帧变慢时自动降档，也可由玩家在战役地图与暂停卡上设置
  （画质：自动 / 高 / 低）。所有模型、贴图、特效与音乐提示均为程序化或本地资源，
  不从 CDN 拉取任何内容。
- 存档：自动存档可在关卡中途继续，战绩在浏览器重启后保留。存储键保留
  `3dbattlecity:` 前缀（`3dbattlecity:checkpoint:v2`、
  `3dbattlecity:records:v2`、`3dbattlecity:gauntlet:run`、
  `3dbattlecity:quality:session`）；v2 战绩只从旧版（v9）战绩迁移一次。
  没有可用的 v2 存档时，仍可读取 v1 存档，旧存档只读。

确切的规则、表与代码链接见[设计记录](docs/design.md)。

## 验证

首个版本的十关构建已在
[#179](https://github.com/KaolaBrother/steel-compass/issues/179) 中验证，随后于
[#180](https://github.com/KaolaBrother/steel-compass/issues/180) 完成切换：全部十关
由发送真实按键、鼠标与触摸事件的真实输入驱动程序通关，包括三场首领战，
WebGPU 验证消息为零、未捕获错误为零；关卡中途的存档可无差异恢复；两个 #126 代理
档位守住帧预算——手机档（440×956 @3×，CPU 4× 降速）p95 16.7 ms，平板档
（1280×800，CPU 6× 降速）33.3 ms，最重关卡会自动降到 `lite`。Owner 发布后在 iPhone/iPad
上实测发现新款 iPhone 流畅，而 iPad mini 与较旧的平板卡顿。
[#185](https://github.com/KaolaBrother/steel-compass/issues/185) 测量了 GPU
帧开销，并以设计记录中的 `high`/`low` 设备档位取代了 `full`/`lite` 预设。vrpai 投递路线、模拟档位与低端平板分析见
[`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md)。

## 项目结构

- `slice/`——与引擎无关的模拟与测试：`slice/game-slice.mjs`（战场模拟入口）、
  `slice/arena/`（spec、compile、rules）、`slice/arenas/`（手工关卡与注册表）、
  `slice/ai/`（敌方指挥）、`slice/objectives.mjs`、`slice/loadout.mjs`、
  `slice/pickups.mjs`、`slice/stakes.mjs`、`slice/duel.mjs`、`slice/marshal.mjs`、
  `slice/crown.mjs`、`slice/arena-snapshot.mjs`、`slice/campaign-snapshot.mjs`
  （v1 读取器）、`slice/arena-map.mjs`、`slice/gauntlet.mjs`、`slice/mutators.mjs`、
  `slice/upgrades.mjs`、`slice/medals.mjs`、`slice/sim-harness.mjs`、
  `slice/replay.mjs`、`slice/screens.mjs` 与 `slice/fixtures/`；其余测试与模块
  并列其中。
- `web/`——WebGPU 构建：`web/index.html` 加载 `web/arena/game.mjs`；战场视图、
  界面与输入模块位于 `web/arena/`；共用的特效、模型、音频与主题模块并列于
  `web/`；HTTPS 开发服务器为 `web/serve.mjs`，固定的 vrpai 包位于 `web/vendor/`。
- `docs/`——[文档索引](docs/README.md)、设计记录、存档格式规则、三套截图册与
  历史参考记录。
- `kaola-workflow/`——KPM 工作流配置与生成的 `context.md`。

## 开发

```sh
node --test slice/*.test.mjs web/*.test.mjs
```

slice 是纯 ES 模块，不引入 DOM、引擎或渲染器；浏览器构建以 `/slice/` 引用它。
引擎与 SDK 固定于 `web/vendor/vrpai-pin.json`，永不在此重建。关卡设计检查随
slice 套件一起运行；设计记录解释它们执行的规则。

## 历史

本仓库最初是一个经典坦克游戏的 Godot 4.4 重制；Godot 工程在完成对齐与干净检出
验证后于 [#7](https://github.com/KaolaBrother/steel-compass/issues/7) 中移除，接替它的
网格浏览器构建又在 [#180](https://github.com/KaolaBrother/steel-compass/issues/180)
中让位于战场构建。这段历史解释了 `3dbattlecity` 的仓库名与存档保留的
`3dbattlecity:` 前缀。

- **最后可用的 Godot 版本：** `6851309373bef27f97ce7b3b9e4a8c2073305904`（#13 的
  修订）。Godot `4.4.stable.official.4c311cbee` 可在该版本无头启动游戏；
  直到 #7 之前的最后一个提交 `5becbb9` 之间的任意版本均可复现。
- **未改动的移植前基线：** `ecedce501a15d0558e0e035ee00749e08614936f`。

从 git 历史复现：

```sh
git worktree add /tmp/3dbattlecity-godot-6851309 6851309373bef27f97ce7b3b9e4a8c2073305904
Godot --headless --path /tmp/3dbattlecity-godot-6851309 --import   # 一次，构建类缓存
Godot --path /tmp/3dbattlecity-godot-6851309                       # 然后按 F5 游玩
```

## 许可证

**禁止商用。** 本项目以 [PolyForm Noncommercial License 1.0.0](LICENSE) 公开源代码。

- **允许：** 出于任何非商业目的使用、修改和分享，例如个人游玩、学习、研究和业余项目；
  分享时须附上许可证条款。
- **不允许：** 任何商业用途，许可证没有授予这项权利。

版权归项目贡献者所有，以 [LICENSE](LICENSE) 原文为准。

## 贡献

欢迎提交 Issue 与改进建议！
