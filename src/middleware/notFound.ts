import type { Request, Response } from 'express';

/** Unknown path -> 404. Mounted after all real routes. Auth runs before this. */
export function notFound(req: Request, res: Response): void {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
  });
}

/**
 * Known path + unsupported method -> 405 with an Allow header.
 * (Real routes are registered before these catch-alls, so they win first.)
 */
export function methodNotAllowed(allowed: readonly string[]) {
  return (req: Request, res: Response): void => {
    res.set('Allow', allowed.join(', '));
    res.status(405).json({
      error: {
        code: 'METHOD_NOT_ALLOWED',
        message: `Method ${req.method} is not allowed on ${req.path} (allowed: ${allowed.join(', ')})`,
      },
    });
  };
}
