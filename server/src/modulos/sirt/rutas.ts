import { Router } from 'express';
import { z } from 'zod';
import { fechaSchema, PERMISOS, PERMISOS_VER_JORNADA } from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { enTransaccion } from '../../db/pool';
import { validar } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';
import { reporteAExcel } from '../reportes/excel';
import { nombreArchivo, type Reporte } from '../reportes/modelo';
import { reporteAPdf } from '../reportes/pdf';
import { consultarCorralesSirt, consultarLotesPesajeSirt, consultarPesajesPuestoSirt, consultarPermanenciaSirt, consultarPuestosPesajePieSirt } from './cliente';

export const rutasSirt = Router();

const ver = requierePermiso(...PERMISOS_VER_JORNADA);
const descargar = requierePermiso(PERMISOS.REPORTES_DESCARGAR);
const formatoSchema = z.enum(['xlsx', 'pdf'], { error: 'Formato inválido (xlsx o pdf).' });

rutasSirt.get('/corrales', ver, async (_req, res) => {
  res.json(await consultarCorralesSirt());
});

rutasSirt.get('/permanencia', ver, async (req, res) => {
  res.json(await consultarPermanenciaSirt(validar(fechaSchema, req.query.fecha)));
});

rutasSirt.get('/lotes-pesaje', ver, async (req, res) => {
  const fecha = validar(fechaSchema, req.query.fecha);
  const consulta = await consultarLotesPesajeSirt(fecha);
  const [pesajes, puestosBascula] = await Promise.all([
    consultarPesajesPuestoSirt(fecha),
    consultarPuestosPesajePieSirt(),
  ]);
  consulta.pesajes = pesajes;
  consulta.puestosBascula = puestosBascula;
  res.json(consulta);
});

rutasSirt.get('/corrales/exportar', descargar, async (req, res) => {
  const formato = validar(formatoSchema, req.query.formato);
  const consulta = await consultarCorralesSirt();
  const hoy = new Date().toISOString().slice(0, 10);
  const grupos = new Map<string, { corral: string; nombre: string; tipo: string; propietario: string; empresa: string; animales: number }>();
  for (const a of consulta.animales) {
    const propietario = a.propietarioIngreso ?? 'Sin nombre en SIRT';
    const empresa = a.empresaRes ?? 'Sin nombre en SIRT';
    const clave = `${a.nombreCorral}|${propietario}|${empresa}`;
    const actual = grupos.get(clave);
    if (actual) actual.animales += 1;
    else grupos.set(clave, { corral: a.corral, nombre: a.nombreCorral, tipo: a.tipoCorral ?? '—', propietario, empresa, animales: 1 });
  }
  const numero = (valor: string) => Number.parseInt(valor.replace(/\D/g, ''), 10) || 0;
  const resumen = [...grupos.values()].sort((x, y) => numero(x.corral) - numero(y.corral) || x.nombre.localeCompare(y.nombre, 'es') || x.propietario.localeCompare(y.propietario, 'es'));
  const reporte: Reporte = {
    titulo: 'Inventario de corrales',
    periodo: `Consulta en SIRT del ${hoy}`,
    avisos: ['Las filas muestran el propietario del ingreso y la empresa de la res. En SIRT esos dos nombres pueden ser distintos.'],
    secciones: [
      {
        titulo: 'RESUMEN POR CORRAL Y PROPIETARIO',
        columnas: [
          { titulo: 'Corral', tipo: 'texto' },
          { titulo: 'Nombre', tipo: 'texto' },
          { titulo: 'Tipo', tipo: 'texto', ancho: 22 },
          { titulo: 'Propietario del ingreso', tipo: 'texto', ancho: 36 },
          { titulo: 'Empresa de la res', tipo: 'texto', ancho: 36 },
          { titulo: 'Reses', tipo: 'entero' },
        ],
        filas: resumen.map((g) => [g.corral, g.nombre, g.tipo, g.propietario, g.empresa, g.animales]),
        totales: ['TOTAL', null, null, null, null, consulta.animales.length],
      },
      {
        titulo: 'DETALLE DE RESES',
        columnas: [
          { titulo: 'Código', tipo: 'texto' },
          { titulo: 'Corral', tipo: 'texto' },
          { titulo: 'Nombre', tipo: 'texto' },
          { titulo: 'Propietario del ingreso', tipo: 'texto', ancho: 36 },
          { titulo: 'Empresa de la res', tipo: 'texto', ancho: 36 },
          { titulo: 'Fecha', tipo: 'fecha' },
          { titulo: 'Hora', tipo: 'texto' },
        ],
        filas: consulta.animales.map((a) => [
          a.codigo,
          a.corral,
          a.nombreCorral,
          a.propietarioIngreso ?? 'Sin nombre en SIRT',
          a.empresaRes ?? 'Sin nombre en SIRT',
          a.fechaIngreso,
          a.horaIngreso,
        ]),
      },
    ],
  };
  const encabezado = { generadoPor: req.usuario!.nombre, generadoEn: new Date() };
  const contenido = formato === 'xlsx' ? await reporteAExcel(reporte, encabezado) : await reporteAPdf(reporte, encabezado);
  await enTransaccion((conn) =>
    registrarAuditoria({ entidad: 'reporte', entidadId: null, accion: 'DESCARGAR', actor: req.usuario!, detalle: { tipo: 'corrales-sirt', formato } }, conn),
  );
  const archivo = `${nombreArchivo(reporte.titulo, hoy, hoy)}.${formato}`;
  res.setHeader('Content-Type', formato === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${archivo}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(contenido);
});
