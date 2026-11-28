import { describe, it, expect } from 'vitest';
import { normalizeNumber, maskNumber } from '../src/phone.js';

describe('normalizeNumber', () => {
  it.each([
    ['(555) 123-4567', '+15551234567'],
    ['555.123.4567', '+15551234567'],
    ['1 555 123 4567', '+15551234567'],
    ['+44 20 7946 0958', '+442079460958'],
  ])('%s -> %s', (input, out) => expect(normalizeNumber(input)).toBe(out));
  it.each(['', 'anonymous', '12345', 'abc', '+1555111222', '+155511122233'])('rejects %s', (input) => expect(normalizeNumber(input)).toBeNull());
  it('masks numbers for logs', () => expect(maskNumber('+15551234567')).toBe('…4567'));
});
