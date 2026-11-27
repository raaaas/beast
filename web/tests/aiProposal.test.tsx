import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiProposal } from "../src/ai/controller";
import { ProposalCard } from "../src/ui/ai/ProposalCard";
import { lineDiff } from "../src/ui/ai/diff";

afterEach(cleanup);

const PROPOSAL: AiProposal = {
  id: "ai-1",
  padId: "acid-303",
  padLabel: "ACID 303",
  group: "bass",
  mode: "prompt",
  before: "note(\"c2\").s(\"sawtooth\")",
  after: "note(\"c2 eb2\").s(\"sawtooth\").lpf(900)",
  status: "pending",
  auto: false,
  createdAt: Date.now(),
};

describe("proposal diff rendering", () => {
  it("renders removed and added lines and the three actions", () => {
    const accept = vi.fn();
    const reject = vi.fn();
    const lock = vi.fn();
    const { container } = render(
      <ProposalCard
        proposal={PROPOSAL}
        onAccept={accept}
        onReject={reject}
        onLock={lock}
      />,
    );
    expect(container.querySelector(".text-danger")?.textContent).toContain("note(\"c2\").s");
    expect(container.querySelector(".text-primary")?.textContent).toContain("note(\"c2 eb2\")");
    fireEvent.click(screen.getByRole("button", { name: "ACCEPT" }));
    fireEvent.click(screen.getByRole("button", { name: "REJECT" }));
    fireEvent.click(screen.getByRole("button", { name: "LOCK PAD" }));
    expect(accept).toHaveBeenCalledWith("ai-1");
    expect(reject).toHaveBeenCalledWith("ai-1");
    expect(lock).toHaveBeenCalledWith("acid-303");
  });

  it("shows AUTO and REVERT for an auto-accepted change", () => {
    render(
      <ProposalCard
        proposal={{ ...PROPOSAL, auto: true, status: "accepted" }}
        onAccept={() => {}}
        onReject={() => {}}
        onLock={() => {}}
      />,
    );
    expect(screen.getByText(/AUTO •/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "REVERT" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ACCEPT" })).toBeNull();
  });

  it("diffs multiple lines with common prefix/suffix", () => {
    const diff = lineDiff("a\nb\nc", "a\nB\nc");
    expect(diff).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "B" },
      { kind: "same", text: "c" },
    ]);
  });
});
