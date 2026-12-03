import type { CorsOptions } from 'cors';
import type { RequestHandler } from 'express';
import { TOKEN_HEADER } from './auth';

/**
 * Cross-origin access is off by default (the bundled UI is same-origin).
 * Set CORS_ORIGINS="https://app.example.com,https://other.example.com" to allow specific origins.
 */
export function corsOptions(env: NodeJS.ProcessEnv = process.env): CorsOptions | undefined {
  const origins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) return undefined;
  if (origins.includes('*')) {
    throw new Error('CORS_ORIGINS must list explicit origins; "*" would let any site call this API');
  }
  return {
    origin: origins,
    methods: ['GET', 'POST'],
    allowedHeaders: ['content-type', TOKEN_HEADER],
    maxAge: 600,
  };
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
};
