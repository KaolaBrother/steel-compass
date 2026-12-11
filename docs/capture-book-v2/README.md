# Capture book v2

Captures of the arena build as it stands before the cutover (F5, #180), made for F4 (#179) on candidate `4ab1667`.

Every frame is from a real-input run of the game page `web/arena.html`, not from a scripted camera:

- Chromium WebGPU in headless Metal mode, `?quality=full&unlock=all`, the stage bot's decisions sent as real key and mouse events at 1280×720 and as real `Input.dispatchTouchEvent` touches at 440×956 (DPR 3, shown here at 440×956).
- Each frame comes from one of the candidate's real-input runs, most from the run that cleared the stage; the frame is taken when the game raises the event it names (a phase six seconds in, a signature prop settling, a boss phase).
- The screens come from the touch driver of the screens check: the map, a stage card, the loadout card, pause, Continue after a reload and the Gauntlet's entry.

Every file is a JPEG of at most 110 KB. The harness is `.kaola/qa/issue-179/harness/` in the canonical checkout (`play179.mjs`, `clear.sh`, `screens179.mjs`, `book.mjs`).

## Stages

### Stage 1 · 集市广场 · 守信标，猎重坦

| | |
|---|---|
| Intro and loadout card · 1280×720, 99 KB | ![Intro and loadout card](img/s01-intro.jpg) |
| Phase 1 · defend · 1280×720, 102 KB | ![Phase 1 · defend](img/s01-defend.jpg) |
| Signature · the bell tower falls · 1280×720, 99 KB | ![Signature · the bell tower falls](img/s01-signature.jpg) |
| Phone · defend · 440×956, 73 KB | ![Phone · defend](img/s01-phone.jpg) |

### Stage 2 · 老城弯街 · 护车队，守天台

| | |
|---|---|
| Intro and loadout card · 1280×720, 97 KB | ![Intro and loadout card](img/s02-intro.jpg) |
| Phase 1 · escort · 1280×720, 100 KB | ![Phase 1 · escort](img/s02-escort.jpg) |
| Signature · the convoy stopped by the tide · 1280×720, 99 KB | ![Signature · the convoy stopped by the tide](img/s02-signature.jpg) |
| Phase 2 · hold · 1280×720, 104 KB | ![Phase 2 · hold](img/s02-hold.jpg) |
| Phone · escort · 440×956, 67 KB | ![Phone · escort](img/s02-phone.jpg) |

### Stage 3 · 碉堡弧线 · 破碉堡，守山口

| | |
|---|---|
| Intro and loadout card · 1280×720, 106 KB | ![Intro and loadout card](img/s03-intro.jpg) |
| Phase 1 · breach · 1280×720, 101 KB | ![Phase 1 · breach](img/s03-breach.jpg) |
| Signature · a battery falls · 1280×720, 66 KB | ![Signature · a battery falls](img/s03-signature.jpg) |
| Sandstorm · 1280×720, 72 KB | ![Sandstorm](img/s03-sandstorm.jpg) |
| Phase 2 · defend · 1280×720, 110 KB | ![Phase 2 · defend](img/s03-defend.jpg) |
| Phone · breach · 440×956, 71 KB | ![Phone · breach](img/s03-phone.jpg) |

### Stage 4 · 运河大桥 · 守桥头 · 桥头守卫

| | |
|---|---|
| Intro and loadout card · 1280×720, 99 KB | ![Intro and loadout card](img/s04-intro.jpg) |
| Phase 1 · hold · 1280×720, 110 KB | ![Phase 1 · hold](img/s04-hold.jpg) |
| Signature · the bridge goes down (phone) · 440×956, 63 KB | ![Signature · the bridge goes down (phone)](img/s04-signature.jpg) |
| Phase 2 · hunt · 1280×720, 109 KB | ![Phase 2 · hunt](img/s04-hunt.jpg) |
| Phone · hold · 440×956, 66 KB | ![Phone · hold](img/s04-phone.jpg) |

### Stage 5 · 河畔星堡 · 抽濠破垒

| | |
|---|---|
| Intro and loadout card · 1280×720, 101 KB | ![Intro and loadout card](img/s05-intro.jpg) |
| Phase 1 · breach · 1280×720, 101 KB | ![Phase 1 · breach](img/s05-breach.jpg) |
| Signature · the battery-guard falls · 1280×720, 100 KB | ![Signature · the battery-guard falls](img/s05-signature.jpg) |
| Phase 2 · hold · 1280×720, 110 KB | ![Phase 2 · hold](img/s05-hold.jpg) |
| Phone · breach · 440×956, 71 KB | ![Phone · breach](img/s05-phone.jpg) |

### Stage 6 · 暮色林地 · 护送车队，猎幽轨

| | |
|---|---|
| Intro and loadout card · 1280×720, 98 KB | ![Intro and loadout card](img/s06-intro.jpg) |
| Phase 1 · escort · 1280×720, 107 KB | ![Phase 1 · escort](img/s06-escort.jpg) |
| Signature · the crane topples · 1280×720, 95 KB | ![Signature · the crane topples](img/s06-signature.jpg) |
| Phase 2 · hunt · 1280×720, 94 KB | ![Phase 2 · hunt](img/s06-hunt.jpg) |
| Phone · escort · 440×956, 64 KB | ![Phone · escort](img/s06-phone.jpg) |

### Stage 7 · 钢铁城门 · 破绞盘 · 导弹元帅

| | |
|---|---|
| Intro and loadout card · 1280×720, 105 KB | ![Intro and loadout card](img/s07-intro.jpg) |
| Phase 1 · breach · 1280×720, 108 KB | ![Phase 1 · breach](img/s07-breach.jpg) |
| Signature · a winch house falls · 1280×720, 109 KB | ![Signature · a winch house falls](img/s07-signature.jpg) |
| Phase 2 · hunt · 1280×720, 104 KB | ![Phase 2 · hunt](img/s07-hunt.jpg) |
| Phone · breach · 440×956, 66 KB | ![Phone · breach](img/s07-phone.jpg) |

### Stage 8 · 铸造厂 · 守继电器，猎熔炉双子

| | |
|---|---|
| Intro and loadout card · 1280×720, 103 KB | ![Intro and loadout card](img/s08-intro.jpg) |
| Phase 1 · hold · 1280×720, 99 KB | ![Phase 1 · hold](img/s08-hold.jpg) |
| The second relay · 1280×720, 100 KB | ![The second relay](img/s08-hold-2.jpg) |
| Signature · molten iron pours on the twins · 1280×720, 102 KB | ![Signature · molten iron pours on the twins](img/s08-signature.jpg) |
| Phase 2 · hunt · 1280×720, 102 KB | ![Phase 2 · hunt](img/s08-hunt.jpg) |
| Phone · hold · 440×956, 66 KB | ![Phone · hold](img/s08-phone.jpg) |

### Stage 9 · 月下港湾 · 护送灯塔，猎杀炮艇

| | |
|---|---|
| Intro and loadout card · 1280×720, 101 KB | ![Intro and loadout card](img/s09-intro.jpg) |
| Phase 1 · escort · 1280×720, 109 KB | ![Phase 1 · escort](img/s09-escort.jpg) |
| Signature · the drawbridge rises · 1280×720, 102 KB | ![Signature · the drawbridge rises](img/s09-signature.jpg) |
| The gunboat marks its target · 1280×720, 110 KB | ![The gunboat marks its target](img/s09-mark.jpg) |
| The gunboat's shells land · 1280×720, 108 KB | ![The gunboat's shells land](img/s09-shelled.jpg) |
| Phase 2 · hunt · 1280×720, 93 KB | ![Phase 2 · hunt](img/s09-hunt.jpg) |
| Phone · escort · 440×956, 58 KB | ![Phone · escort](img/s09-phone.jpg) |

