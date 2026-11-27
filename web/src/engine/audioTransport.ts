import { getAudioContext, hush as strudelHush, type WebRepl } from "@strudel/web";

/** Stop patterns/scheduler and release a suspended context for the next tap. */
export function stopPlayback(repl: WebRepl | null): void {
  if (!repl) return;
  strudelHush();
  repl.stop();
  try {
    const context = getAudioContext();
    if (context.state === "suspended") {
      void context.resume().catch((error: unknown) => {
        console.warn("[BEAST] could not resume audio after stop", error);
      });
    }
  } catch {
    // No context yet; the next pad tap initializes it.
  }
}

/** Suspend the AudioContext; returns true only when the suspend succeeded. */
export async function suspendAudio(): Promise<boolean> {
  try {
    const context = getAudioContext();
    if (context.state === "running") await context.suspend();
    return true;
  } catch (error) {
    console.warn("[BEAST] could not pause audio context", error);
    return false;
  }
}

/** Resume the AudioContext; returns true only when it is running again. */
export async function resumeAudio(): Promise<boolean> {
  try {
    const context = getAudioContext();
    if (context.state !== "running") await context.resume();
    return true;
  } catch (error) {
    console.warn("[BEAST] could not resume audio context", error);
    return false;
  }
}

export async function ensureAudioContext(): Promise<void> {
  try {
    const context = getAudioContext();
    if (context.state === "suspended") await context.resume();
  } catch (error) {
    console.warn("[BEAST] could not resume audio context", error);
  }
}
