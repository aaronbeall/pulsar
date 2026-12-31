import { describe, expect, it } from 'vitest';
import { brokenAIAlert, budgetAlert, emailText, isAlertRecipient } from './alerts';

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

describe('isAlertRecipient', () => {
  const env = (over: Record<string, unknown>) => ({ EMAIL: { send: async () => ({}) }, ALERT_EMAIL: 'Owner@Example.com ', ...over }) as unknown as Env;
  it('matches only the ALERT_EMAIL account, ignoring case and spaces', () => {
    expect(isAlertRecipient(env({}), 'owner@example.com')).toBe(true);
    expect(isAlertRecipient(env({}), 'other@example.com')).toBe(false);
  });
  it('matches no one when alerts are not set up', () => {
    expect(isAlertRecipient(env({ ALERT_EMAIL: '' }), '')).toBe(false);
    expect(isAlertRecipient(env({ EMAIL: undefined }), 'owner@example.com')).toBe(false);
  });
});
