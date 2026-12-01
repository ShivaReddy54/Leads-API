import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../domain/errors.js';

// SHA-256 digests are a fixed 32 bytes, so timingSafeEqual never throws on a
// length mismatch and the comparison leaks nothing about the key's length.
const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

const validKeyDigests: readonly Buffer[] = env.apiKeys.map(sha256);

export function apiKeyAuth(req: Request, _res: Response, next: NextFunction): void {
  const presented = req.header('x-api-key');

  if (presented === undefined) {
    return next(new UnauthorizedError('Missing x-api-key header'));
  }

  const presentedDigest = sha256(presented);
  const matches = validKeyDigests.some(
    (digest) => digest.length === presentedDigest.length && timingSafeEqual(digest, presentedDigest)
  );

  if (!matches) {
    return next(new UnauthorizedError('Invalid API key'));
  }

  next();
}
