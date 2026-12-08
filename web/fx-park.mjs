export function enter(scene, node) {
  if (node.parent) return false;
  scene.add(node);
  return true;
}

export function leave(node) {
  const parent = node.parent;
  if (!parent) return false;
  detach(parent, node);
  return true;
}

function detach(parent, node) {
  const children = [...node.children];
  for (const child of children) detach(node, child);
  parent.remove(node);
  for (const child of children) node.add(child);
}
