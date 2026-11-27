import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoProject } from "../src/state/demoProject";
import { emptySelection } from "../src/ui/play/selection";
import { CodeScreen } from "../src/ui/code/CodeScreen";
import type { Studio } from "../src/ui/studio/useStudio";

afterEach(cleanup);

function fakeStudio() {
  const project = createDemoProject();
  const validate = vi.fn(async () => ({ ok: true, eventsPerCycle: 1, preview: [] }));
  const flash = vi.fn();
  const studio = {
    project,
    selection: emptySelection(),
    engine: { validate },
    flash,
    runPad: vi.fn(),
  } as unknown as Studio;
  return { studio, validate, flash };
}

describe("CODE pattern browser integration", () => {
  it("loads a snippet into the selected pad draft without running it", async () => {
    const { studio, flash, validate } = fakeStudio();
    render(<CodeScreen studio={studio} />);

    fireEvent.click(screen.getByRole("button", { name: "PATTERNS" }));
    fireEvent.input(screen.getByLabelText("Search patterns"), { target: { value: "Techno Template" } });
    fireEvent.click(screen.getByRole("button", { name: /Techno Template/ }));

    const textarea = screen.getByRole("textbox", { name: /Code for/ }) as HTMLTextAreaElement;
    await waitFor(() => expect(textarea.value).toContain('s("bd(3,8)")'));
    expect(flash).toHaveBeenCalledWith("PATTERN LOADED — RUN TO APPLY");
    // Loading only replaces the draft; validation may run, but runPad is not called.
    expect(studio.runPad).not.toHaveBeenCalled();
    await waitFor(() => expect(validate).toHaveBeenCalled());
  });
});
