// Pure status state machine — no I/O, exhaustively unit-testable.
//
// Rules and why:
//  * No backwards slide (qualified -> contacted would destroy information).
//  * closed_won is terminal — a won deal never silently reopens.
//  * closed_lost -> contacted is the only reopen path, and it REQUIRES a note
//    explaining why the lead is worth re-engaging.
import { InvalidInputError, InvalidTransitionError } from './errors.js';
import type { LeadStatus } from './lead.js';

const TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ['contacted', 'qualified', 'closed_won', 'closed_lost'],
  contacted: ['qualified', 'closed_won', 'closed_lost'],
  qualified: ['closed_won', 'closed_lost'],
  closed_won: [],
  closed_lost: ['contacted'],
};

export function allowedTransitions(from: LeadStatus): LeadStatus[] {
  return [...TRANSITIONS[from]];
}

/**
 * @param hasNote whether the current PATCH request includes a note
 * @throws InvalidInputError when the status doesn't change or a reopen lacks a note
 * @throws InvalidTransitionError when the move is illegal
 */
export function assertTransition(from: LeadStatus, to: LeadStatus, hasNote: boolean): void {
  if (from === to) {
    throw new InvalidInputError(`Lead is already in status '${from}'`, [
      { field: 'status', issue: `lead is already in status '${from}'` },
    ]);
  }

  if (!TRANSITIONS[from].includes(to)) {
    throw new InvalidTransitionError(`Cannot move a lead from '${from}' to '${to}'`, [
      {
        field: 'status',
        issue: `transition '${from}' -> '${to}' is not allowed`,
        allowed: allowedTransitions(from),
      },
    ]);
  }

  if (from === 'closed_lost' && to === 'contacted' && !hasNote) {
    throw new InvalidInputError('Reopening a closed-lost lead requires a note explaining why', [
      { field: 'note', issue: 'a note is required when reopening a closed_lost lead' },
    ]);
  }
}
