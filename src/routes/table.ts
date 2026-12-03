import { Router } from 'express';
import { getHbarUsdPrice } from '../agent';
import { requireGameAccess } from '../auth';
import { explainTable, getPlayerAdvice } from '../agentPlayers';
import { BUY_IN_HBAR, publicTable, redactedGame, requireGame } from '../gameState';

export const tableRouter = Router();

gameTableRoutes();

function gameTableRoutes(): void {
  tableRouter.get('/table/:id', requireGameAccess(), (req, res, next) => {
    try {
      res.json(publicTable(requireGame(req.params.id)));
    } catch (error) {
      next(error);
    }
  });

  tableRouter.get('/table/:id/price', async (req, res, next) => {
    try {
      requireGame(req.params.id);
      const price = await getHbarUsdPrice();
      res.json({
        hbarUsd: price.hbarUsd,
        buyInHbar: BUY_IN_HBAR,
        buyInUsd: Number((price.hbarUsd * BUY_IN_HBAR).toFixed(2)),
        display: `Buy in: ${BUY_IN_HBAR} HBAR ≈ $${(price.hbarUsd * BUY_IN_HBAR).toFixed(2)}`,
        raw: price.raw,
      });
    } catch (error) {
      next(error);
    }
  });

  tableRouter.get('/table/:id/advice', requireGameAccess(), async (req, res, next) => {
    try {
      const game = requireGame(req.params.id);
      const advice = await getPlayerAdvice(redactedGame(game));
      res.json(advice);
    } catch (error) {
      next(error);
    }
  });

  tableRouter.get('/table/:id/explain', requireGameAccess(), async (req, res, next) => {
    try {
      const game = requireGame(req.params.id);
      const explanation = await explainTable(redactedGame(game));
      res.json(explanation);
    } catch (error) {
      next(error);
    }
  });
}
