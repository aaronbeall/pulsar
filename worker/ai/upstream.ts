// How a failed OpenAI call reaches the app. Two kinds, because they call for different things
// from the person: a passing hiccup at OpenAI (try again in a minute) or something only Pulsar
// can fix, such as a retired model, a revoked key or an empty OpenAI balance (trying again
// won't help, so the app points to the Planner instead). Either way the reservation is
// released, so nothing counts against the account's allowance. Pure, see upstream.test.ts.

export type UpstreamErrorCode = 'upstream_busy' | 'upstream_down';

export interface UpstreamFailure {
  code: UpstreamErrorCode;
  message: string;
  /** Short and safe to show: lets a support email be matched to the Worker's logs. */
  ref: string;
}

export const UPSTREAM_BUSY_MESSAGE =
  "The AI service Pulsar uses is having trouble right now. It didn't count against your allowance. Try again in a minute.";
export const UPSTREAM_DOWN_MESSAGE =
  "Pulsar AI isn't working right now. The problem is on our side, not anything you did, and it didn't count against your allowance.";

/** OpenAI's own error code from a failed response body, if it has one ("model_not_found"). */
export function openAIErrorCode(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown; type?: unknown } };
    const code = parsed?.error?.code ?? parsed?.error?.type;
    return typeof code === 'string' && /^[\w.-]{1,64}$/.test(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Classify a failed OpenAI call. `status` 0 means OpenAI couldn't be reached at all.
 * Timeouts, rate limits and server errors pass; every other 4xx (bad model, bad key, no
 * credit, a request OpenAI won't take) stays broken until Pulsar changes something.
 */
export function classifyUpstreamError(status: number, body = ''): UpstreamFailure {
  const openaiCode = openAIErrorCode(body);
  const ref = status === 0 ? 'openai-unreachable' : `openai-${status}${openaiCode ? `-${openaiCode}` : ''}`;
  const passing =
    status === 0 || status === 408 || status === 409 || status >= 500 || (status === 429 && openaiCode !== 'insufficient_quota');
  return passing
    ? { code: 'upstream_busy', message: UPSTREAM_BUSY_MESSAGE, ref }
    : { code: 'upstream_down', message: UPSTREAM_DOWN_MESSAGE, ref };
}
