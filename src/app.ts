import path from 'path';
import express, { type ErrorRequestHandler, type Express } from 'express';
import cors from 'cors';
import { corsOptions, securityHeaders } from './security';
import { HttpError } from './errors';
import { rateLimit } from './rateLimit';
import { gameRouter } from './routes/game';
import { paidAgentRouter } from './routes/paidAgent';
import { tableRouter } from './routes/table';
import { txRouter } from './routes/tx';

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : 'Unexpected server error';
  res.status(400).json({ error: message });
};

export interface RateLimits {
  /** Every API request, per client IP. */
  global: { windowMs: number; max: number };
  /** POST /game/new mints an HTS token, which costs the operator account HBAR. */
  newGame: { windowMs: number; max: number };
  /** Endpoints that spend LLM credits or move HBAR. */
  costly: { windowMs: number; max: number };
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  global: { windowMs: 60_000, max: 300 },
  newGame: { windowMs: 10 * 60_000, max: 5 },
  costly: { windowMs: 60_000, max: 20 },
};

/** Build the Express app. Kept separate from server.ts so tests can mount it on any port. */
export function createApp(options: { rateLimits?: RateLimits } = {}): Express {
  const limits = options.rateLimits ?? DEFAULT_RATE_LIMITS;
  const app = express();
  // Behind a reverse proxy, set TRUST_PROXY to the number of proxy hops so req.ip is the real client.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  app.disable('x-powered-by');
  app.use(securityHeaders);
  // Same-origin only unless CORS_ORIGINS lists extra browser origins.
  const corsConfig = corsOptions();
  if (corsConfig) app.use(cors(corsConfig));
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  app.get('/api', (_req, res) => {
    res.json({
      name: 'Hedera AI Poker',
      status: 'ok',
      routes: [
        'GET /health',
        'POST /game/new',
        'GET /table/:id',
        'GET /table/:id/price',
        'GET /table/:id/advice',
        'GET /table/:id/explain',
        'GET /agent/paid-report/:id',
        'POST /agent/paid-report/:id/pay',
        'GET /agent/executions/:txId',
        'POST /game/:id/join',
        'POST /tx/confirm',
        'POST /game/:id/action',
      ],
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use(rateLimit(limits.global));
  app.post('/game/new', rateLimit(limits.newGame));
  app.use(['/table/:id/advice', '/table/:id/explain', '/tx/confirm', '/agent/paid-report/:id/pay'], rateLimit(limits.costly));

  app.use(gameRouter);
  app.use(tableRouter);
  app.use(paidAgentRouter);
  app.use(txRouter);
  app.use(errorHandler);

  return app;
}
