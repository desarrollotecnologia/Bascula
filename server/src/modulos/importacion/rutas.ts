import express, { Router } from 'express';
import { z } from 'zod';
import { PERMISOS } from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { HttpError, validar } from '../../http/errores';
import { analizar, confirmar, historialImportaciones } from './servicio';

export const rutasImportacion = Router();
rutasImportacion.use(requierePermiso(PERMISOS.CONFIGURACION_ADMIN));

const FIRMA_ZIP = [0x50, 0x4b, 0x03, 0x04];

rutasImportacion.get('/', async (_req, res) => {
  res.json(await historialImportaciones());
});

rutasImportacion.post('/analizar', express.raw({ type: () => true, limit: '30mb' }), async (req, res) => {
  const contenido = req.body as Buffer;
  if (!Buffer.isBuffer(contenido) || contenido.length === 0) throw new HttpError(400, 'ARCHIVO_INVALIDO', 'No se recibió ningún archivo.');
  if (!FIRMA_ZIP.every((b, i) => contenido[i] === b)) {
    throw new HttpError(400, 'ARCHIVO_INVALIDO', 'El archivo debe ser un libro de Excel en formato .xlsx.');
  }
  let archivo = 'archivo.xlsx';
  try {
    archivo = decodeURIComponent(String(req.headers['x-nombre-archivo'] ?? archivo)).replace(/[\\/]/g, '_').slice(0, 255);
  } catch {
    /* nombre ilegible: se usa el genérico */
  }
  let opcionesCrudas: unknown = {};
  try {
    opcionesCrudas = req.query.opciones ? JSON.parse(String(req.query.opciones)) : {};
  } catch {
    throw new HttpError(400, 'VALIDACION', 'Opciones de análisis inválidas.');
  }
  const opciones = validar(
    z.object({
      excluidas: z.array(z.string().max(100)).max(200).default([]),
      elecciones: z.record(z.string().max(250), z.string().max(100)).default({}),
    }),
    opcionesCrudas,
  );
  res.json(await analizar(contenido, archivo, opciones, req.usuario!));
});

rutasImportacion.post('/confirmar', async (req, res) => {
  const { token } = validar(z.object({ token: z.uuid() }), req.body);
  res.json(await confirmar(token, req.usuario!));
});