### Stage 10 · 最后的围城 · 守烽火，破攻城炮，战城堡王冠

| | |
|---|---|
| Intro and loadout card · 1280×720, 104 KB | ![Intro and loadout card](img/s10-intro.jpg) |
| Phase 1 · defend · 1280×720, 106 KB | ![Phase 1 · defend](img/s10-defend.jpg) |
| The wall cracks · 1280×720, 96 KB | ![The wall cracks](img/s10-warning.jpg) |
| Signature · the wall falls · 1280×720, 103 KB | ![Signature · the wall falls](img/s10-signature.jpg) |
| Phase 2 · breach · 1280×720, 102 KB | ![Phase 2 · breach](img/s10-breach.jpg) |
| Phone · breach · 440×956, 62 KB | ![Phone · breach](img/s10-phone.jpg) |

## Bosses

### Stage 4 · 桥头守卫 · the bridge Warden

| | |
|---|---|
| Incoming · 1280×720, 98 KB | ![Incoming](img/b04-incoming.jpg) |
| Entrance · 1280×720, 110 KB | ![Entrance](img/b04-entrance.jpg) |
| Phase 1 · 1280×720, 108 KB | ![Phase 1](img/b04-phase-1.jpg) |
| Weak spot · the tracks · 1280×720, 103 KB | ![Weak spot · the tracks](img/b04-weak.jpg) |
| Phase 2 · 1280×720, 105 KB | ![Phase 2](img/b04-phase-2.jpg) |
| Finale · 1280×720, 102 KB | ![Finale](img/b04-finale.jpg) |

