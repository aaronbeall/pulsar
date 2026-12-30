import { describe, expect, it } from 'vitest';
import { classifyUpstreamError, openAIErrorCode } from './upstream';

const body = (code: string, type = 'invalid_request_error') => JSON.stringify({ error: { message: 'x', type, code } });

describe('classifyUpstreamError', () => {
  it('treats a retired model as broken on our side, with a ref for the logs', () => {
    expect(classifyUpstreamError(404, body('model_not_found'))).toMatchObject({ code: 'upstream_down', ref: 'openai-404-model_not_found' });
  });

  it('treats a bad key or an empty balance as broken on our side', () => {
    expect(classifyUpstreamError(401, body('invalid_api_key')).code).toBe('upstream_down');
    expect(classifyUpstreamError(429, body('insufficient_quota', 'insufficient_quota')).code).toBe('upstream_down');
    expect(classifyUpstreamError(400, body('unsupported_parameter')).code).toBe('upstream_down');
  });

  it('treats rate limits, timeouts and server errors as passing', () => {
    expect(classifyUpstreamError(429, body('rate_limit_exceeded', 'requests')).code).toBe('upstream_busy');
    expect(classifyUpstreamError(500).code).toBe('upstream_busy');
    expect(classifyUpstreamError(503, '<html>').code).toBe('upstream_busy');
    expect(classifyUpstreamError(408).code).toBe('upstream_busy');
  });

  it('names an unreachable OpenAI', () => {
    expect(classifyUpstreamError(0)).toMatchObject({ code: 'upstream_busy', ref: 'openai-unreachable' });
  });

  it('leaves OpenAI codes out of the ref when the body has none or an odd one', () => {
    expect(classifyUpstreamError(502, 'Bad gateway').ref).toBe('openai-502');
    expect(openAIErrorCode(JSON.stringify({ error: { code: 'has spaces <b>' } }))).toBeUndefined();
    expect(openAIErrorCode(JSON.stringify({ error: { code: null, type: 'server_error' } }))).toBe('server_error');
  });
});
