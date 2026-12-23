import bcrypt from 'bcryptjs';
import { Router, type Request, type RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { RowDataPacket } from 'mysql2/promise';
import { cambiarPasswordSchema, loginSchema, type Permiso } from '@corrales/shared';
import { config } from '../config';
import { consultar, ejecutar, enTransaccion } from '../db/pool';
import { HttpError, validar } from '../http/errores';
import { registrarAuditoria } from '../modulos/auditoria/repositorio';
import { adaptadorLocal } from './adaptadorLocal';
import { adaptadorWorkColbeef } from './adaptadorWorkColbeef';
import type { AdaptadorAuth, UsuarioPeticion } from './tipos';

export const adaptadorAuth: AdaptadorAuth = config.auth.modo === 'workcolbeef' ? adaptadorWorkColbeef : adaptadorLocal;

export const ipDe = (req: Request) => req.ip ?? req.socket.remoteAddress ?? null;

/** Rutas permitidas mientras el usuario tiene pendiente cambiar una contraseña asignada por el administrador. */
const RUTAS_CAMBIO_PENDIENTE = new Set(['/auth/me', '/auth/password']);

export const autenticar: RequestHandler = async (req, _res, next) => {
  const cabecera = req.headers.authorization ?? '';
  const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : null;
  const usuario = token ? await adaptadorAuth.autenticar(token) : null;
  if (!usuario) throw new HttpError(401, 'NO_AUTENTICADO', 'Su sesión expiró. Inicie sesión nuevamente.');
  if (usuario.debeCambiarPassword && !RUTAS_CAMBIO_PENDIENTE.has(req.originalUrl.replace(/^\/api/, '').split('?')[0]!)) {
    throw new HttpError(403, 'CAMBIO_PASSWORD', 'Debe cambiar su contraseña antes de continuar.');
  }
  req.usuario = { ...usuario, ip: ipDe(req) };
  next();
};

const tieneAlguno = (usuario: UsuarioPeticion | undefined, permisos: Permiso[]) => !!usuario && permisos.some((p) => usuario.permisos.includes(p));

export const requierePermiso =
  (...permisos: Permiso[]): RequestHandler =>
  (req, _res, next) => {
    if (!tieneAlguno(req.usuario, permisos)) {
      throw new HttpError(403, 'SIN_PERMISO', 'No tiene permiso para realizar esta acción.');
    }
    next();
  };

export function exigirPermiso(usuario: UsuarioPeticion, permiso: Permiso, mensaje: string) {
  if (!usuario.permisos.includes(permiso)) throw new HttpError(403, 'SIN_PERMISO', mensaje);
}

const limiteLogin = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(ipDe(req) ?? '')}|${String(req.body?.usuario ?? '').trim().toLowerCase()}`,
  handler: (_req, res) => {
    res.status(429).json({
      codigo: 'DEMASIADOS_INTENTOS',
      mensaje: 'Demasiados intentos fallidos. Espere 15 minutos antes de intentarlo de nuevo.',
    });
  },
});

export const rutasAuth = Router();

rutasAuth.post('/login', limiteLogin, async (req, res) => {
  if (!adaptadorAuth.login) {
    throw new HttpError(404, 'NO_ENCONTRADO', 'El inicio de sesión lo gestiona WorkColbeef.');
  }
  const { usuario, password } = validar(loginSchema, req.body);
  const sesion = await adaptadorAuth.login(usuario, password);
  await enTransaccion((conn) =>
    registrarAuditoria(
      {
        entidad: 'sesion',
        entidadId: sesion?.usuario.id ?? null,
        accion: sesion ? 'LOGIN' : 'LOGIN_FALLIDO',
        actor: { id: sesion?.usuario.id ?? null, ip: ipDe(req) },
        detalle: { usuario: usuario.toLowerCase() },
      },
      conn,
    ),
  );
  if (!sesion) throw new HttpError(401, 'NO_AUTENTICADO', 'Usuario o contraseña incorrectos.');
  res.json(sesion);
});

rutasAuth.get('/me', autenticar, (req, res) => {
  const { ip: _ip, ...usuario } = req.usuario!;
  res.json({ usuario, modo: adaptadorAuth.nombre });
});

/** Cambio de la propia contraseña. Invalida las demás sesiones y entrega un token nuevo. */
rutasAuth.post('/password', autenticar, async (req, res) => {
  if (!adaptadorAuth.login) throw new HttpError(404, 'NO_ENCONTRADO', 'La contraseña la gestiona WorkColbeef.');
  const { actual, nueva } = validar(cambiarPasswordSchema, req.body);
  const yo = req.usuario!;
  const [fila] = await consultar<RowDataPacket & { password_hash: string | null }>('SELECT password_hash FROM usuarios WHERE id = ?', [yo.id]);
  if (!fila?.password_hash || !(await bcrypt.compare(actual, fila.password_hash))) {
    throw new HttpError(400, 'VALIDACION', 'La contraseña actual no es correcta.', [{ campo: 'actual', mensaje: 'La contraseña actual no es correcta.' }]);
  }
  await enTransaccion(async (conn) => {
    await ejecutar(
      'UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 0, token_version = token_version + 1 WHERE id = ?',
      [await bcrypt.hash(nueva, 10), yo.id],
      conn,
    );
    await registrarAuditoria({ entidad: 'usuario', entidadId: yo.id, accion: 'CAMBIAR_PASSWORD', actor: yo }, conn);
  });
  const sesion = await adaptadorAuth.login(yo.usuario, nueva);
  res.json(sesion);
});
