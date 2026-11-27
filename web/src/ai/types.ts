import type { Pad, Project, Quantize } from "../state/types";

export type AiMode = "prompt" | "auto" | "transcribe";
export type ProposalStatus = "pending" | "accepted" | "rejected" | "failed" | "undone";

export interface AiProposal {
  id: string;
  padId: string;
  padLabel: string;
  group: string;
  mode: AiMode;
  before: string;
  after: string;
  status: ProposalStatus;
  auto: boolean;
  createdAt: number;
  error?: string;
}

export interface AiState {
  proposals: AiProposal[];
  undoCount: number;
  busy: boolean;
  autoRunning: boolean;
  skipped: number;
  accepted: number;
  lastError: string | null;
}

export interface AiSettings {
  bars: number;
  energy: number;
  moodX: number;
  moodY: number;
}

export interface AiDeps {
  getProject(): Project;
  getActivePadIds(): readonly string[];
  nowCycle(): number;
  validate(code: string): Promise<{ ok: boolean; error?: string }>;
  applyCode(pad: Pad, code: string, at: Quantize, silent?: boolean): Promise<boolean> | boolean;
  lockPad(padId: string): void;
}

export interface UndoEntry {
  padId: string;
  before: string;
  after: string;
  proposalId: string;
}
