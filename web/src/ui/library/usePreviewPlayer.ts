import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { getAudioContext } from "@strudel/web";

export interface PreviewPlayer {
  /** `${packId}:${sampleName}` while an audition is audible. */
  playing: string | null;
  error: string | null;
  /** True when the sample decoded and started. */
  play(key: string, load: () => Promise<Uint8Array>): Promise<boolean>;
  stop(): void;
}

/**
 * One-shot sample audition that bypasses the Strudel scheduler entirely.
 * Uses the shared Strudel AudioContext (created on first gesture) and plays
 * straight into destination, so it works while transport is stopped.
 * MDN: decodeAudioData(ArrayBuffer) -> AudioBuffer; createBufferSource()
 * -> connect(destination) -> start().
 */
export function usePreviewPlayer(): PreviewPlayer {
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const token = useRef(0);

  const stop = useCallback(() => {
    token.current++;
    const source = sourceRef.current;
    sourceRef.current = null;
    if (source) {
      try {
        source.stop();
      } catch {
        // Already stopped or never started.
      }
      source.disconnect();
    }
    setPlaying(null);
  }, []);

  const play = useCallback(
    async (key: string, load: () => Promise<Uint8Array>) => {
      stop();
      const request = token.current;
      setError(null);
      try {
        const bytes = await load();
        const context = getAudioContext();
        if (context.state === "suspended") await context.resume();
        const copy = bytes.slice();
        const buffer = await context.decodeAudioData(copy.buffer as ArrayBuffer);
        if (request !== token.current) return false;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.onended = () => {
          if (sourceRef.current === source) {
            sourceRef.current = null;
            setPlaying(null);
          }
        };
        sourceRef.current = source;
        source.start();
        setPlaying(key);
        return true;
      } catch (reason: unknown) {
        if (request !== token.current) return false;
        setError(reason instanceof Error ? reason.message : String(reason));
        setPlaying(null);
        return false;
      }
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  return { playing, error, play, stop };
}
