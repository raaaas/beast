import sidecar from "./humanSidecar.gen.json";
import { SNIPPET_CATEGORIES, SNIPPET_CREDIT, SNIPPETS, categoryOf } from "./snippets";

export type PatternCollectionId = "snippets" | "drums" | "songs";
export type PatternKind = "snippet" | "drum" | "song";

export interface HumanPatternRecord {
  id: string;
  name: string;
  text: string;
  kind: "drum" | "song";
  collection: "drums" | "songs";
  category: string;
  group?: string;
  bpm?: number;
  key?: string;
  genre?: string;
  offlineSafe: boolean;
  valid: boolean;
  eventsPerCycle?: number;
  error?: string;
}

export interface LibraryPattern {
  key: string;
  name: string;
  category: string;
  text: string;
  kind: PatternKind;
  offlineSafe: boolean;
  valid: boolean;
  eventsPerCycle?: number;
  error?: string;
}

export interface PatternCollection {
  id: PatternCollectionId;
  short: string;
  title: string;
  source: string;
  license: string;
  attribution: string;
  blurb: string;
  total: number;
  offlineSafe: number;
  valid: number;
  categories: number;
}

export const HUMAN_PATTERNS = sidecar as HumanPatternRecord[];
export const HUMAN_DRUMS = HUMAN_PATTERNS.filter((record) => record.kind === "drum");
export const HUMAN_SONGS = HUMAN_PATTERNS.filter((record) => record.kind === "song");

function toLibrary(record: HumanPatternRecord): LibraryPattern {
  return {
    key: record.id,
    name: record.name,
    category: record.category,
    text: record.text,
    kind: record.kind,
    offlineSafe: record.offlineSafe,
    valid: record.valid,
    eventsPerCycle: record.eventsPerCycle,
    error: record.error,
  };
}

const SNIPPET_PATTERNS: LibraryPattern[] = SNIPPETS.map((snippet) => ({
  key: snippet.path.join("/"),
  name: snippet.name,
  category: categoryOf(snippet),
  text: snippet.text,
  kind: "snippet",
  offlineSafe: snippet.offlineSafe,
  valid: snippet.valid,
  eventsPerCycle: snippet.eventsPerCycle,
  error: snippet.error,
}));

const DRUM_PATTERNS = HUMAN_DRUMS.map(toLibrary);
const SONG_PATTERNS = HUMAN_SONGS.map(toLibrary);

const BY_COLLECTION: Record<PatternCollectionId, LibraryPattern[]> = {
  snippets: SNIPPET_PATTERNS,
  drums: DRUM_PATTERNS,
  songs: SONG_PATTERNS,
};

export const DRUM_CATEGORIES = [...new Set(HUMAN_DRUMS.map((record) => record.category))].sort();

export function patternsFor(collection: PatternCollectionId): readonly LibraryPattern[] {
  return BY_COLLECTION[collection];
}

export function categoriesFor(collection: PatternCollectionId): readonly string[] {
  if (collection === "snippets") return SNIPPET_CATEGORIES;
  if (collection === "drums") return DRUM_CATEGORIES;
  return [];
}

/** Remove the REPL voicings preamble before a song is loaded into the editor. */
export function stripVoicingsPreamble(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("setDefaultVoicings("))
    .join("\n");
}

/** Full editor text for a row; only songs carry the voicings preamble. */
export function loadText(pattern: LibraryPattern): string {
  return pattern.kind === "song" ? stripVoicingsPreamble(pattern.text) : pattern.text;
}

function stats(rows: readonly LibraryPattern[]) {
  return {
    total: rows.length,
    offlineSafe: rows.filter((row) => row.offlineSafe).length,
    valid: rows.filter((row) => row.valid).length,
  };
}

const SNIPPET_STATS = stats(SNIPPET_PATTERNS);
const DRUM_STATS = stats(DRUM_PATTERNS);
const SONG_STATS = stats(SONG_PATTERNS);

export const PATTERN_COLLECTIONS: readonly PatternCollection[] = [
  {
    id: "snippets",
    short: "SNIPPETS",
    title: "Strudel Snippets",
    source: "PIATRA",
    license: "AGPL-3.0",
    attribution: SNIPPET_CREDIT,
    blurb: "Drums, bass, synthesis, harmony, effects and full tracks — vendored and validated offline.",
    ...SNIPPET_STATS,
    categories: SNIPPET_CATEGORIES.length,
  },
  {
    id: "drums",
    short: "DRUM PATTERNS",
    title: "Human Drum Patterns",
    source: "LVM",
    license: "GPL-3.0",
    attribution: "Patterns: lvm/tidal-drum-patterns (GPL-3.0)",
    blurb: "492 human-transcribed classic breaks, funk, afro, house and pop patterns, all engine-validated.",
    ...DRUM_STATS,
    categories: DRUM_CATEGORIES.length,
  },
  {
    id: "songs",
    short: "SONGS",
    title: "Human Songs",
    source: "EEFANO",
    license: "NO EXPLICIT LICENSE",
    attribution: "Songs: eefano/strudel-songs-collection (attribution; no explicit license)",
    blurb: "Full multi-part Strudel compositions. Validated ones load as complete editor text.",
    ...SONG_STATS,
    categories: 0,
  },
];

export function collectionById(id: PatternCollectionId): PatternCollection {
  return PATTERN_COLLECTIONS.find((collection) => collection.id === id) ?? PATTERN_COLLECTIONS[0]!;
}
