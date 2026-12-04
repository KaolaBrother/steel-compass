import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import {
  ELEMENT_ORDER,
  SCENERY,
  colorHex,
  frameView,
  planStage,
} from "./stage-plan.mjs";

const json = process.argv.includes("--json");
const aspects = { landscape: 1200 / 849, portrait: 440 / 956, tablet: 1280 / 800 };

const plans = STAGES.map((stage) => planStage(stage, GRID));
const report = {
  source: "scripts/generators/map_generator.gd",
  slice: "slice/stage-layouts.mjs",
  grid: {
    columns: GRID.columns,
    rows: GRID.rows,
    cellSize: GRID.cellSize,
    origin: GRID.origin,
    bounds: GRID.bounds,
  },
  scenery: {
    footprint: SCENERY.footprint,
    heights: SCENERY.heights,
    ground: { width: SCENERY.ground.width, depth: SCENERY.ground.depth, y: SCENERY.ground.y },
    boundary: SCENERY.boundary,
    colors: Object.fromEntries(
      ["brick", "steel", "water", "trees", "eagle"].map((element) => [
        element,
        { channels: SCENERY.colors[element], hex: colorHex(SCENERY.colors[element]) },
      ]),
    ),
    waterOpacity: SCENERY.waterOpacity,
    tree: SCENERY.tree,
  },
  stages: plans.map((plan) => {
    const treeTiles = plan.cover;
    const canopy = treeTiles.length === 0
      ? null
      : {
          bottom: Math.min(...treeTiles.map((tile) => tile.concealment.canopyBottom)),
          top: Math.max(...treeTiles.map((tile) => tile.concealment.canopyTop)),
        };
    const frames = Object.fromEntries(
      Object.entries(aspects).map(([name, aspect]) => {
        const view = frameView(plan, aspect);
        return [name, {
          aspect: Number(aspect.toFixed(4)),
          fov: view.fov,
          distance: Number(view.distance.toFixed(3)),
          position: {
            x: Number(view.position.x.toFixed(3)),
            y: Number(view.position.y.toFixed(3)),
            z: Number(view.position.z.toFixed(3)),
          },
          frame: view.frame,
          coverage: Number(view.coverage.toFixed(4)),
          inside: view.projected.every((point) => Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1),
        }];
      }),
    );
    return {
      level: plan.level,
      table: plan.table,
      bounds: plan.bounds,
      counts: Object.fromEntries(ELEMENT_ORDER.map((element) => [element, plan.counts[element]])),
      scenery: {
        tiles: plan.tiles.length,
        obstacles: plan.obstacles.length,
        cover: plan.cover.length,
        spawnMarkers: plan.spawns.length,
        treeCanopy: canopy,
      },
      base: plan.base,
      frames,
    };
  }),
};

if (json) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  const lines = [
    `source ${report.source}`,
    `grid ${GRID.columns} columns x ${GRID.rows} rows, cell size ${GRID.cellSize}, origin (${GRID.origin.x}, ${GRID.origin.y}), bounds (${GRID.bounds.x}, ${GRID.bounds.y}, ${GRID.bounds.w}, ${GRID.bounds.h})`,
    `scenery footprint ${SCENERY.footprint}, heights ${JSON.stringify(SCENERY.heights)}, ground ${SCENERY.ground.width}x${SCENERY.ground.depth} at y ${SCENERY.ground.y}`,
    `frame fov ${SCENERY.frame.fov} elevation ${SCENERY.frame.elevation} margin ${SCENERY.frame.margin}`,
  ];
  for (const stage of report.stages) {
    const counts = ELEMENT_ORDER.map((element) => `${element} ${stage.counts[element]}`).join(", ");
    const canopy = stage.scenery.treeCanopy;
    lines.push(
      `stage ${stage.level} ${stage.table}`,
      `  counts ${counts}`,
      `  scenery tiles ${stage.scenery.tiles} (obstacles ${stage.scenery.obstacles}, cover ${stage.scenery.cover}), spawn markers ${stage.scenery.spawnMarkers}`,
      canopy
        ? `  concealment tree canopy ${canopy.bottom.toFixed(2)}..${canopy.top.toFixed(2)}, passable`
        : "  concealment no tree cells",
      `  frame landscape d ${stage.frames.landscape.distance} coverage ${stage.frames.landscape.coverage} inside ${stage.frames.landscape.inside}; portrait d ${stage.frames.portrait.distance} coverage ${stage.frames.portrait.coverage} inside ${stage.frames.portrait.inside}`,
    );
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}
