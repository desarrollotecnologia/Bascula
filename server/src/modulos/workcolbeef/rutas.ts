import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { emitirSesion } from '../../auth/adaptadorLocal';
import { ipDe } from '../../auth';
import { config } from '../../config';
import { enTransaccion } from '../../db/pool';
import { HttpError, validar } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';
import { aprovisionamientoSchema, aprovisionar, canjearCodigo, firmaValida, resolverUsuario } from './servicio';

const limiteIngreso = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(ipDe(req) ?? ''),
  handler: (_req, res) => {
    res.status(429).json({ codigo: 'DEMASIADOS_INTENTOS', mensaje: 'Demasiados intentos fallidos. Espere 15 minutos antes de intentarlo de nuevo.' });
  },
});

/** Ingreso desde el portal: `/api/auth/sso/...`. */
export const rutasSso = Router();

rutasSso.get('/opciones', (_req, res) => {
  res.json({ workcolbeef: config.workcolbeef.sso.completo ? config.workcolbeef.sso.urlPortal : null });
});

rutasSso.post('/workcolbeef', limiteIngreso, async (req, res) => {
  const { code } = validar(z.object({ code: z.string().regex(/^[A-Za-z0-9]{32,200}$/, 'Código de ingreso inválido.') }), req.body);
  const identidad = await canjearCodigo(code);
  const fila = await resolverUsuario(identidad);
  await enTransaccion((conn) =>
    registrarAuditoria(
      {
        entidad: 'sesion',
        entidadId: fila?.id ?? null,
        accion: fila ? 'LOGIN_WORKCOLBEEF' : 'LOGIN_WORKCOLBEEF_FALLIDO',
        actor: { id: fila?.id ?? null, ip: ipDe(req) },
        detalle: { usuario: identidad.usuario, workcolbeefUserId: identidad.sub },
      },
      conn,
    ),
  );
  if (!fila) {
    throw new HttpError(403, 'SIN_PERMISO', 'Su usuario de WorkColbeef no tiene acceso activo a Báscula. Solicítelo al administrador del portal.');
  }
  res.json(await emitirSesion(fila));
});

/**
 * Aprovisionamiento firmado por WorkColbeef: `/api/internal/workcolbeef/...`. No usa sesión: la autenticación es
 * la firma HMAC. Responde `{ error }` porque así lo interpreta el portal.
 */
export const rutasAprovisionamiento = Router();

rutasAprovisionamiento.post('/users/sync', async (req, res) => {
  if (!firmaValida(req.cuerpoCrudo ?? '', String(req.header('X-WorkColbeef-Timestamp') ?? ''), String(req.header('X-WorkColbeef-Signature') ?? ''))) {
    res.status(401).json({ error: 'Firma de aprovisionamiento no válida.' });
    return;
  }
  const datos = aprovisionamientoSchema.safeParse(req.body);
  if (!datos.success) {
    res.status(422).json({ error: 'Datos de usuario o rol no válidos.' });
    return;
  }
  try {
    res.json(await aprovisionar(datos.data, ipDe(req)));
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.estado).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'No fue posible aprovisionar el usuario en Báscula.' });
  }
});
