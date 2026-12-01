import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { AppError } from '../domain/errors.js';

interface BodyParserError {
  type?: string;
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  // Response already started — let Express tear down the connection.
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.httpStatus).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  // express.json() rejects malformed JSON with err.type === 'entity.parse.failed'.
  const maybeParseError = err as BodyParserError;
  if (typeof err === 'object' && err !== null && maybeParseError.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON' },
    });
    return;
  }

  // Anything else is a bug: log it server-side with a request id, return nothing sensitive.
  const requestId = randomUUID();
  console.error(`[${requestId}] Unhandled error:`, err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side',
      request_id: requestId,
    },
  });
}
