import cors from 'cors';
import express, { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import { config } from './config';
import { pool } from './db/pool';
import { autenticar, rutasAuth } from './auth';
import { manejadorErrores, noEncontrado } from './http/errores';
import { rutasAuditoria } from './modulos/auditoria/rutas';
import { obtenerCatalogos } from './modulos/catalogos/repositorio';
import { rutasConfiguracion } from './modulos/configuracion/rutas';
import { rutasImportacion } from './modulos/importacion/rutas';
import { rutasIndicadores, rutasNovedades } from './modulos/indicadores/rutas';
import { rutasJornadas } from './modulos/jornadas/rutas';
import { rutasReportes } from './modulos/reportes/rutas';
import { rutasSirt } from './modulos/sirt/rutas';
import { rutasUsuarios } from './modulos/usuarios/rutas';
import { rutasAprovisionamiento, rutasSso } from './modulos/workcolbeef/rutas';

z.config(z.locales.es());

export function crearApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigen.split(',').map((o) => o.trim()), exposedHeaders: ['Content-Disposition'] }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ codigo: 'DEMASIADOS_INTENTOS', mensaje: 'Demasiadas solicitudes. Espere un momento e intente de nuevo.' });
      },
    }),
  );
  app.use(
    express.json({
      limit: '200kb',
      verify: (req, _res, cuerpo) => {
        (req as Request).cuerpoCrudo = cuerpo.toString('utf8');
      },
    }),
  );

  const api = Router();
  api.get('/salud', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ estado: 'ok' });
  });
  api.use('/auth/sso', rutasSso);
  api.use('/auth', rutasAuth);
  api.use('/internal/workcolbeef', rutasAprovisionamiento);
  api.use(autenticar);
  api.get('/catalogos', async (_req, res) => {
    res.json(await obtenerCatalogos());
  });
  api.use('/jornadas', rutasJornadas);
  api.use('/sirt', rutasSirt);
  api.use('/indicadores', rutasIndicadores);
  api.use('/novedades', rutasNovedades);
  api.use('/reportes', rutasReportes);
  api.use('/configuracion', rutasConfiguracion);
  api.use('/administracion', rutasUsuarios);
  api.use('/auditoria', rutasAuditoria);
  api.use('/importacion', rutasImportacion);

  app.use('/api', api);
  app.use(noEncontrado);
  app.use(manejadorErrores);
  return app;
}
