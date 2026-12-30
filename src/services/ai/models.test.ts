import { describe, expect, it } from 'vitest';
import { isReasoningModel } from './models';

describe('isReasoningModel', () => {
  it('covers gpt-5 and later, and the o-series', () => {
    for (const m of ['gpt-5', 'gpt-5.4-mini', 'gpt-6-luna', 'gpt-6.1-terra', 'gpt-10', 'o3', 'o4-mini']) expect(isReasoningModel(m)).toBe(true);
  });
  it('leaves older models alone', () => {
    for (const m of ['gpt-4o-mini', 'gpt-4.1', 'gpt-3.5-turbo']) expect(isReasoningModel(m)).toBe(false);
  });
});
