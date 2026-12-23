const parked = new WeakSet();

export function shown(node) {
  if (!node?.parent) return false;
  for (let at = node; at; at = at.parent) if (parked.has(at)) return false;
  return true;
}

function apply(node, away) {
  const hidden = away || parked.has(node);
  if (node.geometry && node.visible === hidden) node.visible = !hidden;
  for (const child of node.children) apply(child, hidden);
}

export function warm(scene) {
  const hidden = [];
  scene.traverse((node) => {
    if (node.geometry && !node.visible) hidden.push(node);
  });
  for (const node of hidden) node.visible = true;
  return () => {
    for (const node of hidden) node.visible = false;
  };
}

export function enter(scene, node) {
  const fresh = !node.parent;
  if (fresh) scene.add(node);
  if (!parked.delete(node)) return fresh;
  apply(node, !shown(node));
  return true;
}

export function leave(node) {
  if (!node.parent || parked.has(node)) return false;
  parked.add(node);
  apply(node, true);
  return true;
}

export function stow(scene, node) {
  if (node.parent) return false;
  scene.add(node);
  return leave(node);
}
