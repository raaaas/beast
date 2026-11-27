/** FNV-1a 32-bit hash, lowercase hex. Covers generated code bodies. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export const VISUAL_HEADER = "// beast:visual v1";
const HEADER_RE = /^\/\/ beast:visual v1 ([0-9a-f]{8})(?:\r?\n|$)/;

export function hashCodeBody(code: string): string {
  const match = code.match(HEADER_RE);
  const body = match ? code.slice(match[0].length) : code;
  return fnv1a(body);
}

export function codeBody(code: string): string {
  const match = code.match(HEADER_RE);
  return match ? code.slice(match[0].length) : code;
}

export function withHashHeader(body: string): string {
  return `${VISUAL_HEADER} ${fnv1a(body)}\n${body}`;
}
