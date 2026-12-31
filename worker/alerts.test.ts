import { describe, expect, it } from 'vitest';
import { brokenAIAlert, budgetAlert, emailText, mayTestAlerts } from './alerts';

describe('brokenAIAlert', () => {
  it('keys on the failure ref and carries what OpenAI said', () => {
    const alert = brokenAIAlert('openai-404-model_not_found', {
      kind: 'plan',
      model: 'gpt-5-mini',
      status: 404,
      body: '{"error":{"code":"model_not_found"}}',
    });
    expect(alert.key).toBe('openai-404-model_not_found');
    expect(alert.subject).toBe('Pulsar AI is broken: openai-404-model_not_found');
    expect(alert.detail).toContain('A plan request on gpt-5-mini failed with HTTP 404');
    expect(alert.detail).toContain('model_not_found');
  });
  it('copes with an empty body', () => {
    expect(brokenAIAlert('openai-401', { kind: 'edit', model: 'm', status: 401, body: '' }).detail).toContain('(empty body)');
  });
});

describe('budgetAlert', () => {
  it('has one key and shows the numbers', () => {
    const alert = budgetAlert(10_250_000, 10_000_000);
    expect(alert.key).toBe('daily_budget');
    expect(alert.detail).toContain('$10.25 against AI_DAILY_BUDGET_USD of $10.00');
  });
});

describe('emailText', () => {
  it('names the site and time, then the details', () => {
    const text = emailText({ key: 'k', subject: 'Subject', detail: 'Detail' }, 'https://pulsarworkouts.app', 0);
    expect(text).toContain('Seen on https://pulsarworkouts.app at 1970-01-01T00:00:00.000Z.');
    expect(text).toContain('Detail');
  });
});

describe('mayTestAlerts', () => {
  const env = (over: Record<string, unknown>) =>
    ({ EMAIL: { send: async () => ({}) }, ALERT_EMAIL: 'Alerts@Example.com ', COMPED_EMAILS: 'owner@example.com', ...over }) as unknown as Env;
  it('lets the ALERT_EMAIL account and comped accounts test', () => {
    expect(mayTestAlerts(env({}), 'alerts@example.com')).toBe(true);
    expect(mayTestAlerts(env({}), 'OWNER@example.com')).toBe(true);
  });
  it('refuses everyone else', () => {
    expect(mayTestAlerts(env({}), 'other@example.com')).toBe(false);
    expect(mayTestAlerts(env({ COMPED_EMAILS: '' }), 'owner@example.com')).toBe(false);
  });
  it('refuses everyone when alerts are not set up', () => {
    expect(mayTestAlerts(env({ ALERT_EMAIL: '' }), 'owner@example.com')).toBe(false);
    expect(mayTestAlerts(env({ EMAIL: undefined }), 'alerts@example.com')).toBe(false);
  });
});
