import { describe, expect, it } from 'vitest';
import { isComped } from './usage';

describe('isComped', () => {
  it('matches listed emails, ignoring case and spaces', () => {
    const list = ' owner@example.com, Tester@Example.com ';
    expect(isComped(list, 'owner@example.com')).toBe(true);
    expect(isComped(list, 'tester@example.com')).toBe(true);
    expect(isComped(list, 'OWNER@example.com')).toBe(true);
  });

  it('matches nothing else', () => {
    expect(isComped('owner@example.com', 'other@example.com')).toBe(false);
    expect(isComped('owner@example.com', 'owner@example.com.evil')).toBe(false);
    expect(isComped(undefined, 'owner@example.com')).toBe(false);
    expect(isComped('', '')).toBe(false);
    expect(isComped('a@b.c,,', '')).toBe(false);
  });
});
