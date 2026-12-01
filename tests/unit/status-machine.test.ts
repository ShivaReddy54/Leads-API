import { describe, expect, it } from 'vitest';
import { assertTransition, allowedTransitions } from '../../src/domain/status-machine.js';
import type { LeadStatus } from '../../src/domain/lead.js';

const ALL: LeadStatus[] = ['new', 'contacted', 'qualified', 'closed_won', 'closed_lost'];

const LEGAL: Array<[LeadStatus, LeadStatus]> = [
  ['new', 'contacted'],
  ['new', 'qualified'],
  ['new', 'closed_won'],
  ['new', 'closed_lost'],
  ['contacted', 'qualified'],
  ['contacted', 'closed_won'],
  ['contacted', 'closed_lost'],
  ['qualified', 'closed_won'],
  ['qualified', 'closed_lost'],
  ['closed_lost', 'contacted'], // the only reopen — requires a note
];

describe('status machine', () => {
  it.each(LEGAL)('%s -> %s is allowed when a note is present', (from, to) => {
    expect(() => assertTransition(from, to, true)).not.toThrow();
  });

  it('reopening closed_lost without a note throws', () => {
    expect(() => assertTransition('closed_lost', 'contacted', false)).toThrowError(
      /requires a note/i
    );
  });

  it('same-status transitions always throw', () => {
    for (const status of ALL) {
      expect(() => assertTransition(status, status, true)).toThrowError(/already in status/);
    }
  });

  it('every other pair throws InvalidTransitionError with the allowed list', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        const sameStatus = from === to;
        const legal = LEGAL.some(([f, t]) => f === from && t === to);
        if (sameStatus || legal) continue;

        expect(() => assertTransition(from, to, true)).toThrowError(
          expect.objectContaining({ code: 'INVALID_TRANSITION' })
        );
      }
    }
  });

  it('closed_won has no allowed transitions (terminal)', () => {
    expect(allowedTransitions('closed_won')).toEqual([]);
  });

  it('new is never an allowed destination', () => {
    for (const from of ALL) {
      if (from === 'new') continue;
      expect(allowedTransitions(from)).not.toContain('new');
    }
  });
});
