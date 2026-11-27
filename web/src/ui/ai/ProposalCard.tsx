import type { AiProposal } from "../../ai/controller";
import { lineDiff } from "./diff";

function when(createdAt: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - createdAt) / 1000));
  if (seconds < 5) return "JUST NOW";
  if (seconds < 60) return `${seconds}S AGO`;
  return `${Math.round(seconds / 60)}M AGO`;
}

export function ProposalCard({
  proposal,
  onAccept,
  onReject,
  onLock,
}: {
  proposal: AiProposal;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onLock: (padId: string) => void;
}) {
  const diff = lineDiff(proposal.before, proposal.after);
  const pending = proposal.status === "pending";
  const accepted = proposal.status === "accepted";
  return (
    <article
      class={`flex shrink-0 flex-col gap-2 rounded-md border-2 p-3 ${
        pending ? "border-ai/80 bg-surface-raised glow-group" : "border-outline bg-surface"
      }`}
    >
      <div class="flex items-center justify-between gap-2">
        <span class="truncate font-label text-[12px] uppercase tracking-wider text-on-surface">
          {proposal.padLabel} • {proposal.group}
        </span>
        <span
          class={`shrink-0 font-code text-[10px] ${
            proposal.status === "failed" ? "text-danger" : "text-on-surface-dim"
          }`}
        >
          {proposal.status === "failed"
            ? proposal.error ?? "FAILED"
            : proposal.auto && accepted
              ? `AUTO • ${when(proposal.createdAt)}`
              : when(proposal.createdAt)}
        </span>
      </div>

      <div class="max-h-40 overflow-auto rounded-sm border border-outline bg-background p-2 font-code text-[12px] leading-5">
        {diff.map((line, index) => (
          <div
            key={index}
            class={
              line.kind === "removed"
                ? "bg-danger/10 px-2 text-danger"
                : line.kind === "added"
                  ? "bg-primary/10 px-2 text-primary"
                  : "px-2 text-on-surface-dim"
            }
          >
            {line.kind === "removed" ? "- " : line.kind === "added" ? "+ " : "  "}
            <span class="whitespace-pre-wrap break-all">{line.text}</span>
          </div>
        ))}
      </div>

      <div class="flex items-center gap-2">
        {pending ? (
          <button
            type="button"
            class="h-9 rounded-sm bg-primary px-4 font-label text-[11px] font-bold uppercase text-background"
            onClick={() => onAccept(proposal.id)}
          >
            ACCEPT
          </button>
        ) : null}
        <button
          type="button"
          class="h-9 rounded-sm border border-outline bg-surface-raised px-4 font-label text-[11px] uppercase text-on-surface"
          onClick={() => onReject(proposal.id)}
        >
          {accepted ? "REVERT" : "REJECT"}
        </button>
        <button
          type="button"
          class="ml-auto h-9 rounded-sm border border-outline bg-surface px-3 font-label text-[10px] uppercase text-on-surface-dim hover:text-warning"
          onClick={() => onLock(proposal.padId)}
        >
          LOCK PAD
        </button>
      </div>
    </article>
  );
}
