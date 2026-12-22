const parked = new WeakSet();
let joined = [];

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

function join(scene, node) {
  scene.add(node);
  joined.push(node);
}

export function settleJoined() {
  const nodes = joined;
  joined = [];
  return () => {
    for (const node of nodes) node.traverse((at) => {
      if (at.geometry && !at.visible) at.visible = false;
    });
  };
}

export function enter(scene, node) {
  const fresh = !node.parent;
  if (fresh) join(scene, node);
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
  join(scene, node);
  return leave(node);
}
