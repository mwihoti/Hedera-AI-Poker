import type { Request, RequestHandler } from 'express';
import { HttpError } from './errors';

export interface RateLimitOptions {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Maximum requests per key per window. */
  max: number;
  /** Which client a request counts against. Defaults to the client IP. */
  key?: (req: Request) => string;
  /** Injectable clock for tests. */
  now?: () => number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-memory fixed-window limiter. It is per process, which is fine for a
 * single instance; run a shared limiter (e.g. Redis) if you scale horizontally.
 */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  const { windowMs, max } = options;
  const now = options.now ?? Date.now;
  const keyOf = options.key ?? ((req: Request) => req.ip ?? 'unknown');
  const buckets = new Map<string, Bucket>();

  // Drop expired buckets so the map cannot grow without bound.
  const sweeper = setInterval(() => {
    const current = now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }
  }, Math.max(windowMs, 1000));
  sweeper.unref();

  return (req, res, next) => {
    const current = now();
    const key = keyOf(req);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - current) / 1000))));
      next(new HttpError(429, 'Too many requests, slow down and retry shortly'));
      return;
    }
    next();
  };
}
