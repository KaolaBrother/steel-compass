export function stageRoster(stage, present = []) {
  const total = {};
  const peak = {};
  const note = (kind, count) => {
    peak[kind] = Math.max(peak[kind] ?? 0, count);
  };
  for (const phase of stage.phases ?? []) {
    let last = {};
    for (const beat of phase.beats ?? []) {
      const here = {};
      for (const { unit } of beat.units ?? []) {
        here[unit] = (here[unit] ?? 0) + 1;
        total[unit] = (total[unit] ?? 0) + 1;
      }
      for (const kind of new Set([...Object.keys(last), ...Object.keys(here)])) note(kind, (last[kind] ?? 0) + (here[kind] ?? 0));
      last = here;
    }
    const { boss, gunboat } = phase.objective ?? {};
    if (boss) note(boss, 1);
    if (gunboat) note("gunboat", 1);
  }
  if (stage.events?.includes("hauler")) note("hauler", 1);
  const roster = {};
  for (const kind of present) roster[kind] = (roster[kind] ?? 0) + 1;
  for (const [kind, count] of Object.entries(peak)) roster[kind] = Math.max(roster[kind] ?? 0, Math.min(count + Math.max(1, Math.floor(count / 2)), total[kind] ?? count));
  return Object.fromEntries(Object.entries(roster).sort((a, b) => a[1] - b[1]));
}
