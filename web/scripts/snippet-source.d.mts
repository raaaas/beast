export interface SourceSnippet {
  name: string;
  path: string[];
  text: string;
}

export const NETWORK_RE: RegExp;
export function flattenSnippets(
  tree: unknown,
  path?: string[],
  rows?: SourceSnippet[],
): SourceSnippet[];
