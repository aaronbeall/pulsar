import { spentToday } from '../ai/usage';
import { dailyBudgetMicros, hostedAIAvailable, modelFor, openaiUrl } from '../ai/routes';
import { AlertState, CheckName, CheckResult, Notice, composeEmail, decide, judgeBudget, judgeFailures } from './checks';

// The hourly health check (the Worker's `scheduled` handler, cron in wrangler.jsonc). It
// makes a tiny real OpenAI request with the live model, looks at how many hosted AI calls
// failed in the last hour, and compares today's spend to the daily budget. Problems are
// logged as errors (so Workers Issues picks them up) and emailed to ALERT_EMAIL through the
// EMAIL binding: once when a check starts failing, daily while it stays failing, and once
// when it recovers. Without ALERT_EMAIL or EMAIL (local dev, Previews) it only logs.

const HOUR_MS = 60 * 60 * 1000;
const ALERT_FROM = { email: 'alerts@pulsarworkouts.app', name: 'Pulsar health check' };

/** One cheap chat completion with the configured model. Catches retired models, bad keys, empty balance. */
async function checkOpenAI(env: Env): Promise<CheckResult> {
  const model = modelFor(env);
  try {
    const res = await fetch(openaiUrl(env), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Health check. Reply with the JSON {"ok":true}.' }],
        response_format: { type: 'json_object' },
      }),
    });
    if (res.ok) return { name: 'openai', ok: true, detail: `${model} answered` };
    const body = (await res.text().catch(() => '')).slice(0, 400);
    return { name: 'openai', ok: false, detail: `${model}: HTTP ${res.status} ${body}` };
  } catch (e) {
    return { name: 'openai', ok: false, detail: `${model}: could not reach OpenAI (${String(e)})` };
  }
}

async function checkFailures(db: D1Database, now: number): Promise<CheckResult> {
  const row = await db
    .prepare(
      `SELECT SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed, COUNT(*) AS total
       FROM ai_usage WHERE createdAt >= ?`
    )
    .bind(now - HOUR_MS)
    .first<{ failed: number | null; total: number | null }>();
  return judgeFailures(row?.failed ?? 0, row?.total ?? 0);
}

export async function runHealthCheck(env: Env, now = Date.now()): Promise<void> {
  if (!hostedAIAvailable(env)) return; // nothing to watch without hosted AI

  const results = await Promise.all([
    checkOpenAI(env),
    checkFailures(env.DB, now),
    spentToday(env.DB, now).then((spent) => judgeBudget(spent, dailyBudgetMicros(env))),
  ]);

  const { results: rows } = await env.DB.prepare(`SELECT "check", failingSince, lastAlertAt FROM health_alert`).all<
    AlertState & { check: CheckName }
  >();
  const states = new Map(rows.map((r) => [r.check, { failingSince: r.failingSince, lastAlertAt: r.lastAlertAt }]));

  const notices: Notice[] = [];
  const writes: D1PreparedStatement[] = [];
  for (const result of results) {
    if (!result.ok) console.error('Health check failing', result.name, result.detail);
    const state = states.get(result.name) ?? null;
    const decision = decide(result, state, now);
    if (decision.send) notices.push({ result, send: decision.send, failingSince: decision.next?.failingSince ?? state?.failingSince });
    if (decision.next) {
      writes.push(
        env.DB.prepare(
          `INSERT INTO health_alert ("check", failingSince, lastAlertAt) VALUES (?, ?, ?)
           ON CONFLICT ("check") DO UPDATE SET failingSince = excluded.failingSince, lastAlertAt = excluded.lastAlertAt`
        ).bind(result.name, decision.next.failingSince, decision.next.lastAlertAt)
      );
    } else if (state) {
      writes.push(env.DB.prepare(`DELETE FROM health_alert WHERE "check" = ?`).bind(result.name));
    }
  }

  if (notices.length) {
    // Both are missing on Previews and in local dev.
    const { EMAIL, ALERT_EMAIL } = env as Partial<Pick<Env, 'EMAIL' | 'ALERT_EMAIL'>>;
    if (EMAIL && ALERT_EMAIL) {
      const site = (env.AUTH_ORIGINS || '').split(',')[0]?.trim() || 'Pulsar';
      const { subject, text } = composeEmail(notices, site);
      // If the email fails, don't remember the state, so the next run tries again.
      try {
        await EMAIL.send({ from: ALERT_FROM, to: ALERT_EMAIL, subject, text });
      } catch (e) {
        console.error('Health check email failed', e);
        return;
      }
    } else {
      console.warn('Health check has news but no ALERT_EMAIL/EMAIL to send it to', notices.map((n) => `${n.send} ${n.result.name}`));
    }
  }
  if (writes.length) await env.DB.batch(writes);
}
