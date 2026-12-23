import { Router } from 'express';
import { PERMISOS, solicitudReporteSchema, TIPOS_REPORTE } from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { enTransaccion } from '../../db/pool';
import { validar } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';
import { construirReporte } from './construir';
import { reporteAExcel } from './excel';
import { nombreArchivo } from './modelo';
import { reporteAPdf } from './pdf';

export const rutasReportes = Router();
const descargar = requierePermiso(PERMISOS.REPORTES_DESCARGAR);

rutasReportes.get('/', descargar, (_req, res) => {
  res.json(TIPOS_REPORTE);
});

rutasReportes.get('/:tipo', descargar, async (req, res) => {
  const { tipo, desde, hasta, formato } = validar(solicitudReporteSchema, { tipo: req.params.tipo, ...req.query });
  const reporte = await construirReporte(tipo, desde, hasta);
  const encabezado = { generadoPor: req.usuario!.nombre, generadoEn: new Date() };
  const contenido = formato === 'xlsx' ? await reporteAExcel(reporte, encabezado) : await reporteAPdf(reporte, encabezado);
  await enTransaccion((conn) =>
    registrarAuditoria({ entidad: 'reporte', entidadId: null, accion: 'DESCARGAR', actor: req.usuario!, detalle: { tipo, desde, hasta, formato } }, conn),
  );
  const archivo = `${nombreArchivo(reporte.titulo, desde, hasta)}.${formato}`;
  res.setHeader(
    'Content-Type',
    formato === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${archivo}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(contenido);
});
