import type { Pad, Quantize } from "../state/types";
import type { PatternModel } from "./model";
import type { AiDeps, AiMode, AiProposal, AiState, ProposalStatus, UndoEntry } from "./types";

const MAX_UNDO = 50;
const MAX_PROPOSALS = 40;

/** Shared state, proposal book and apply/undo plumbing for AiController. */
export abstract class AiControllerBase {
  protected state: AiState = {
    proposals: [],
    undoCount: 0,
    busy: false,
    autoRunning: false,
    skipped: 0,
    accepted: 0,
    lastError: null,
  };
  protected undoStack: UndoEntry[] = [];
  protected proposals: AiProposal[] = [];
  protected idCounter = 0;
  protected listeners = new Set<(state: AiState) => void>();

  constructor(
    protected deps: AiDeps,
    protected model: PatternModel,
  ) {}

  setModel(model: PatternModel): void {
    this.model.cancel();
    this.model = model;
    this.emit();
  }

  getState(): AiState {
    return this.state;
  }

  subscribe(listener: (state: AiState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  protected emit(): void {
    this.state = {
      ...this.state,
      proposals: [...this.proposals],
      undoCount: this.undoStack.length,
    };
    for (const listener of this.listeners) listener(this.state);
  }

  protected setBusy(busy: boolean): void {
    this.state = { ...this.state, busy };
    this.emit();
  }

  protected setError(error: string | null): void {
    this.state = { ...this.state, lastError: error };
    this.emit();
  }

  protected makeProposal(
    pad: Pad,
    code: string,
    mode: AiMode,
    auto: boolean,
    status: ProposalStatus,
  ): AiProposal {
    return {
      id: `ai-${++this.idCounter}-${Date.now()}`,
      padId: pad.id,
      padLabel: pad.label,
      group: pad.group,
      mode,
      before: pad.code,
      after: code,
      status,
      auto,
      createdAt: Date.now(),
    };
  }

  protected updateProposal(id: string, patch: Partial<AiProposal>): void {
    this.proposals = this.proposals.map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.emit();
  }

  protected async applyCode(
    pad: Pad,
    code: string,
    at: Quantize,
    recordUndo: boolean,
    proposalId = "",
  ): Promise<boolean> {
    const before = pad.code;
    const ok = await Promise.resolve(this.deps.applyCode(pad, code, at, true));
    if (!ok) return false;
    if (recordUndo) {
      this.undoStack.push({ padId: pad.id, before, after: code, proposalId });
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    }
    return true;
  }

  protected async applyProposal(
    pad: Pad,
    code: string,
    mode: AiMode,
    auto: boolean,
  ): Promise<boolean> {
    const proposal = this.makeProposal(pad, code, mode, auto, "pending");
    this.proposals = [proposal, ...this.proposals].slice(0, MAX_PROPOSALS);
    this.emit();
    const ok = await this.applyCode(pad, code, "cycle", true, proposal.id);
    this.updateProposal(proposal.id, {
      status: ok ? "accepted" : "failed",
      error: ok ? undefined : "apply failed",
    });
    return ok;
  }
}

export { MAX_PROPOSALS };
