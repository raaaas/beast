import type { Pad, Project } from "../state/types";
import type { PatternModel } from "./model";
import { buildSystemPrompt, buildUserPrompt, extractCodeBlock, retryInstruction } from "./prompt";

export function keyOf(pad: Pad): string {
  if (pad.visual?.type === "mono") return `${pad.visual.root} ${pad.visual.scale}`;
  return "Am";
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Generate one edit, validate it, retry once with the error, never return invalid code. */
export async function generateValidatedEdit({
  model,
  pad,
  project,
  instruction,
  token,
  isCurrent,
  validate,
}: {
  model: PatternModel;
  pad: Pad;
  project: Project;
  instruction: string;
  token: number;
  isCurrent: (token: number) => boolean;
  validate: (code: string) => Promise<{ ok: boolean; error?: string }>;
}): Promise<{ code: string | null; error: string | null }> {
  const context = { bpm: project.master.bpm, key: keyOf(pad), group: pad.group };
  const system = buildSystemPrompt(context);
  let user = buildUserPrompt(pad.code, instruction, context);
  let lastError = "model returned no fenced code block";

  for (let attempt = 0; attempt < 2; attempt++) {
    if (!isCurrent(token)) return { code: null, error: null };
    let text = "";
    try {
      for await (const chunk of model.generate({
        system,
        user,
        maxTokens: 220,
        temperature: 0.7,
      })) {
        text += chunk;
        if (!isCurrent(token)) {
          model.cancel();
          return { code: null, error: null };
        }
      }
    } catch (error) {
      lastError = message(error);
      user = retryInstruction(user, lastError);
      continue;
    }
    const code = extractCodeBlock(text);
    if (code) {
      const result = await validate(code);
      if (result.ok) return { code, error: null };
      lastError = result.error ?? "invalid pattern";
    }
    user = retryInstruction(user, lastError);
  }
  return { code: null, error: "AI COULD NOT CHANGE THIS PAD" };
}
