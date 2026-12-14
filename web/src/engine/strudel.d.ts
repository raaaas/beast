// Minimal ambient types for the Strudel packages used in M1. Strudel 1.3.0
// ships no .d.ts files (verified: `find node_modules/@strudel -name '*.d.ts'`
// returns nothing), so we declare only the API surface BEAST touches. Keep this
// file in sync with the verified source paths listed in the M1 report.

declare module "@strudel/core" {
  export interface HapValue {
    [control: string]: unknown;
  }

  export interface Hap {
    whole: { begin: { valueOf(): number }; end: { valueOf(): number } };
    duration: number;
    value: HapValue;
    hasOnset(): boolean;
  }

  export interface Pattern {
    queryArc(begin: number, end: number, options?: Record<string, unknown>): Hap[];
  }

  export interface CoreRepl {
    evaluate(code: string, autostart?: boolean, shouldHush?: boolean): Promise<Pattern | undefined>;
  }

  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
  export function evaluate(
    code: string,
    transpiler?: unknown,
    options?: Record<string, unknown>,
  ): Promise<{ pattern: unknown; meta?: unknown }>;
  export function isPattern(value: unknown): value is Pattern;
  export function repl(options: Record<string, unknown>): CoreRepl;
  export const silence: unknown;
}

declare module "@strudel/mini" {
  export function miniAllStrings(): void;
}

declare module "@strudel/transpiler" {
  export const transpiler: unknown;
}

declare module "@strudel/tonal" {
  export const __tonal: unknown;
}

declare module "@strudel/web" {
  export interface HapValue {
    [control: string]: unknown;
  }

  export interface Hap {
    whole: { begin: { valueOf(): number }; end: { valueOf(): number } };
    duration: number;
    value: HapValue;
    hasOnset(): boolean;
  }

  export interface Pattern {
    queryArc(begin: number, end: number, options?: Record<string, unknown>): Hap[];
  }

  export const Pattern: { prototype: Pattern };

  export interface WebRepl {
    scheduler: { now(): number };
    setCps(cps: number): unknown;
    evaluate(code: string, autoplay?: boolean, shouldHush?: boolean): Promise<unknown>;
    setPattern(pattern: unknown, autostart?: boolean): Promise<unknown>;
    stop(): void;
  }

  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
  export function isPattern(value: unknown): value is Pattern;
  export function miniAllStrings(): void;
  export const transpiler: (code: string, options?: Record<string, unknown>) => { output: string };
  export function initStrudel(options?: Record<string, unknown>): Promise<WebRepl>;
  export function evaluate(code: string, autoplay?: boolean): Promise<unknown>;
  export function initAudio(options?: Record<string, unknown>): Promise<void>;
  export function getAudioContext(): AudioContext;
  export function getSuperdoughAudioController(): {
    output: { destinationGain: GainNode | null };
  };
  export function hush(): void;
  export function setMaxPolyphony(polyphony: number): void;
  export function samples(map: Record<string, string[]> | string, baseUrl?: string): Promise<void>;
  export function superdough(
    value: Record<string, unknown>,
    t: number,
    hapDuration: number,
    cps?: number,
    cycle?: number,
  ): Promise<void>;
}
