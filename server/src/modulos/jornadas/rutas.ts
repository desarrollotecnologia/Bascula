import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  apartadoSchema,
  cierreSchema,
  confirmarCierreSchema,
  fechaSchema,
  mesSchema,
  novedadSchema,
  paradaSchema,
  PERMISOS,
  PERMISOS_VER_JORNADA,
  reaperturaSchema,
  tiemposSchema,
} from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { validar } from '../../http/errores';
import { auditoriaDeFecha } from '../auditoria/repositorio';
import { buscarPropietariosSirt, consultarDiaSirt } from '../sirt/cliente';
import { buscarPropietarios } from './detalleRepositorio';
import { listarMes } from './repositorio';
import * as servicio from './servicio';

export const rutasJornadas = Router();

const ver = requierePermiso(...PERMISOS_VER_JORNADA);
const registrarOEditar = requierePermiso(PERMISOS.OPERACION_REGISTRAR, PERMISOS.OPERACION_EDITAR);
const editar = requierePermiso(PERMISOS.OPERACION_EDITAR);

const fechaDe = (req: Request) => validar(fechaSchema, req.params.fecha);
const idDe = (req: Request) => validar(z.coerce.number().int().positive(), req.params.id);
const forzar = (req: Request) => req.query.forzar === '1';
const usuario = (req: Request) => req.usuario!;

rutasJornadas.get('/', ver, async (req, res) => {
  res.json(await listarMes(validar(mesSchema, req.query.mes)));
});

rutasJornadas.get('/propietarios', requierePermiso(PERMISOS.NOVEDADES_REGISTRAR, PERMISOS.OPERACION_EDITAR), async (req, res) => {
  const q = String(req.query.q ?? '').slice(0, 60);
  const [locales, sirt] = await Promise.all([buscarPropietarios(q), buscarPropietariosSirt(q)]);
  const vistos = new Set<string>();
  const combinados: string[] = [];
  for (const nombre of [...locales, ...sirt]) {
    const clave = nombre.trim().toUpperCase();
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    combinados.push(nombre.trim());
  }
  combinados.sort((a, b) => a.localeCompare(b, 'es'));
  res.json(combinados.slice(0, 25));
});

rutasJornadas.get('/:fecha', ver, async (req, res) => {
  res.json(await servicio.detalle(fechaDe(req)));
});

rutasJornadas.get('/:fecha/sirt', registrarOEditar, async (req, res) => {
  res.json(await consultarDiaSirt(fechaDe(req)));
});

rutasJornadas.post('/:fecha/sirt/apartados', requierePermiso(PERMISOS.OPERACION_REGISTRAR), async (req, res) => {
  res.json(await servicio.importarApartadosSirt(fechaDe(req), usuario(req)));
});

rutasJornadas.get('/:fecha/auditoria', ver, async (req, res) => {
  res.json(await auditoriaDeFecha(fechaDe(req)));
});

rutasJornadas.put('/:fecha/cierre', registrarOEditar, async (req, res) => {
  res.json(await servicio.guardarCierre(fechaDe(req), validar(cierreSchema, req.body), usuario(req)));
});

rutasJornadas.post('/:fecha/cerrar', requierePermiso(PERMISOS.CIERRE_CONFIRMAR), async (req, res) => {
  const fecha = fechaDe(req);
  await servicio.cerrar(fecha, validar(confirmarCierreSchema, req.body ?? {}).justificacion, usuario(req));
  res.json(await servicio.detalle(fecha));
});

rutasJornadas.post('/:fecha/reabrir', requierePermiso(PERMISOS.CIERRE_REABRIR), async (req, res) => {
  const fecha = fechaDe(req);
  await servicio.reabrir(fecha, validar(reaperturaSchema, req.body).motivo, usuario(req));
  res.json(await servicio.detalle(fecha));
});

rutasJornadas.put('/:fecha/tiempos', registrarOEditar, async (req, res) => {
  res.json(await servicio.guardarTiempos(fechaDe(req), validar(tiemposSchema, req.body).filas, usuario(req)));
});

const DETALLES = [
  { ruta: 'apartados', tipo: 'apartado', esquema: apartadoSchema, crear: PERMISOS.OPERACION_REGISTRAR },
  { ruta: 'paradas', tipo: 'parada', esquema: paradaSchema, crear: PERMISOS.OPERACION_REGISTRAR },
  { ruta: 'novedades', tipo: 'novedad', esquema: novedadSchema, crear: PERMISOS.NOVEDADES_REGISTRAR },
] as const;

for (const { ruta, tipo, esquema, crear } of DETALLES) {
  const ops = servicio.operaciones[tipo] as servicio.OperacionesDetalle<object>;

  rutasJornadas.post(`/:fecha/${ruta}`, requierePermiso(crear), async (req, res) => {
    const id = await servicio.guardarDetalle(tipo, ops, fechaDe(req), null, validar<object>(esquema, req.body), forzar(req), usuario(req));
    res.status(201).json({ id });
  });

  rutasJornadas.put(`/:fecha/${ruta}/:id`, editar, async (req, res) => {
    const id = await servicio.guardarDetalle(tipo, ops, fechaDe(req), idDe(req), validar<object>(esquema, req.body), forzar(req), usuario(req));
    res.json({ id });
  });

  rutasJornadas.delete(`/:fecha/${ruta}/:id`, editar, async (req, res) => {
    await servicio.eliminarDetalle(tipo, fechaDe(req), idDe(req), usuario(req));
    res.status(204).end();
  });
}
