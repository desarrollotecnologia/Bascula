import { Router } from 'express';
import { z } from 'zod';
import {
  CLAVES_PARAMETRO,
  ESQUEMAS_PARAMETRO,
  fechaSchema,
  parametroEntradaSchema,
  PERMISOS,
  type EstadoConfiguracion,
} from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { enTransaccion } from '../../db/pool';
import { HttpError, validar } from '../../http/errores';
import { hoyBogota } from '../indicadores/servicio';
import { registrarAuditoria } from '../auditoria/repositorio';
import * as repo from './repositorio';

export const rutasConfiguracion = Router();

const claveSchema = z.enum(CLAVES_PARAMETRO, { error: 'Parámetro desconocido.' });
const admin = requierePermiso(PERMISOS.CONFIGURACION_ADMIN);

rutasConfiguracion.get('/', admin, async (req, res) => {
  const fecha = req.query.fecha ? validar(fechaSchema, req.query.fecha) : hoyBogota();
  const estado: EstadoConfiguracion = { fecha, vigente: await repo.configuracionVigente(fecha), historial: await repo.historial() };
  res.json(estado);
});

rutasConfiguracion.put('/:clave', admin, async (req, res) => {
  const clave = validar(claveSchema, req.params.clave);
  const { valor, vigenteDesde } = validar(parametroEntradaSchema, req.body);
  const valido = validar(ESQUEMAS_PARAMETRO[clave], valor ?? null);
  await enTransaccion(async (conn) => {
    const anterior = (await repo.configuracionVigente(vigenteDesde, conn))[clave];
    await repo.guardarParametro(clave, valido, vigenteDesde, req.usuario!.id, conn);
    await registrarAuditoria(
      {
        entidad: 'configuracion',
        entidadId: null,
        accion: 'ACTUALIZAR',
        actor: req.usuario!,
        antes: { [clave]: anterior },
        despues: { [clave]: valido },
        detalle: { vigenteDesde },
      },
      conn,
    );
  });
  res.json({ clave, valor: valido, vigenteDesde });
});

rutasConfiguracion.delete('/:clave/:vigenteDesde', admin, async (req, res) => {
  const clave = validar(claveSchema, req.params.clave);
  const vigenteDesde = validar(fechaSchema, req.params.vigenteDesde);
  await enTransaccion(async (conn) => {
    const anterior = (await repo.configuracionVigente(vigenteDesde, conn))[clave];
    if (!(await repo.eliminarParametro(clave, vigenteDesde, conn))) throw new HttpError(404, 'NO_ENCONTRADO', 'La vigencia no existe.');
    const nuevo = (await repo.configuracionVigente(vigenteDesde, conn))[clave];
    await registrarAuditoria(
      {
        entidad: 'configuracion',
        entidadId: null,
        accion: 'ELIMINAR',
        actor: req.usuario!,
        antes: { [clave]: anterior },
        despues: { [clave]: nuevo },
        detalle: { vigenteDesde },
      },
      conn,
    );
  });
  res.status(204).end();
});
