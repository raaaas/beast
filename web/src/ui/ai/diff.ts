export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

/** Minimal line diff: common prefix/suffix with a removed/added middle. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  const result: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) result.push({ kind: "same", text: a[i]! });
  for (let i = prefix; i < a.length - suffix; i++) result.push({ kind: "removed", text: a[i]! });
  for (let i = prefix; i < b.length - suffix; i++) result.push({ kind: "added", text: b[i]! });
  for (let i = a.length - suffix; i < a.length; i++) result.push({ kind: "same", text: a[i]! });
  return result;
}
