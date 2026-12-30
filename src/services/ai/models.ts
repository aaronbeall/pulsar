// Shared by the bring-your-own-key path and the Worker, so keep it free of browser-only imports.

/**
 * gpt-5 and later, and the o-series, are reasoning models: they accept reasoning_effort, and a
 * low setting keeps a routine generation to a few seconds. Older models reject the parameter.
 */
export function isReasoningModel(model: string): boolean {
  return /^(gpt-([5-9]|\d{2,})|o\d)/.test(model);
}
