export const NETWORK_RE = /samples\s*\(\s*['"](github|shabda)|freesound/i;

/** Flatten the snippet tree into {name, path, text}; path includes the name. */
export function flattenSnippets(tree, path = [], rows = []) {
  if (tree?.type === "snippet") {
    rows.push({ name: tree.name, path, text: tree.text });
    return rows;
  }
  if (tree?.type === "folder") {
    for (const [key, child] of Object.entries(tree.children ?? {})) {
      flattenSnippets(child, [...path, key], rows);
    }
  }
  return rows;
}
