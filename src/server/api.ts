import express, { NextFunction, Request, Response, Router } from 'express';
import { authenticate, HttpError } from './http';
import { energyRoutes } from './energy.routes';
import { householdRoutes } from './household.routes';
import { personalRoutes } from './personal.routes';
import { sharedRoutes } from './shared.routes';

export const api = Router();

api.use(authenticate);
api.use(express.json({ limit: '100kb' }));
api.use(personalRoutes);
api.use(sharedRoutes);
api.use(energyRoutes);
api.use(householdRoutes);
api.use(() => {
  throw new HttpError(404, 'Route inconnue');
});
api.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = error instanceof HttpError ? error.status : error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Erreur serveur' : error.message });
});
