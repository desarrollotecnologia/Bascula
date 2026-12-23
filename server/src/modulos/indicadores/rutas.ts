import { Router } from 'express';
import { anioSchema, fechaSchema, filtroNovedadesSchema, mesSchema, periodoSchema, PERMISOS } from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { validar } from '../../http/errores';
import { detalle } from '../jornadas/servicio';
import { consolidadoMes, indicadoresPeriodo, resumenAnual, seguimientoNovedades } from './servicio';

export const rutasIndicadores = Router();
const ver = requierePermiso(PERMISOS.INDICADORES_VER, PERMISOS.HISTORIAL_VER);

rutasIndicadores.get('/dia/:fecha', ver, async (req, res) => {
  const d = await detalle(validar(fechaSchema, req.params.fecha));
  res.json({ fecha: d.fecha, estado: d.jornada?.estado ?? null, configuracion: d.configuracion, indicadores: d.indicadores });
});

rutasIndicadores.get('/mes/:mes', ver, async (req, res) => {
  res.json(await consolidadoMes(validar(mesSchema, req.params.mes)));
});

rutasIndicadores.get('/periodo', ver, async (req, res) => {
  const { desde, hasta } = validar(periodoSchema, { desde: req.query.desde, hasta: req.query.hasta });
  res.json(await indicadoresPeriodo(desde, hasta));
});

rutasIndicadores.get('/anio/:anio', ver, async (req, res) => {
  res.json(await resumenAnual(validar(anioSchema, req.params.anio)));
});

export const rutasNovedades = Router();

rutasNovedades.get('/', requierePermiso(PERMISOS.INDICADORES_VER, PERMISOS.HISTORIAL_VER, PERMISOS.NOVEDADES_REGISTRAR), async (req, res) => {
  const q = req.query;
  const filtro = validar(filtroNovedadesSchema, {
    desde: q.desde,
    hasta: q.hasta,
    propietario: q.propietario || undefined,
    cuarentena: q.cuarentena || undefined,
    estado: q.estado || undefined,
  });
  res.json(await seguimientoNovedades(filtro));
});
