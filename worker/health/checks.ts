// Pure parts of the hourly health check (worker/health/run.ts): what counts as a problem, and
// when a problem is worth an email. Kept free of Cloudflare APIs so they can be unit tested.

export type CheckName = 'openai' | 'ai_failures' | 'ai_budget';

export interface CheckResult {
  name: CheckName;
  ok: boolean;
  /** One line for the email: what was seen. */
  detail: string;
}

/** What's remembered about a check that is currently failing (table health_alert). */
export interface AlertState {
  failingSince: number;
  lastAlertAt: number;
}

/** A failing check is emailed again at most this often, so a long outage isn't hourly spam. */
export const REMIND_EVERY_MS = 24 * 60 * 60 * 1000;

export const CHECK_TITLES: Record<CheckName, string> = {
  openai: 'OpenAI test request',
  ai_failures: 'Failed Pulsar AI calls (last hour)',
  ai_budget: "Today's Pulsar AI spend",
};

/** Hosted AI calls in the last hour are failing: at least 3, and at least half of them. */
export function judgeFailures(failed: number, total: number): CheckResult {
  const ok = !(failed >= 3 && failed * 2 >= total);
  return { name: 'ai_failures', ok, detail: `${failed} of ${total} calls failed in the last hour` };
}

/** Today's spend has reached 80% of AI_DAILY_BUDGET_USD, after which hosted AI shuts off. */
export function judgeBudget(spentMicros: number, budgetMicros: number): CheckResult {
  const ok = spentMicros < budgetMicros * 0.8;
  const usd = (m: number) => `$${(m / 1_000_000).toFixed(2)}`;
  return { name: 'ai_budget', ok, detail: `${usd(spentMicros)} of the ${usd(budgetMicros)} daily budget spent (UTC day)` };
}

export type Decision =
  | { send: 'alert' | 'reminder'; next: AlertState }
  | { send: 'recovered'; next: null }
  | { send: null; next: AlertState | null };

/**
 * Whether this run's result for one check should be emailed, and what to remember. A new
 * failure is sent at once, a continuing one once a day, and a recovery once.
 */
export function decide(result: CheckResult, state: AlertState | null, now: number): Decision {
  if (result.ok) return state ? { send: 'recovered', next: null } : { send: null, next: null };
  if (!state) return { send: 'alert', next: { failingSince: now, lastAlertAt: now } };
  if (now - state.lastAlertAt >= REMIND_EVERY_MS) return { send: 'reminder', next: { ...state, lastAlertAt: now } };
  return { send: null, next: state };
}

export interface Notice {
  result: CheckResult;
  send: 'alert' | 'reminder' | 'recovered';
  failingSince?: number;
}

/** The email for one run's notices: subject leads with the worst news. */
export function composeEmail(notices: Notice[], site: string): { subject: string; text: string } {
  const failing = notices.filter((n) => n.send !== 'recovered');
  const subject = failing.length
    ? `Pulsar problem: ${failing.map((n) => CHECK_TITLES[n.result.name]).join(', ')}`
    : `Pulsar recovered: ${notices.map((n) => CHECK_TITLES[n.result.name]).join(', ')}`;
  const lines = notices.map((n) => {
    const since = n.failingSince != null ? ` (failing since ${new Date(n.failingSince).toISOString()})` : '';
    const label = n.send === 'recovered' ? 'OK again' : n.send === 'reminder' ? 'Still failing' : 'Failing';
    return `${label}: ${CHECK_TITLES[n.result.name]}${since}\n  ${n.result.detail}`;
  });
  const text = [
    `Pulsar's hourly health check on ${site}:`,
    '',
    ...lines,
    '',
    'Logs: Cloudflare dashboard > Workers & Pages > pulsar > Observability.',
    'A failing check is emailed again once a day until it recovers.',
  ].join('\n');
  return { subject, text };
}
