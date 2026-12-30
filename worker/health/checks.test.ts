import { describe, expect, it } from 'vitest';
import { REMIND_EVERY_MS, composeEmail, decide, judgeBudget, judgeFailures } from './checks';

const failing = { name: 'openai' as const, ok: false, detail: 'gpt-x: HTTP 404 model_not_found' };
const passing = { ...failing, ok: true, detail: 'gpt-x answered' };

describe('judgeFailures', () => {
  it('flags at least 3 failures that are at least half of the calls', () => {
    expect(judgeFailures(3, 6).ok).toBe(false);
    expect(judgeFailures(5, 5).ok).toBe(false);
  });
  it('ignores a stray failure or a mostly healthy hour', () => {
    expect(judgeFailures(2, 2).ok).toBe(true);
    expect(judgeFailures(3, 7).ok).toBe(true);
    expect(judgeFailures(0, 0).ok).toBe(true);
  });
});

describe('judgeBudget', () => {
  it('flags spend at 80% of the daily budget', () => {
    expect(judgeBudget(7_999_999, 10_000_000).ok).toBe(true);
    const r = judgeBudget(8_000_000, 10_000_000);
    expect(r.ok).toBe(false);
    expect(r.detail).toContain('$8.00 of the $10.00');
  });
});

describe('decide', () => {
  const now = 1_000_000_000_000;
  it('alerts at once on a new failure', () => {
    expect(decide(failing, null, now)).toEqual({ send: 'alert', next: { failingSince: now, lastAlertAt: now } });
  });
  it('stays quiet while a known failure is recent, then reminds daily', () => {
    const state = { failingSince: now, lastAlertAt: now };
    expect(decide(failing, state, now + REMIND_EVERY_MS - 1)).toEqual({ send: null, next: state });
    expect(decide(failing, state, now + REMIND_EVERY_MS)).toEqual({
      send: 'reminder',
      next: { failingSince: now, lastAlertAt: now + REMIND_EVERY_MS },
    });
  });
  it('reports a recovery once', () => {
    expect(decide(passing, { failingSince: now, lastAlertAt: now }, now)).toEqual({ send: 'recovered', next: null });
    expect(decide(passing, null, now)).toEqual({ send: null, next: null });
  });
});

describe('composeEmail', () => {
  it('leads with problems and includes the detail', () => {
    const { subject, text } = composeEmail(
      [
        { result: failing, send: 'alert', failingSince: 0 },
        { result: { name: 'ai_budget', ok: true, detail: 'fine' }, send: 'recovered' },
      ],
      'https://pulsarworkouts.app'
    );
    expect(subject).toBe('Pulsar problem: OpenAI test request');
    expect(text).toContain('Failing: OpenAI test request (failing since 1970-01-01T00:00:00.000Z)');
    expect(text).toContain('model_not_found');
    expect(text).toContain("OK again: Today's Pulsar AI spend");
  });
  it('says recovered when nothing is failing', () => {
    expect(composeEmail([{ result: passing, send: 'recovered' }], 'x').subject).toBe('Pulsar recovered: OpenAI test request');
  });
});
