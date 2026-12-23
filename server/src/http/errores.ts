import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';

export type CodigoError =
  | 'VALIDACION'
  | 'NO_AUTENTICADO'
  | 'SIN_PERMISO'
  | 'NO_ENCONTRADO'
  | 'DUPLICADO'
  | 'CONFLICTO'
  | 'JORNADA_CERRADA'
  | 'CIERRE_INCOMPLETO'
  | 'JUSTIFICACION_REQUERIDA'
  | 'CAMBIO_PASSWORD'
  | 'DEMASIADOS_INTENTOS'
  | 'ARCHIVO_INVALIDO'
  | 'SERVICIO_NO_DISPONIBLE'
  | 'ERROR_INTERNO';

export class HttpError extends Error {
  constructor(
    public readonly estado: number,
    public readonly codigo: CodigoError,
    mensaje: string,
    public readonly detalles?: unknown,
  ) {
    super(mensaje);
  }
}

export function validar<T>(esquema: ZodType<T>, datos: unknown): T {
  const r = esquema.safeParse(datos);
  if (!r.success) throw r.error;
  return r.data;
}

export const noEncontrado: RequestHandler = (_req, res) => {
  res.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado.' });
};

export const manejadorErrores: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      codigo: 'VALIDACION',
      mensaje: 'Hay datos inválidos. Revise los campos marcados.',
      detalles: err.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.estado).json({ codigo: err.codigo, mensaje: err.message, detalles: err.detalles });
    return;
  }
  const tipo = (err as { type?: string }).type;
  if (tipo === 'entity.too.large') {
    res.status(413).json({ codigo: 'VALIDACION', mensaje: 'La información enviada supera el tamaño permitido.' });
    return;
  }
  if (tipo === 'entity.parse.failed') {
    res.status(400).json({ codigo: 'VALIDACION', mensaje: 'La información enviada no tiene un formato válido.' });
    return;
  }
  const codigoMysql = (err as { code?: string }).code;
  if (codigoMysql === 'ER_DUP_ENTRY') {
    res.status(409).json({ codigo: 'DUPLICADO', mensaje: 'El registro ya existe.' });
    return;
  }
  if (codigoMysql === 'ECONNREFUSED' || codigoMysql === 'ER_ACCESS_DENIED_ERROR') {
    console.error(err);
    res.status(503).json({ codigo: 'ERROR_INTERNO', mensaje: 'No hay conexión con la base de datos.' });
    return;
  }
  console.error(err);
  res.status(500).json({ codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado. Intente de nuevo.' });
};
