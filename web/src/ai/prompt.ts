export interface PromptContext {
  bpm: number;
  key: string;
  group: string;
}

export function buildSystemPrompt({ bpm, key, group }: PromptContext): string {
  return `You write Strudel live-coding patterns for techno. Reply with ONE code block containing the full new pattern and nothing else. One expression, no "$:", no comments, no semicolons. Keep the same instrument unless asked. Tempo ${bpm} bpm, key ${key}, group ${group}.`;
}

export function buildUserPrompt(
  code: string,
  instruction: string,
  context: PromptContext,
): string {
  return [
    "Current pad code:",
    code,
    "",
    `Instruction: ${instruction}`,
    "",
    `Context: bpm=${context.bpm}, key=${context.key}, group=${context.group}.`,
    "Return only the full replacement expression in one fenced code block.",
  ].join("\n");
}

export function retryInstruction(user: string, error: string): string {
  return `${user}\n\nThe previous replacement failed validation with: ${error}\nFix it and return one fenced code block with the complete expression.`;
}

/** Extract the first fenced code block; null when the model returned none. */
export function extractCodeBlock(text: string): string | null {
  const match = /```[^\n]*\r?\n([\s\S]*?)```/.exec(text);
  if (!match) return null;
  const code = match[1]?.trim();
  return code ? code : null;
}

export function autoInstruction(energy: number, moodX: number, moodY: number): string {
  const energyWord =
    energy > 0.66 ? "denser and more energetic, add accents" : energy > 0.33 ? "keep it moving, slightly evolve" : "sparser, remove elements";
  const toneWord = moodX > 0.6 ? "brighter filter" : moodX < 0.4 ? "darker filter" : "keep the tone";
  const densityWord = moodY > 0.6 ? "dense rhythm" : moodY < 0.4 ? "sparse rhythm" : "steady rhythm";
  return `${energyWord}, ${toneWord}, ${densityWord}. Keep the same instrument and stay in the same key.`;
}
