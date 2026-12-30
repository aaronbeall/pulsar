import { AIError } from './types';

// How each AI failure is worded and what the person can do about it, for both paths: hosted
// Pulsar AI (the Worker's error codes, worker/ai/routes.ts) and the person's own OpenAI key.
// Pure, see errors.test.ts.

const SERVICE_BUSY = 'Pulsar AI had a problem. Try again in a minute.';
const SERVICE_DOWN = "Pulsar AI isn't working right now. The problem is on our side, not anything you did.";

/** The AIError for a failed /api/ai call, from its HTTP status and the Worker's JSON body. */
export function hostedError(status: number, err: { code?: string; message?: string; ref?: unknown }): AIError {
  const ref = typeof err.ref === 'string' ? err.ref : undefined;
  const message = (fallback: string) => err.message || fallback;
  switch (err.code) {
    case 'signin_required':
      return new AIError('signin_required', message('Sign in to use Pulsar AI.'));
    case 'allowance_used':
    case 'cost_cap':
      return new AIError('allowance_used', message("You've used your Pulsar AI."));
    case 'daily_limit':
    case 'burst_limit':
      return new AIError('rate_limited', message('Wait a moment and try again.'));
    case 'busy':
      return new AIError('busy', message('Pulsar AI is very busy right now. Try again later.'));
    case 'upstream_down':
    case 'unavailable':
      return new AIError('service_down', message(SERVICE_DOWN), ref ?? err.code);
    case 'bad_request':
      // The app sent something the Worker won't take: usually an old app talking to a newer Worker.
      return new AIError('service_down', 'Pulsar AI couldn\'t read that request. Reopening the app to update it may fix this.', 'bad_request');
  }
  if (status === 401) return new AIError('signin_required', message('Sign in to use Pulsar AI.'));
  // 'upstream_busy' (or 'upstream', from Workers before the split), or a server error with no
  // JSON body: the Worker failed, or Cloudflare answered for it.
  return new AIError('service_busy', message(SERVICE_BUSY), ref ?? (err.code ? undefined : `http-${status}`));
}

/**
 * The AIError for a failed OpenAI call made with the person's own key. `customModel` is true
 * when they picked the model themselves (Developer settings); otherwise it's Pulsar's default,
 * and a missing model is Pulsar's to fix, not theirs.
 */
export function ownKeyError(status: number, err: { code?: string; message?: string }, model: string, customModel: boolean): AIError {
  const ref = `openai-${status}${err.code ? `-${err.code}` : ''}`;
  if (status === 401) return new AIError('invalid_key', 'OpenAI didn\'t accept your API key. It may have been revoked or mistyped. Check it in Settings.', ref);
  if (status === 429 && err.code === 'insufficient_quota') {
    return new AIError('quota', 'Your OpenAI account is out of credit. Add credit at platform.openai.com, under Billing, then try again.', ref);
  }
  if (status === 429) return new AIError('rate_limited', 'OpenAI is limiting requests on your key. Wait a minute and try again.', ref);
  if (status === 404 || err.code === 'model_not_found') {
    return customModel
      ? new AIError('model', `Your key can't use the model "${model}". Change the model in Settings, under Developer.`, ref)
      : new AIError('service_down', `OpenAI no longer offers the model Pulsar uses ("${model}") to your key. An app update will fix this. Your key is fine.`, ref);
  }
  if (status === 403) {
    return new AIError('service_down', `OpenAI refused this request for your key${err.message ? `: ${err.message}` : '.'}`, ref);
  }
  if (status === 408 || status >= 500) return new AIError('service_busy', 'OpenAI is having trouble right now. Try again in a minute.', ref);
  return new AIError('service_down', `OpenAI turned down the request (${status})${err.message ? `: ${err.message}` : '.'}`, ref);
}

export interface AIErrorHelp {
  message: string;
  /** Trying the same thing again soon could work. */
  canRetry: boolean;
  /** The fix is in Settings (the person's own key or model). */
  openSettings: boolean;
  /** Reference to quote to support, when there is one. */
  ref?: string;
}

/** What to tell the person about a failed AI action, and what they can do next. */
export function describeAIError(e: unknown): AIErrorHelp {
  if (!(e instanceof AIError)) {
    return { message: 'Something went wrong talking to the AI. Try again.', canRetry: true, openSettings: false };
  }
  const settingsCodes: AIError['code'][] = ['no_key', 'invalid_key', 'model'];
  const stuckCodes: AIError['code'][] = ['service_down', 'quota', 'allowance_used', 'invalid_key', 'model', 'no_key'];
  return {
    message: e.message,
    canRetry: !stuckCodes.includes(e.code),
    openSettings: settingsCodes.includes(e.code),
    ...(e.ref ? { ref: e.ref } : {}),
  };
}
