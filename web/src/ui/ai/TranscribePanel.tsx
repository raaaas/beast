import { useState } from "preact/hooks";
import type { AiController } from "../../ai/controller";
import type { Studio } from "../studio/useStudio";

const SAMPLE_GRID = `#BEAST-GRID v1 bpm=132 key=Am steps=16
bar 1
K: x...x...x...x...
S: ....x.......x...
H: ..x...x...x...x.
B: a1..a1..c2..a1..
M: e4--....g4--....
`;

export function TranscribePanel({
  controller,
  studio,
}: {
  controller: AiController;
  studio: Studio;
}) {
  const [text, setText] = useState(SAMPLE_GRID);
  const [applying, setApplying] = useState(false);

  async function apply() {
    setApplying(true);
    const count = await controller.transcribe(text);
    setApplying(false);
    studio.flash(count > 0 ? `TRANSCRIBED ${count} PAD${count === 1 ? "" : "S"}` : "TRANSCRIBE FAILED");
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-2 rounded-md border border-outline bg-surface p-3">
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">BEAST-GRID v1</span>
        <button
          type="button"
          disabled={applying}
          class="h-8 rounded-sm bg-primary px-3 font-label text-[12px] font-bold uppercase text-background disabled:opacity-50"
          onClick={() => void apply()}
        >
          {applying ? "APPLYING…" : "APPLY GRID"}
        </button>
      </div>
      <textarea
        value={text}
        aria-label="BEAST-GRID text"
        spellcheck={false}
        class="min-h-0 flex-1 resize-none rounded-sm border border-outline bg-surface-raised p-2 font-code text-[12px] leading-5 text-on-surface outline-none"
        onInput={(event) => setText(event.currentTarget.value)}
      />
      <p class="font-label text-[12px] uppercase leading-4 text-on-surface-dim">
        K/S/H/P DRUMS, B BASS, M MELODY. PADS MUST BE UNLOCKED AND THEIR COLUMN ENABLED UNDER AI MAY TOUCH.
      </p>
    </div>
  );
}