### Stage 7 · 导弹元帅 · the Missile Marshal

| | |
|---|---|
| Incoming · 1280×720, 108 KB | ![Incoming](img/b07-incoming.jpg) |
| Entrance (phone) · 440×956, 65 KB | ![Entrance (phone)](img/b07-entrance.jpg) |
| Phase 1 · 1280×720, 109 KB | ![Phase 1](img/b07-phase-1.jpg) |
| A missile rack lost · 1280×720, 110 KB | ![A missile rack lost](img/b07-rack.jpg) |
| Phase 2 · 1280×720, 103 KB | ![Phase 2](img/b07-phase-2.jpg) |
| Finale · 1280×720, 106 KB | ![Finale](img/b07-finale.jpg) |

### Stage 10 · 城堡王冠 · the Crown

| | |
|---|---|
| Entrance · 1280×720, 105 KB | ![Entrance](img/b10-entrance.jpg) |
| Phase 1 · salvo telegraph · 1280×720, 103 KB | ![Phase 1 · salvo telegraph](img/b10-salvo.jpg) |
| A turret lost · 1280×720, 103 KB | ![A turret lost](img/b10-turret.jpg) |
| The collar gap · 1280×720, 107 KB | ![The collar gap](img/b10-collar.jpg) |
| Phase 2 · the sweep warning · 1280×720, 108 KB | ![Phase 2 · the sweep warning](img/b10-sweep.jpg) |
| Phase 2 · barrage · 1280×720, 107 KB | ![Phase 2 · barrage](img/b10-barrage.jpg) |
| Phase 3 · 1280×720, 104 KB | ![Phase 3](img/b10-phase-3.jpg) |
| Phase 3 · volley · 1280×720, 106 KB | ![Phase 3 · volley](img/b10-volley.jpg) |
| The core open from behind · 1280×720, 108 KB | ![The core open from behind](img/b10-core.jpg) |
| Finale · 1280×720, 104 KB | ![Finale](img/b10-finale.jpg) |

## Screens

| | |
|---|---|
| Campaign map · 440×956, 61 KB | ![Campaign map](img/sc-map.jpg) |
| Map · stage card · 440×956, 55 KB | ![Map · stage card](img/sc-map-card.jpg) |
| Loadout card · 440×956, 84 KB | ![Loadout card](img/sc-loadout.jpg) |
| Supply pick · 440×956, 72 KB | ![Supply pick](img/sc-supply.jpg) |
| Pause · 440×956, 48 KB | ![Pause](img/sc-pause.jpg) |
| Continue after reload · 440×956, 93 KB | ![Continue after reload](img/sc-continue.jpg) |
| Results · 440×956, 54 KB | ![Results](img/sc-results.jpg) |
| Results · the last stage · 440×956, 61 KB | ![Results · the last stage](img/sc-results-last.jpg) |
| Map · Gauntlet card · 440×956, 48 KB | ![Map · Gauntlet card](img/sc-gauntlet-card.jpg) |
| Gauntlet intro with the day's mutators · 440×956, 85 KB | ![Gauntlet intro with the day's mutators](img/sc-gauntlet.jpg) |
| Campaign map · 1280×720 · 1280×720, 105 KB | ![Campaign map · 1280×720](img/sc-map-desk.jpg) |
| Results · 1280×720 · 1280×720, 64 KB | ![Results · 1280×720](img/sc-results-desk.jpg) |
