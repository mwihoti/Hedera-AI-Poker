import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from './errors';

interface StatusError extends Error {
  status?: number;
  statusCode?: number;
}

/** Status carried by body-parser / http-errors style errors (e.g. 413, malformed JSON 400). */
function clientErrorStatus(error: unknown): number | undefined {
  const candidate = error as StatusError;
  const status = candidate?.status ?? candidate?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export function createErrorHandler(options: { production?: boolean; log?: (...args: unknown[]) => void } = {}): ErrorRequestHandler {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const log = options.log ?? console.error;

  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof ZodError) {
      const detail = error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; ');
      res.status(400).json({ error: `Invalid request: ${detail}` });
      return;
    }
    const clientStatus = clientErrorStatus(error);
    if (clientStatus) {
      res.status(clientStatus).json({ error: clientStatus === 413 ? 'Request body too large' : 'Bad request' });
      return;
    }
    log('Unhandled error:', error);
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    res.status(500).json({ error: production ? 'Internal server error' : message });
  };
}
