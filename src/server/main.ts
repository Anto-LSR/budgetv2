// Serveur de l'API, indépendant d'Angular : le front est servi en statique par nginx.
import 'dotenv/config';
import express from 'express';
import { api } from './api';
import { startScheduler } from './scheduler';

// Les rappels répétés et les heures calmes suivent l'heure française.
process.env['TZ'] ||= 'Europe/Paris';

const app = express();
app.disable('x-powered-by');
app.use('/api', api);

const port = Number(process.env['PORT'] || 4000);
// Écoute en local seulement (HOST pour changer) : en production, nginx fait le reverse proxy.
const host = process.env['HOST'] || '127.0.0.1';

app.listen(port, host, (error?: Error) => {
  if (error) throw error;
  console.log(`API sur http://${host}:${port}`);
  startScheduler();
});
