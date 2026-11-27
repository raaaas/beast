import sidecar from "./snippetSidecar.gen.json";

export interface SnippetRecord {
  name: string;
  /** Full folder path followed by the snippet name. */
  path: string[];
  text: string;
  offlineSafe: boolean;
  valid: boolean;
  eventsPerCycle?: number;
  error?: string;
}

export const SNIPPETS = sidecar as SnippetRecord[];
export const SNIPPET_CREDIT = "Patterns: piatra-automation/strudel-snippets (AGPL-3.0)";

export function categoryOf(snippet: SnippetRecord): string {
  return snippet.path.slice(0, -1).join(" / ");
}

export const SNIPPET_CATEGORIES = [...new Set(SNIPPETS.map(categoryOf))].sort();
