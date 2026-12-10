export function nearestLamps(lamps, x, y, style) {
  return lamps
    .map(([lx, ly]) => ({ lx, ly, d: (lx - x) * (lx - x) + (ly - y) * (ly - y) }))
    .sort((a, b) => a.d - b.d)
    .map(({ lx, ly }) => ({ x: lx, y: style.height, z: ly, color: [...style.color], intensity: style.intensity, range: style.range }));
}
