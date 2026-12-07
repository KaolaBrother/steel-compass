# Redesign capture book

Before and after captures of the ten-stage redesign, made for #115.

- **Before:** `03eaec3` (`03eaec328534282aa3a72e065da6d03eccf86f3a`), the last build before the redesign
- **After:** `44d133a` (`44d133afe84a8b307e4399b577c6f3025f65b2b6`)

Each pair is from the same deterministic run on both builds:

- Chromium WebGPU in headless Metal mode, `?quality=full`.
- Seeded `Math.random` (115) and a fixed 60 Hz frame clock.
- Stage stills are taken about 20 s into the stage (1,200 frames after load), with the defender bot playing and the player kept invincible so the frame is busy.

Every file is a JPEG of at most 150 KB. The harness is `.kaola/qa/issue-115/harness/book.mjs` in the canonical checkout.

Known open defects visible in these captures:

- On stage 10, renderer commits fail every frame (#123).
- Some actors sit within 30/255 luma of their ground (#124).

## Stages at 1280×720

| | Before (`03eaec3`) | After (`44d133a`) |
|---|---|---|
| **Stage 1 · 1280×720**<br>before: sim 22 s · 2 enemies, 110 KB<br>after: sim 19.95 s · 1 enemy, 115 KB | ![Stage 1 · 1280×720 before](before/stage01-1280x720.jpg) | ![Stage 1 · 1280×720 after](after/stage01-1280x720.jpg) |
| **Stage 2 · 1280×720**<br>before: sim 22 s · 2 enemies, 117 KB<br>after: sim 19.9 s · 0 enemies, 132 KB | ![Stage 2 · 1280×720 before](before/stage02-1280x720.jpg) | ![Stage 2 · 1280×720 after](after/stage02-1280x720.jpg) |
| **Stage 3 · 1280×720**<br>before: sim 22 s · 3 enemies, 105 KB<br>after: sim 19.95 s · 1 enemy, 102 KB | ![Stage 3 · 1280×720 before](before/stage03-1280x720.jpg) | ![Stage 3 · 1280×720 after](after/stage03-1280x720.jpg) |
| **Stage 4 · 1280×720**<br>before: sim 22 s · 3 enemies, 89 KB<br>after: sim 19.95 s · 1 enemy, 95 KB | ![Stage 4 · 1280×720 before](before/stage04-1280x720.jpg) | ![Stage 4 · 1280×720 after](after/stage04-1280x720.jpg) |
| **Stage 5 · 1280×720**<br>before: sim 22 s · 3 enemies, 100 KB<br>after: sim 19.9 s · 0 enemies, 83 KB | ![Stage 5 · 1280×720 before](before/stage05-1280x720.jpg) | ![Stage 5 · 1280×720 after](after/stage05-1280x720.jpg) |
| **Stage 6 · 1280×720**<br>before: sim 22 s · 3 enemies, 100 KB<br>after: sim 19.95 s · 1 enemy, 88 KB | ![Stage 6 · 1280×720 before](before/stage06-1280x720.jpg) | ![Stage 6 · 1280×720 after](after/stage06-1280x720.jpg) |
| **Stage 7 · 1280×720**<br>before: sim 22 s · 3 enemies, 88 KB<br>after: sim 20 s · 2 enemies, 114 KB | ![Stage 7 · 1280×720 before](before/stage07-1280x720.jpg) | ![Stage 7 · 1280×720 after](after/stage07-1280x720.jpg) |
| **Stage 8 · 1280×720**<br>before: sim 22 s · 4 enemies, 99 KB<br>after: sim 19.9 s · 0 enemies, 90 KB | ![Stage 8 · 1280×720 before](before/stage08-1280x720.jpg) | ![Stage 8 · 1280×720 after](after/stage08-1280x720.jpg) |
| **Stage 9 · 1280×720**<br>before: sim 22 s · 4 enemies, 106 KB<br>after: sim 19.95 s · 1 enemy, 71 KB | ![Stage 9 · 1280×720 before](before/stage09-1280x720.jpg) | ![Stage 9 · 1280×720 after](after/stage09-1280x720.jpg) |
| **Stage 10 · 1280×720**<br>before: sim 22 s · 4 enemies, 86 KB<br>after: sim 19.9 s · 0 enemies, 58 KB | ![Stage 10 · 1280×720 before](before/stage10-1280x720.jpg) | ![Stage 10 · 1280×720 after](after/stage10-1280x720.jpg) |

## Stages at 440×956 (phone portrait, 2×)

| | Before (`03eaec3`) | After (`44d133a`) |
|---|---|---|
| **Stage 1 · 440×956**<br>before: sim 22 s · 2 enemies, 136 KB<br>after: sim 19.95 s · 1 enemy, 147 KB | ![Stage 1 · 440×956 before](before/stage01-440x956.jpg) | ![Stage 1 · 440×956 after](after/stage01-440x956.jpg) |
| **Stage 4 · 440×956**<br>before: sim 22 s · 3 enemies, 130 KB<br>after: sim 19.95 s · 1 enemy, 136 KB | ![Stage 4 · 440×956 before](before/stage04-440x956.jpg) | ![Stage 4 · 440×956 after](after/stage04-440x956.jpg) |
| **Stage 7 · 440×956**<br>before: sim 22 s · 3 enemies, 127 KB<br>after: sim 20 s · 2 enemies, 126 KB | ![Stage 7 · 440×956 before](before/stage07-440x956.jpg) | ![Stage 7 · 440×956 after](after/stage07-440x956.jpg) |
| **Stage 10 · 440×956**<br>before: sim 22 s · 4 enemies, 124 KB<br>after: sim 19.9 s · 0 enemies, 89 KB | ![Stage 10 · 440×956 before](before/stage10-440x956.jpg) | ![Stage 10 · 440×956 after](after/stage10-440x956.jpg) |

## Menu, map, results and duel

| | Before (`03eaec3`) | After (`44d133a`) |
|---|---|---|
| **Main menu**<br>before: menu, 30 KB<br>after: menu, 87 KB | ![Main menu before](before/menu-1280x720.jpg) | ![Main menu after](after/menu-1280x720.jpg) |
| **Campaign map (level select)**<br>before: level-select, 50 KB<br>after: level-select, 86 KB | ![Campaign map (level select) before](before/map-1280x720.jpg) | ![Campaign map (level select) after](after/map-1280x720.jpg) |
| **Stage 1 results**<br>before: level-complete, 19 KB<br>after: level-complete, 28 KB | ![Stage 1 results before](before/results-1280x720.jpg) | ![Stage 1 results after](after/results-1280x720.jpg) |
| **Stage 4 boss duel**<br>before: sim 176 s · 1 enemy · boss, 87 KB<br>after: sim 93.5 s · 1 enemy · boss, 99 KB | ![Stage 4 boss duel before](before/duel-stage04-1280x720.jpg) | ![Stage 4 boss duel after](after/duel-stage04-1280x720.jpg) |

