import { describe, expect, it } from 'vitest';
import { describeAIError, hostedError, ownKeyError } from './errors';
import { AIError } from './types';

describe('hostedError', () => {
  it('turns a broken AI service into service_down with its ref, keeping the Worker\'s words', () => {
    const e = hostedError(502, { code: 'upstream_down', message: "Pulsar AI isn't working right now.", ref: 'openai-404-model_not_found' });
    expect(e.code).toBe('service_down');
    expect(e.ref).toBe('openai-404-model_not_found');
    expect(e.message).toBe("Pulsar AI isn't working right now.");
  });

  it('treats a passing upstream problem, the old "upstream" code and a bare 5xx as retryable', () => {
    expect(hostedError(502, { code: 'upstream_busy', message: 'm', ref: 'openai-500' }).code).toBe('service_busy');
    expect(hostedError(502, { code: 'upstream', message: 'The AI service had a problem. Try again.' }).code).toBe('service_busy');
    const bare = hostedError(500, {});
    expect(bare.code).toBe('service_busy');
    expect(bare.ref).toBe('http-500');
    expect(bare.message).toBe('Pulsar AI had a problem. Try again in a minute.');
  });

  it('keeps the allowance and sign-in codes', () => {
    expect(hostedError(401, {}).code).toBe('signin_required');
    expect(hostedError(429, { code: 'cost_cap', message: 'x' }).code).toBe('allowance_used');
    expect(hostedError(429, { code: 'burst_limit', message: 'x' }).code).toBe('rate_limited');
    expect(hostedError(503, { code: 'busy', message: 'x' }).code).toBe('busy');
    expect(hostedError(503, { code: 'unavailable', message: 'x' }).code).toBe('service_down');
  });

  it('ignores a ref that is not a string', () => {
    expect(hostedError(502, { code: 'upstream_down', ref: { evil: true } }).ref).toBe('upstream_down');
  });
});

describe('ownKeyError', () => {
  it('blames Pulsar, not the key, when the default model is gone', () => {
    const e = ownKeyError(404, { code: 'model_not_found' }, 'gpt-5-mini', false);
    expect(e.code).toBe('service_down');
    expect(e.message).toContain('Your key is fine');
    expect(e.ref).toBe('openai-404-model_not_found');
  });

  it('points to Settings when the person picked the model', () => {
    const e = ownKeyError(404, { code: 'model_not_found' }, 'gpt-x', true);
    expect(e.code).toBe('model');
    expect(e.message).toContain('Developer');
  });

  it('separates a bad key, no credit, rate limits and OpenAI outages', () => {
    expect(ownKeyError(401, {}, 'm', false).code).toBe('invalid_key');
    expect(ownKeyError(429, { code: 'insufficient_quota' }, 'm', false).code).toBe('quota');
    expect(ownKeyError(429, { code: 'rate_limit_exceeded' }, 'm', false).code).toBe('rate_limited');
    expect(ownKeyError(503, {}, 'm', false).code).toBe('service_busy');
    expect(ownKeyError(400, { message: 'Bad thing' }, 'm', false).message).toBe('OpenAI turned down the request (400): Bad thing');
  });
});

describe('describeAIError', () => {
  it('says not to retry what retrying will not fix, and where the fix is', () => {
    expect(describeAIError(new AIError('service_down', 'x', 'r'))).toEqual({ message: 'x', canRetry: false, openSettings: false, ref: 'r' });
    expect(describeAIError(new AIError('invalid_key', 'x'))).toMatchObject({ canRetry: false, openSettings: true });
    expect(describeAIError(new AIError('service_busy', 'x'))).toMatchObject({ canRetry: true, openSettings: false });
    expect(describeAIError(new AIError('network', 'x')).canRetry).toBe(true);
  });

  it('has a fallback for anything else', () => {
    expect(describeAIError(new Error('boom'))).toMatchObject({ canRetry: true, message: expect.stringContaining('Try again') });
  });
});
