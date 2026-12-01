// Typed application errors. Every error the API returns goes through one of
// these classes, so the error envelope stays consistent everywhere.
export interface FieldIssue {
  field: string;
  issue: string;
  allowed?: string[];
}

export abstract class AppError extends Error {
  abstract readonly code: string;
  abstract readonly httpStatus: number;
  readonly details?: FieldIssue[];

  constructor(message: string, details?: FieldIssue[]) {
    super(message);
    this.name = new.target.name;
    this.details = details;
  }
}

/** 400 — syntactically broken input (malformed JSON, bad UUID, bad cursor). */
export class ValidationError extends AppError {
  readonly code = 'VALIDATION_ERROR';
  readonly httpStatus = 400;
}

/** 401 — missing or invalid API key. */
export class UnauthorizedError extends AppError {
  readonly code = 'UNAUTHORIZED';
  readonly httpStatus = 401;
}

/** 404 — unknown route or unknown lead. */
export class NotFoundError extends AppError {
  readonly code = 'NOT_FOUND';
  readonly httpStatus = 404;
}

/** 405 — known path, unsupported method. */
export class MethodNotAllowedError extends AppError {
  readonly code = 'METHOD_NOT_ALLOWED';
  readonly httpStatus = 405;
}

/** 409 — the lead changed between read and write (optimistic lock). */
export class ConflictError extends AppError {
  readonly code = 'CONFLICT';
  readonly httpStatus = 409;
}

/** 422 — well-formed request, invalid values. */
export class InvalidInputError extends AppError {
  readonly code = 'INVALID_INPUT';
  readonly httpStatus = 422;
}

/** 422 — illegal status transition. */
export class InvalidTransitionError extends AppError {
  readonly code = 'INVALID_TRANSITION';
  readonly httpStatus = 422;
}
