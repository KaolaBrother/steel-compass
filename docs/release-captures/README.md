# Release captures

The before and after captures of the release polish (F6, #181). "Before" is the build `main` shipped at `f151340`; "after" is the #181 release candidate. The measured results and the commands are in [free-angle-blueprint.md](../free-angle-blueprint.md) §12 and in the report on #181.

Every frame is from the game page `web/index.html` in Chromium WebGPU (headless Metal), `?quality=full&unlock=all`. Every file is a JPEG of at most 190 KB.

## The ten stages, before and after

Each sheet shows the same stage, seed and simulation time on both builds: the stage bot plays seed 1, the simulation is frozen at 22 s (stage 10 at 12 s, outside its alarm pulse) and the frame is taken at 1280×720. The left half is the shipped build, the right half the candidate. Both builds run the same simulation code (`slice/` is unchanged) but are driven in real time, so a unit can stand a little apart between the halves; what the pair compares is the look.

What changed between the halves: the ground, roads, water and walls carry procedural detail patterns in world metres instead of flat colours; destructible masonry carries a brick tile with a shaded foot; the tanks, bosses and objective units are the Forma-baked models; the WGSL look pass adds the ink outline, the drifting cloud shadows, the split tone, the contrast curve and the grain.

| Stage | Before (left) and after (right) |
|---|---|
| 1 · 集市广场 | ![Stage 1](img/s01.jpg) |
| 2 · 老城弯街 | ![Stage 2](img/s02.jpg) |
| 3 · 碉堡弧线 | ![Stage 3](img/s03.jpg) |
| 4 · 运河大桥 | ![Stage 4](img/s04.jpg) |
| 5 · 河畔星堡 | ![Stage 5](img/s05.jpg) |
| 6 · 暮色林地 | ![Stage 6](img/s06.jpg) |
| 7 · 钢铁城门 | ![Stage 7](img/s07.jpg) |
| 8 · 铸造厂 | ![Stage 8](img/s08.jpg) |
| 9 · 月下港湾 | ![Stage 9](img/s09.jpg) |
| 10 · 最后的围城 | ![Stage 10](img/s10.jpg) |

## Bosses and objective units

Close-ups of the candidate at 1280×720 with a device pixel ratio of 2, frozen in the phase that owns the unit: the bridge Warden (stage 4), the Missile Marshal (stage 7), the Crown (stage 10), a winch house (stage 7), a siege battery (stage 10) and the gunboat (stage 9). The name label sits above the marker arrow, clear of the model.

![Bosses and objective units](img/units.jpg)

## Real-input moments

Frames from the candidate's real-input clears (key and mouse events at 1280×720), taken when the game raised the event: the Warden's second phase, the Marshal's second phase, the curtain wall fallen on stage 10 and the Crown's third phase.

![Desktop moments](img/moments.jpg)

Frames from the real-touch clears at 440×956 (DPR 3): a battery falling on stage 5, the Marshal on stage 7, the drawbridge on stage 9, the fallen wall and the Crown on stage 10, and the Gauntlet's first stage.

![Phone moments](img/phone-play.jpg)

## Screens

The phone screens, before (left of each pair) and after: the campaign map with the emblem, tagline and stage names; the loadout card, with no HUD band or callout chip drawn over the scene behind it; pause.

![Phone screens before and after](img/ui-phone.jpg)

The candidate's desktop screens: the map, the loadout card, a stage card and the Gauntlet in play.

![Desktop screens](img/ui-desktop.jpg)
