import { createHash, randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import {
  calcularNovedad,
  evaluarJornada,
  type AnalisisImportacion,
  type CierreDiario,
  type DiaAnalizado,
  type FranjaHoraria,
  type ImportacionRegistrada,
  type OpcionesAnalisis,
  type ResultadoImportacion,
} from '@corrales/shared';
import type { UsuarioPeticion } from '../../auth/tipos';
import { consultar, ejecutar, enTransaccion, type Ejecutor, pool } from '../../db/pool';
import { HttpError } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';
import { listarFranjas } from '../catalogos/repositorio';
import { configuracionesHasta } from '../configuracion/repositorio';
import { hoyBogota } from '../indicadores/servicio';
import * as detalleRepo from '../jornadas/detalleRepositorio';
import { etiquetaCampo, leerExcelHistorico, rangos, type DiaImportado } from './analizar';
import { leerLibro } from './lector';

interface AnalisisGuardado {
  analisis: AnalisisImportacion;
  dias: DiaImportado[];
  usuarioId: number;
  vence: number;
}

/** Análisis pendientes de confirmar, en memoria del servidor durante 30 minutos. */
const pendientes = new Map<string, AnalisisGuardado>();
const VIGENCIA_MS = 30 * 60_000;
export const JUSTIFICACION_HISTORICA = 'Inconsistencia histórica importada del Excel; no se modificó.';

function limpiarVencidos() {
  const ahora = Date.now();
  for (const [token, a] of pendientes) if (a.vence < ahora) pendientes.delete(token);
}

const CIERRE_VACIO: CierreDiario = {
  codInicial: null,
  codFinal: null,
  pesadosFicho: null,
  pesadosTotal: null,
  dineroCaja: null,
  animalesMas24h: null,
  animalesMas48h: null,
  pesadosAutorizados: null,
  totalBeneficio: null,
  cambiosPesos: null,
  minutosCalibracion: null,
  observaciones: null,
};

const cierreDe = (d: DiaImportado): CierreDiario | null => (d.cierre ? { ...CIERRE_VACIO, ...d.cierre.valores } : null);

/** Asigna las franjas del Excel (en orden desde las 07:00) a las franjas del catálogo. */
function conFranjas(d: DiaImportado, franjas: FranjaHoraria[]) {
  if (!d.tiempos) return [];
  return d.tiempos.filas.map((t) => ({ ...t, franjaId: franjas[t.franjaId - 1]!.id, observaciones: t.observaciones ?? null }));
}

/** Días que ya tienen información en la plataforma: no se sobrescriben. */
async function diasExistentes(fechas: string[], ejecutor: Ejecutor = pool) {
  if (!fechas.length) return new Map<string, { estado: string; conDatos: boolean }>();
  const filas = await consultar<RowDataPacket & { fecha: string; estado: string; con_datos: number }>(
    `SELECT j.fecha, j.estado,
       (j.cod_inicial IS NOT NULL OR j.cod_final IS NOT NULL OR j.pesados_ficho IS NOT NULL OR j.pesados_total IS NOT NULL
        OR j.dinero_caja IS NOT NULL OR j.total_beneficio IS NOT NULL OR j.animales_mas_48h IS NOT NULL
        OR EXISTS (SELECT 1 FROM tiempos_franja t WHERE t.jornada_id = j.id)
        OR EXISTS (SELECT 1 FROM paradas p WHERE p.jornada_id = j.id)
        OR EXISTS (SELECT 1 FROM apartados a WHERE a.jornada_id = j.id)
        OR EXISTS (SELECT 1 FROM novedades_bascula n WHERE n.jornada_id = j.id)) AS con_datos
     FROM jornadas j WHERE j.fecha IN (?)`,
    [fechas],
    ejecutor,
  );
  return new Map(filas.map((f) => [f.fecha, { estado: f.estado, conDatos: !!f.con_datos }]));
}

async function codFinalAntesDe(fecha: string, ejecutor: Ejecutor = pool): Promise<number | null> {
  const [f] = await consultar<RowDataPacket & { cod_final: number }>(
    'SELECT cod_final FROM jornadas WHERE fecha < ? AND cod_final IS NOT NULL ORDER BY fecha DESC LIMIT 1',
    [fecha],
    ejecutor,
  );
  return f?.cod_final ?? null;
}

export async function analizar(contenido: Buffer, archivo: string, opciones: OpcionesAnalisis, usuario: UsuarioPeticion): Promise<AnalisisImportacion> {
  limpiarVencidos();
  let hojas;
  try {
    hojas = await leerLibro(contenido);
  } catch {
    throw new HttpError(400, 'ARCHIVO_INVALIDO', 'El archivo no es un libro de Excel (.xlsx) válido o está dañado.');
  }
  const franjas = await listarFranjas();
  const hoy = hoyBogota();
  const lectura = leerExcelHistorico(hojas, { hoy, totalFranjas: franjas.length, ...opciones });
  const dias = [...lectura.dias.values()];
  const fechas = dias.map((d) => d.fecha);
  const [existentes, configDe] = await Promise.all([diasExistentes(fechas), configuracionesHasta(hoy)]);

  const hash = createHash('sha256').update(contenido).digest('hex');
  const [previa] = await consultar<RowDataPacket & { id: number; creado_en: string; usuario: string }>(
    `SELECT i.id, i.creado_en, u.nombre AS usuario FROM importaciones i JOIN usuarios u ON u.id = i.usuario_id
     WHERE i.hash_sha256 = ? ORDER BY i.id DESC LIMIT 1`,
    [hash],
  );

  // Evaluación con el mismo motor de la plataforma, en orden cronológico (la codificación depende del día anterior).
  let codFinalPrevio: number | null = fechas.length ? await codFinalAntesDe(fechas[0]!) : null;
  const analizados: DiaAnalizado[] = [];
  for (const d of dias) {
    const existe = existentes.get(d.fecha);
    const config = configDe(d.fecha);
    const cierre = cierreDe(d);
    const base = {
      fecha: d.fecha,
      hojas: [...d.hojas].sort(),
      cierre: !!d.cierre,
      franjas: d.tiempos?.filas.length ?? 0,
      paradas: d.paradas?.items.length ?? 0,
      novedades: d.novedades?.items.length ?? 0,
      camposNoDisponibles: d.cierre?.camposNoDisponibles.map(etiquetaCampo) ?? [],
      errores: d.errores,
    };
    if (existe?.conDatos || existe?.estado === 'CERRADO') {
      analizados.push({
        ...base,
        accion: 'OMITIR',
        estadoResultante: null,
        motivo: existe.estado === 'CERRADO' ? 'Ya existe en la plataforma con cierre confirmado.' : 'Ya tiene información registrada en la plataforma.',
        inconsistencias: [],
      });
      continue;
    }
    if (!d.cierre && !d.tiempos && !d.novedades) {
      analizados.push({ ...base, accion: 'OMITIR', estadoResultante: null, motivo: 'Sin datos importables (registros con errores o en conflicto).', inconsistencias: [] });
      continue;
    }
    const { validacion } = evaluarJornada({
      cierre,
      estado: 'BORRADOR',
      apartados: [],
      tiempos: conFranjas(d, franjas),
      paradas: d.paradas?.items ?? [],
      novedades: (d.novedades?.items ?? []).map((n) => ({ numAnimales: n.numAnimales, calculo: calcularNovedad(n, config) })),
      franjas,
      codFinalDiaAnterior: codFinalPrevio,
      configuracion: config,
      camposNoDisponibles: d.cierre?.camposNoDisponibles ?? [],
    });
    if (cierre?.codFinal !== null && cierre?.codFinal !== undefined) codFinalPrevio = cierre.codFinal;
    const errores = [...d.errores, ...validacion.errores.map((e) => e.mensaje)];
    const inconsistencias = validacion.advertencias.map((a) => a.mensaje);
    analizados.push({
      ...base,
      errores,
      inconsistencias,
      accion: 'IMPORTAR',
      estadoResultante: errores.length ? 'EN_PROCESO' : 'CONFIRMADO',
      motivo: errores.length
        ? 'Quedará En proceso: tiene errores o campos obligatorios pendientes.'
        : inconsistencias.length
          ? `Quedará Confirmado con la justificación «${JUSTIFICACION_HISTORICA}».`
          : null,
    });
  }

  const importar = analizados.filter((d) => d.accion === 'IMPORTAR');
  const token = randomUUID();
  const vence = Date.now() + VIGENCIA_MS;
  const analisis: AnalisisImportacion = {
    token,
    archivo,
    tamano: contenido.length,
    hash,
    importadoAntes: previa ? { id: previa.id, fecha: previa.creado_en, usuario: previa.usuario } : null,
    hojas: lectura.hojas,
    dias: analizados,
    problemas: lectura.problemas,
    conflictos: lectura.conflictos,
    opciones,
    resumen: {
      diasImportar: importar.length,
      confirmados: importar.filter((d) => d.estadoResultante === 'CONFIRMADO').length,
      enProceso: importar.filter((d) => d.estadoResultante === 'EN_PROCESO').length,
      omitidosExistentes: analizados.filter((d) => d.accion === 'OMITIR' && d.motivo?.startsWith('Ya')).length,
      novedades: importar.reduce((a, d) => a + d.novedades, 0),
      errores: lectura.problemas.filter((p) => p.nivel === 'ERROR').length,
      advertencias: lectura.problemas.filter((p) => p.nivel === 'ADVERTENCIA').length,
    },
    vence: new Date(vence).toISOString(),
  };
  pendientes.set(token, { analisis, dias, usuarioId: usuario.id, vence });
  return analisis;
}

export async function confirmar(token: string, usuario: UsuarioPeticion): Promise<ResultadoImportacion> {
  limpiarVencidos();
  const guardado = pendientes.get(token);
  if (!guardado || guardado.usuarioId !== usuario.id) {
    throw new HttpError(410, 'NO_ENCONTRADO', 'El análisis venció o no existe. Vuelva a cargar el archivo.');
  }
  const { analisis, dias } = guardado;
  const porFecha = new Map(analisis.dias.map((d) => [d.fecha, d]));
  const aImportar = dias.filter((d) => porFecha.get(d.fecha)?.accion === 'IMPORTAR');
  if (!aImportar.length) throw new HttpError(409, 'CONFLICTO', 'No hay días para importar en este análisis.');

  const resultado = await enTransaccion(async (conn) => {
    // Revalida contra la base: otro usuario pudo registrar alguno de estos días después del análisis.
    const existentes = await diasExistentes(
      aImportar.map((d) => d.fecha),
      conn,
    );
    const ocupado = aImportar.find((d) => existentes.get(d.fecha)?.conDatos || existentes.get(d.fecha)?.estado === 'CERRADO');
    if (ocupado) throw new HttpError(409, 'CONFLICTO', `El día ${ocupado.fecha} recibió información después del análisis. Vuelva a cargar el archivo.`);

    const franjas = await listarFranjas(conn);
    const imp = await ejecutar(
      'INSERT INTO importaciones (archivo, hash_sha256, usuario_id, resumen) VALUES (?, ?, ?, ?)',
      [analisis.archivo.slice(0, 255), analisis.hash, usuario.id, JSON.stringify({})],
      conn,
    );
    const importacionId = imp.insertId;
    let confirmados = 0;
    let novedades = 0;
    for (const d of aImportar) {
      const a = porFecha.get(d.fecha)!;
      const c = cierreDe(d) ?? CIERRE_VACIO;
      const confirmar = a.estadoResultante === 'CONFIRMADO';
      await ejecutar('DELETE FROM jornadas WHERE fecha = ? AND estado = ?', [d.fecha, 'BORRADOR'], conn);
      const j = await ejecutar(
        `INSERT INTO jornadas (fecha, estado, cod_inicial, cod_final, pesados_ficho, pesados_total, dinero_caja, animales_mas_24h,
           animales_mas_48h, pesados_autorizados, total_beneficio, cambios_pesos, minutos_calibracion, campos_no_disponibles,
           importacion_id, creado_por, actualizado_por, cerrado_por, justificacion_cierre, cerrado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${confirmar ? 'NOW()' : 'NULL'})`,
        [
          d.fecha,
          confirmar ? 'CERRADO' : 'BORRADOR',
          c.codInicial,
          c.codFinal,
          c.pesadosFicho,
          c.pesadosTotal,
          c.dineroCaja,
          c.animalesMas24h,
          c.animalesMas48h,
          c.pesadosAutorizados,
          c.totalBeneficio,
          c.cambiosPesos,
          c.minutosCalibracion,
          d.cierre ? JSON.stringify(d.cierre.camposNoDisponibles) : null,
          importacionId,
          usuario.id,
          usuario.id,
          confirmar ? usuario.id : null,
          confirmar && a.inconsistencias.length ? JUSTIFICACION_HISTORICA : null,
        ],
        conn,
      );
      const jornadaId = j.insertId;
      const origenes: [string, string, string][] = [];
      if (d.cierre) origenes.push(['cierre', d.cierre.hoja, d.cierre.referencia]);
      if (d.tiempos) {
        await detalleRepo.guardarTiempos(jornadaId, conFranjas(d, franjas), conn);
        origenes.push(['tiempos', d.tiempos.hoja, d.tiempos.referencia]);
      }
      if (d.paradas) {
        for (const p of d.paradas.items) await detalleRepo.insertarParada(jornadaId, p, usuario.id, conn);
        origenes.push(['paradas', d.paradas.hoja, d.paradas.referencia]);
      }
      if (d.novedades) {
        for (const n of d.novedades.items) await detalleRepo.insertarNovedad(jornadaId, n, usuario.id, conn);
        novedades += d.novedades.items.length;
        origenes.push(['novedades', d.novedades.hoja, `filas ${rangos(d.novedades.filas)}`.slice(0, 100)]);
      }
      for (const [modulo, hoja, referencia] of origenes) {
        await ejecutar(
          'INSERT INTO importacion_origenes (importacion_id, jornada_id, modulo, hoja, referencia) VALUES (?, ?, ?, ?, ?)',
          [importacionId, jornadaId, modulo, hoja.slice(0, 100), referencia.slice(0, 100)],
          conn,
        );
      }
      if (confirmar) confirmados++;
      await registrarAuditoria(
        {
          entidad: 'jornada',
          entidadId: jornadaId,
          fecha: d.fecha,
          accion: 'IMPORTAR',
          actor: usuario,
          detalle: {
            importacionId,
            archivo: analisis.archivo,
            hojas: a.hojas,
            estado: confirmar ? 'CONFIRMADO' : 'EN_PROCESO',
            errores: a.errores,
            inconsistencias: a.inconsistencias,
          },
        },
        conn,
      );
    }
    const resumen: ResultadoImportacion = { importacionId, dias: aImportar.length, confirmados, enProceso: aImportar.length - confirmados, novedades };
    await ejecutar('UPDATE importaciones SET resumen = ? WHERE id = ?', [JSON.stringify({ ...resumen, omitidos: analisis.dias.length - aImportar.length }), importacionId], conn);
    await registrarAuditoria(
      { entidad: 'importacion', entidadId: importacionId, accion: 'IMPORTAR', actor: usuario, detalle: { archivo: analisis.archivo, hash: analisis.hash, ...resumen } },
      conn,
    );
    return resumen;
  });
  pendientes.delete(token);
  return resultado;
}

export async function historialImportaciones(): Promise<ImportacionRegistrada[]> {
  const filas = await consultar<RowDataPacket & { id: number; archivo: string; usuario: string; creado_en: string; resumen: unknown }>(
    `SELECT i.id, i.archivo, u.nombre AS usuario, i.creado_en, i.resumen FROM importaciones i JOIN usuarios u ON u.id = i.usuario_id
     ORDER BY i.id DESC LIMIT 100`,
  );
  return filas.map((f) => ({
    id: f.id,
    archivo: f.archivo,
    usuario: f.usuario,
    creadoEn: f.creado_en,
    resumen: (typeof f.resumen === 'string' ? JSON.parse(f.resumen) : f.resumen) as ImportacionRegistrada['resumen'],
  }));
}
