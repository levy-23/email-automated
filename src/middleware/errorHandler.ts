import type { Request, Response, NextFunction } from 'express';
import { createChildLogger } from '../lib/logger.js';

const log = createChildLogger('errorHandler');

export function notFoundHandler(req: Request, res: Response, _next: NextFunction): void {
  res.status(404).json({
    error: 'Not found',
    requestId: (req as unknown as { id?: string }).id,
  });
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (req as unknown as { id?: string }).id;

  // Body-parser / malformed JSON
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON', requestId });
    return;
  }

  // Zod validation errors
  if (err != null && typeof err === 'object' && 'issues' in err) {
    res.status(400).json({
      error: 'Validation failed',
      issues: (err as { issues: unknown }).issues,
      requestId,
    });
    return;
  }

  // Prisma known request errors
  if (err != null && typeof err === 'object' && 'code' in err) {
    const prismaErr = err as { code: string; message: string };
    if (prismaErr.code === 'P2002') {
      res.status(409).json({ error: 'Resource already exists', requestId });
      return;
    }
    if (prismaErr.code === 'P2025') {
      res.status(404).json({ error: 'Resource not found', requestId });
      return;
    }
  }

  // Generic error
  const message = err instanceof Error ? err.message : 'Internal server error';
  log.error({ err, requestId }, 'Unhandled error');

  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : message,
    ...(process.env.NODE_ENV !== 'production' && err instanceof Error && { stack: err.stack }),
    requestId,
  });
}
