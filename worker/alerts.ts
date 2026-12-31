import { isComped } from './ai/usage';

// Emails the owner when real use shows that Pulsar AI is broken, as opposed to having a
// passing hiccup: a hosted AI call that OpenAI rejected as `upstream_down` (retired model,
// revoked key, empty balance, a request it won't take; see ai/upstream.ts), or the daily
// budget's circuit breaker turning hosted AI off for everyone. No polling and no test
// requests: an alert only ever comes from a real person's call.
//
// Each alert key (the failure's ref, such as "openai-404-model_not_found") is emailed at most
// once a day, so an outage sends one email a day, not one per failed call. The last send per
// key is in the `alert` table. The email goes to ALERT_EMAIL through the EMAIL send-email
// binding; without them (Previews, local dev) the alert is only logged.

export const REPEAT_MS = 24 * 60 * 60 * 1000;
const ALERT_FROM = { email: 'alerts@pulsarworkouts.app', name: 'Pulsar alerts' };

export interface Alert {
  /** What went wrong, stable across occurrences: one email per key per day. */
  key: string;
  subject: string;
  /** Details of the call that raised it. */
  detail: string;
}

/** Alert for a hosted AI call that failed in a way only a change on Pulsar's side will fix. */
export function brokenAIAlert(ref: string, info: { kind: string; model: string; status: number; body: string }): Alert {
  return {
    key: ref,
    subject: `Pulsar AI is broken: ${ref}`,
    detail: [
      `A ${info.kind} request on ${info.model} failed with HTTP ${info.status}, and retrying won't fix it.`,
      'Likely causes: the model was retired, the OpenAI key was revoked, or the OpenAI balance ran out.',
      '',
      `OpenAI said: ${info.body.slice(0, 500) || '(empty body)'}`,
    ].join('\n'),
  };
}

/** Alert for the daily budget circuit breaker: hosted AI is off for everyone until midnight UTC. */
export function budgetAlert(spentMicros: number, budgetMicros: number): Alert {
  const usd = (m: number) => `$${(m / 1_000_000).toFixed(2)}`;
  return {
    key: 'daily_budget',
    subject: 'Pulsar AI hit its daily budget and is off until midnight UTC',
    detail: `Today's hosted AI spend is ${usd(spentMicros)} against AI_DAILY_BUDGET_USD of ${usd(budgetMicros)}. Every hosted AI request is refused until the UTC day ends. Raise the budget in wrangler.jsonc if this is real use, or look for abuse if it isn't.`,
  };
}

export function emailText(alert: Alert, site: string, now: number): string {
  return [
    `${alert.subject}`,
    `Seen on ${site} at ${new Date(now).toISOString()}.`,
    '',
    alert.detail,
    '',
    'Logs: Cloudflare dashboard > Workers & Pages > pulsar > Observability (search "[pulsar-ai]").',
    "You'll get this again at most once a day while it keeps happening.",
  ].join('\n');
}

/** ALERT_EMAIL and the EMAIL binding, when both are set (neither is on Previews or in local dev). */
function alertMailer(env: Env) {
  const { EMAIL, ALERT_EMAIL } = env as Partial<Pick<Env, 'EMAIL' | 'ALERT_EMAIL'>>;
  return EMAIL && ALERT_EMAIL?.trim() ? { EMAIL, to: ALERT_EMAIL.trim() } : null;
}

async function sendAlertEmail(env: Env, mailer: NonNullable<ReturnType<typeof alertMailer>>, alert: Alert, now: number) {
  const site = (env.AUTH_ORIGINS || '').split(',')[0]?.trim() || 'Pulsar';
  await mailer.EMAIL.send({ from: ALERT_FROM, to: mailer.to, subject: alert.subject, text: emailText(alert, site, now) });
}

/**
 * Log the alert and email it, unless this key was already emailed in the last day. Never
 * throws, so it's safe in waitUntil.
 */
export async function raiseAlert(env: Env, alert: Alert, now = Date.now()): Promise<void> {
  console.error('[pulsar-alert]', alert.key, alert.subject);
  try {
    const mailer = alertMailer(env);
    if (!mailer) return;

    // Claim the send in one statement, so concurrent failures send one email between them.
    const claimed = await env.DB.prepare(
      `INSERT INTO alert ("key", lastSentAt) VALUES (?1, ?2)
       ON CONFLICT ("key") DO UPDATE SET lastSentAt = excluded.lastSentAt WHERE alert.lastSentAt <= ?3
       RETURNING "key"`
    )
      .bind(alert.key, now, now - REPEAT_MS)
      .first();
    if (!claimed) return;

    try {
      await sendAlertEmail(env, mailer, alert, now);
    } catch (e) {
      // Let the next occurrence try again.
      await env.DB.prepare(`UPDATE alert SET lastSentAt = 0 WHERE "key" = ?`).bind(alert.key).run();
      throw e;
    }
  } catch (e) {
    console.error('[pulsar-alert] could not send', alert.key, e);
  }
}

/**
 * Whether this signed-in account may send a test alert: the ALERT_EMAIL account itself, or an
 * account on COMPED_EMAILS (the owner's own accounts), since ALERT_EMAIL is often an inbox no
 * one signs in to Pulsar with. The test still goes only to ALERT_EMAIL.
 */
export function mayTestAlerts(env: Env, email: string): boolean {
  if (!alertMailer(env)) return false;
  return [env.ALERT_EMAIL, env.COMPED_EMAILS].some((list) => isComped(list, email));
}

/**
 * Send a test alert now, skipping the once-a-day limit, to check the setup end to end.
 * Returns what went wrong, or null when the email was handed to Cloudflare.
 */
export async function sendTestAlert(env: Env, now = Date.now()): Promise<string | null> {
  const mailer = alertMailer(env);
  if (!mailer) return 'ALERT_EMAIL or the EMAIL binding is not set here.';
  try {
    await sendAlertEmail(env, mailer, {
      key: 'test',
      subject: 'Pulsar alerts are working',
      detail: 'This is a test alert you asked for. Real alerts look like this, with what failed and what OpenAI said.',
    }, now);
    return null;
  } catch (e) {
    console.error('[pulsar-alert] test send failed', e);
    return e instanceof Error ? e.message : String(e);
  }
}
