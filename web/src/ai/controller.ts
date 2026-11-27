import type { Pad } from "../state/types";
import { AiControllerBase, MAX_PROPOSALS } from "./controllerBase";
import { eligiblePads } from "./eligibility";
import { generateValidatedEdit } from "./generate";
import { autoInstruction } from "./prompt";
import { planTranscription } from "./transcribe";
import type { AiProposal, AiSettings } from "./types";

export type { AiDeps, AiMode, AiProposal, AiSettings, AiState, ProposalStatus } from "./types";

interface PendingGeneration {
  token: number;
  pad: Pad;
  code: string;
  boundary: number;
}

export class AiController extends AiControllerBase {
  private settings: AiSettings = { bars: 8, energy: 0.5, moodX: 0.5, moodY: 0.5 };
  private pending: PendingGeneration | null = null;
  private genToken = 0;
  private nextBoundary = 0;
  private padCursor = 0;
  private ticking = false;

  setSettings(patch: Partial<AiSettings>): void {
    this.settings = { ...this.settings, ...patch };
    if (this.state.autoRunning) this.nextBoundary = this.boundaryAfter(this.deps.nowCycle());
    this.emit();
  }

  getSettings(): AiSettings {
    return { ...this.settings };
  }

  private choosePad(): Pad | null {
    const eligible = eligiblePads(this.deps.getProject());
    if (eligible.length === 0) return null;
    const active = new Set(this.deps.getActivePadIds());
    const activeEligible = eligible.filter((pad) => active.has(pad.id));
    const pool = activeEligible.length > 0 ? activeEligible : eligible;
    const pad = pool[this.padCursor % pool.length] ?? null;
    this.padCursor++;
    return pad;
  }

  private boundaryAfter(now: number): number {
    const bars = Math.max(1, Math.round(this.settings.bars));
    return (Math.floor(now / bars) + 1) * bars;
  }

  startAuto(): void {
    if (this.state.autoRunning) return;
    this.state = { ...this.state, autoRunning: true, skipped: 0, lastError: null };
    this.nextBoundary = this.boundaryAfter(this.deps.nowCycle());
    this.emit();
    void this.prepareAuto();
  }

  stopAuto(): void {
    this.state = { ...this.state, autoRunning: false, busy: false };
    this.genToken++;
    this.pending = null;
    this.model.cancel();
    this.emit();
  }

  /** PANIC path: invalidate any in-flight prompt/auto generation immediately. */
  cancel(): void {
    this.genToken++;
    this.pending = null;
    this.model.cancel();
    this.state = { ...this.state, autoRunning: false, busy: false };
    this.emit();
  }

  private async prepareAuto(): Promise<void> {
    if (!this.state.autoRunning) return;
    const pad = this.choosePad();
    if (!pad) {
      this.setError("NO ELIGIBLE PAD — ENABLE AI TOUCH FOR A COLUMN");
      return;
    }
    const token = ++this.genToken;
    this.setBusy(true);
    this.setError(null);
    const instruction = autoInstruction(this.settings.energy, this.settings.moodX, this.settings.moodY);
    const result = await generateValidatedEdit({
      model: this.model,
      pad,
      project: this.deps.getProject(),
      instruction,
      token,
      isCurrent: (candidate) => candidate === this.genToken && this.state.autoRunning,
      validate: (code) => this.deps.validate(code),
    });
    if (token !== this.genToken || !this.state.autoRunning) return;
    if (result.code === null) {
      this.pending = null;
      if (result.error) this.setError(result.error);
      this.setBusy(false);
      return;
    }
    this.pending = { token, pad, code: result.code, boundary: this.nextBoundary };
    this.setBusy(false);
  }

  async tick(cycle: number): Promise<void> {
    if (this.ticking || !this.state.autoRunning || cycle < this.nextBoundary) return;
    this.ticking = true;
    try {
      const due = this.pending;
      if (due && due.token === this.genToken && due.boundary === this.nextBoundary) {
        const ok = await this.applyProposal(due.pad, due.code, "auto", true);
        this.state = {
          ...this.state,
          accepted: this.state.accepted + (ok ? 1 : 0),
          skipped: this.state.skipped + (ok ? 0 : 1),
        };
      } else {
        this.state = { ...this.state, skipped: this.state.skipped + 1 };
        this.model.cancel();
      }
      this.pending = null;
      this.genToken++;
      this.nextBoundary = this.boundaryAfter(cycle);
      this.emit();
      void this.prepareAuto();
    } finally {
      this.ticking = false;
    }
  }

