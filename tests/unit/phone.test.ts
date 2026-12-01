import { describe, expect, it } from 'vitest';
import { normalizePhone } from '../../src/validation/phone.js';
import { InvalidInputError } from '../../src/domain/errors.js';

const ACCEPTED: Array<[string, string]> = [
  ['(416) 555-0182', '+14165550182'],
  ['416.555.0182', '+14165550182'],
  ['416-555-0182', '+14165550182'],
  ['+1 416 555 0182', '+14165550182'],
  ['1-416-555-0182', '+14165550182'],
  ['4165550182', '+14165550182'],
  ['  (905) 555-9876  ', '+19055559876'], // whitespace is trimmed
];

const REJECTED = [
  '555-0182',          // no area code
  '416-555-018',       // too short
  '416-555-01829',     // too long
  'abc',               // not a number at all
  '+1 116 555 0182',   // invalid NANP area code (cannot start with 1)
  '',                  // empty
];

describe('normalizePhone', () => {
  it.each(ACCEPTED)('normalizes %s to %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(REJECTED)('rejects %s with a 422 InvalidInputError', (input) => {
    expect(() => normalizePhone(input)).toThrow(InvalidInputError);
    try {
      normalizePhone(input);
    } catch (err) {
      expect((err as InvalidInputError).details?.[0]?.field).toBe('phone');
    }
  });

  it('rejects non-North-American numbers with a clear message', () => {
    expect(() => normalizePhone('+44 20 7946 0958')).toThrowError(/North American/);
  });
});