  async prompt(instruction: string, targetPadId?: string): Promise<AiProposal | null> {
    if (this.state.autoRunning) this.stopAuto();
    if (!instruction.trim()) {
      this.setError("PROMPT IS EMPTY");
      return null;
    }
    const eligible = eligiblePads(this.deps.getProject());
    const active = new Set(this.deps.getActivePadIds());
    const pad =
      eligible.find((candidate) => candidate.id === targetPadId) ??
      eligible.find((candidate) => active.has(candidate.id)) ??
      eligible[0];
    if (!pad) {
      this.setError("NO ELIGIBLE PAD — ENABLE AI TOUCH FOR A COLUMN");
      return null;
    }
    this.setBusy(true);
    this.setError(null);
    const token = ++this.genToken;
    const result = await generateValidatedEdit({
      model: this.model,
      pad,
      project: this.deps.getProject(),
      instruction,
      token,
      isCurrent: (candidate) => candidate === this.genToken,
      validate: (code) => this.deps.validate(code),
    });
    this.setBusy(false);
    if (result.code === null) {
      this.setError(result.error ?? "AI COULD NOT CHANGE THIS PAD");
      return null;
    }
    const proposal = this.makeProposal(pad, result.code, "prompt", false, "pending");
    this.proposals = [proposal, ...this.proposals].slice(0, MAX_PROPOSALS);
    this.emit();
    return proposal;
  }

  async accept(id: string): Promise<void> {
    const proposal = this.proposals.find((item) => item.id === id);
    if (!proposal || proposal.status !== "pending") return;
    const pad = this.deps.getProject().pads.find((item) => item.id === proposal.padId);
    if (!pad || pad.locked) {
      this.updateProposal(id, { status: "failed", error: "pad locked" });
      return;
    }
    const ok = await this.applyCode(pad, proposal.after, "cycle", true, proposal.id);
    this.updateProposal(id, { status: ok ? "accepted" : "failed", error: ok ? undefined : "apply failed" });
    if (ok) {
      this.state = { ...this.state, accepted: this.state.accepted + 1 };
      this.emit();
    }
  }

  async reject(id: string): Promise<void> {
    const proposal = this.proposals.find((item) => item.id === id);
    if (!proposal) return;
    if (proposal.status === "accepted") {
      const pad = this.deps.getProject().pads.find((item) => item.id === proposal.padId);
      if (pad) await this.applyCode(pad, proposal.before, "cycle", false);
    }
    this.updateProposal(id, { status: "rejected" });
  }

  async undo(): Promise<void> {
    const entry = this.undoStack.pop();
    if (!entry) return;
    const pad = this.deps.getProject().pads.find((item) => item.id === entry.padId);
    if (pad) await this.applyCode(pad, entry.before, "cycle", false);
    this.updateProposal(entry.proposalId, { status: "undone" });
    this.state = { ...this.state, undoCount: this.undoStack.length };
    this.emit();
  }

  lockPad(padId: string): void {
    this.deps.lockPad(padId);
    for (const proposal of this.proposals) {
      if (proposal.padId === padId && proposal.status === "pending") {
        this.updateProposal(proposal.id, { status: "rejected", error: "pad locked" });
      }
    }
  }

  async transcribe(gridText: string): Promise<number> {
    if (this.state.autoRunning) this.stopAuto();
    const plan = await planTranscription(
      this.deps.getProject(),
      gridText,
      (code) => this.deps.validate(code),
    );
    if (plan.error) this.setError(plan.error);
    if (plan.entries.length === 0) return 0;
    let applied = 0;
    for (const entry of plan.entries) {
      const proposal = this.makeProposal(entry.pad, entry.code, "transcribe", true, "pending");
      this.proposals = [proposal, ...this.proposals].slice(0, MAX_PROPOSALS);
      const ok = await this.applyCode(entry.pad, entry.code, "cycle", true, proposal.id);
      this.updateProposal(proposal.id, { status: ok ? "accepted" : "failed" });
      if (!ok) continue;
      applied++;
      this.state = { ...this.state, accepted: this.state.accepted + 1 };
      this.emit();
    }
    if (applied === 0) this.setError("NO ELIGIBLE PADS FOR GRID LANES");
    return applied;
  }
}
