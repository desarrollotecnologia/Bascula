import type { RowDataPacket } from 'mysql2/promise';
import type { CierreDiario, CierreEntrada, Jornada, ResumenDiaMes } from '@corrales/shared';
import { consultar, ejecutar, type Ejecutor, pool } from '../../db/pool';

interface FilaJornada extends RowDataPacket {
  id: number;
  fecha: string;
  estado: Jornada['estado'];
  version: number;
  cod_inicial: number | null;
  cod_final: number | null;
  pesados_ficho: number | null;
  pesados_total: number | null;
  dinero_caja: number | null;
  animales_mas_24h: number | null;
  animales_mas_48h: number | null;
  pesados_autorizados: number | null;
  total_beneficio: number | null;
  cambios_pesos: number | null;
  minutos_calibracion: number | null;
  observaciones: string | null;
  justificacion_cierre: string | null;
  campos_no_disponibles: (keyof CierreDiario)[] | null;
  importacion_id: number | null;
  imp_archivo: string | null;
  imp_en: string | null;
  imp_hojas: string | null;
  cerrado_por_nombre: string | null;
  cerrado_en: string | null;
  actualizado_en: string;
}

const SELECT_JORNADA = `
  SELECT j.*, u.nombre AS cerrado_por_nombre, i.archivo AS imp_archivo, i.creado_en AS imp_en,
    (SELECT GROUP_CONCAT(DISTINCT o.hoja ORDER BY o.hoja SEPARATOR '|') FROM importacion_origenes o WHERE o.jornada_id = j.id) AS imp_hojas
  FROM jornadas j
  LEFT JOIN usuarios u ON u.id = j.cerrado_por
  LEFT JOIN importaciones i ON i.id = j.importacion_id`;

/** Valores del cierre (sin metadatos), para comparar versiones en la auditoría. */
export const cierreDe = (j: Jornada | null): CierreDiario => ({
  codInicial: j?.codInicial ?? null,
  codFinal: j?.codFinal ?? null,
  pesadosFicho: j?.pesadosFicho ?? null,
  pesadosTotal: j?.pesadosTotal ?? null,
  dineroCaja: j?.dineroCaja ?? null,
  animalesMas24h: j?.animalesMas24h ?? null,
  animalesMas48h: j?.animalesMas48h ?? null,
  pesadosAutorizados: j?.pesadosAutorizados ?? null,
  totalBeneficio: j?.totalBeneficio ?? null,
  cambiosPesos: j?.cambiosPesos ?? null,
  minutosCalibracion: j?.minutosCalibracion ?? null,
  observaciones: j?.observaciones ?? null,
});

const aJornada = (f: FilaJornada): Jornada => ({
  id: f.id,
  fecha: f.fecha,
  estado: f.estado,
  version: f.version,
  codInicial: f.cod_inicial,
  codFinal: f.cod_final,
  pesadosFicho: f.pesados_ficho,
  pesadosTotal: f.pesados_total,
  dineroCaja: f.dinero_caja,
  animalesMas24h: f.animales_mas_24h,
  animalesMas48h: f.animales_mas_48h,
  pesadosAutorizados: f.pesados_autorizados,
  totalBeneficio: f.total_beneficio,
  cambiosPesos: f.cambios_pesos,
  minutosCalibracion: f.minutos_calibracion,
  observaciones: f.observaciones,
  cerradoPor: f.cerrado_por_nombre,
  cerradoEn: f.cerrado_en,
  justificacionCierre: f.justificacion_cierre,
  camposNoDisponibles: (typeof f.campos_no_disponibles === 'string' ? JSON.parse(f.campos_no_disponibles) : f.campos_no_disponibles) ?? [],
  origen:
    f.importacion_id && f.imp_archivo
      ? { importacionId: f.importacion_id, archivo: f.imp_archivo, hojas: f.imp_hojas ? f.imp_hojas.split('|') : [], importadoEn: f.imp_en! }
      : null,
  actualizadoEn: f.actualizado_en,
});

export async function obtenerPorFecha(fecha: string, ejecutor: Ejecutor = pool, bloquear = false): Promise<Jornada | null> {
  if (bloquear) await consultar('SELECT id FROM jornadas WHERE fecha = ? FOR UPDATE', [fecha], ejecutor);
  const [fila] = await consultar<FilaJornada>(`${SELECT_JORNADA} WHERE j.fecha = ?`, [fecha], ejecutor);
  return fila ? aJornada(fila) : null;
}

export async function listarRango(desde: string, hasta: string, ejecutor: Ejecutor = pool): Promise<Jornada[]> {
  const filas = await consultar<FilaJornada>(`${SELECT_JORNADA} WHERE j.fecha BETWEEN ? AND ? ORDER BY j.fecha`, [desde, hasta], ejecutor);
  return filas.map(aJornada);
}

/** Crea la jornada de la fecha si no existe (la restricción única evita duplicados) y la bloquea. */
export async function asegurar(fecha: string, usuarioId: number, ejecutor: Ejecutor): Promise<Jornada> {
  await ejecutar('INSERT IGNORE INTO jornadas (fecha, creado_por, actualizado_por) VALUES (?, ?, ?)', [fecha, usuarioId, usuarioId], ejecutor);
  return (await obtenerPorFecha(fecha, ejecutor, true))!;
}

export async function codFinalAnterior(fecha: string, ejecutor: Ejecutor = pool): Promise<number | null> {
  const [fila] = await consultar<RowDataPacket & { cod_final: number }>(
    'SELECT cod_final FROM jornadas WHERE fecha < ? AND cod_final IS NOT NULL ORDER BY fecha DESC LIMIT 1',
    [fecha],
    ejecutor,
  );
  return fila?.cod_final ?? null;
}

/** `usuarioId` null = proceso automático del sistema. */
export async function actualizarCierre(
  id: number,
  c: CierreEntrada,
  usuarioId: number | null,
  ejecutor: Ejecutor,
  incluirConfirmada = false,
): Promise<boolean> {
  const r = await ejecutar(
    `UPDATE jornadas SET
       cod_inicial = ?, cod_final = ?, pesados_ficho = ?, pesados_total = ?, dinero_caja = ?,
       animales_mas_24h = ?, animales_mas_48h = ?, pesados_autorizados = ?, total_beneficio = ?,
       cambios_pesos = ?, minutos_calibracion = ?, observaciones = ?,
       actualizado_por = ?, version = version + 1
     WHERE id = ? AND version = ? AND (estado = 'BORRADOR' OR ?)`,
    [
      c.codInicial, c.codFinal, c.pesadosFicho, c.pesadosTotal, c.dineroCaja,
      c.animalesMas24h, c.animalesMas48h, c.pesadosAutorizados, c.totalBeneficio,
      c.cambiosPesos, c.minutosCalibracion, c.observaciones,
      usuarioId, id, c.version, incluirConfirmada,
    ],
    ejecutor,
  );
  return r.affectedRows === 1;
}

export async function marcarCerrada(id: number, usuarioId: number | null, justificacion: string | null, ejecutor: Ejecutor): Promise<void> {
  await ejecutar(
    `UPDATE jornadas SET estado = 'CERRADO', cerrado_por = ?, cerrado_en = NOW(), justificacion_cierre = ?, actualizado_por = ?,
       version = version + 1 WHERE id = ?`,
    [usuarioId, justificacion, usuarioId, id],
    ejecutor,
  );
}

export async function marcarBorrador(id: number, usuarioId: number, ejecutor: Ejecutor): Promise<void> {
  await ejecutar(
    `UPDATE jornadas SET estado = 'BORRADOR', cerrado_por = NULL, cerrado_en = NULL, justificacion_cierre = NULL, actualizado_por = ?,
       version = version + 1 WHERE id = ?`,
    [usuarioId, id],
    ejecutor,
  );
}

export async function listarMes(mes: string): Promise<ResumenDiaMes[]> {
  const filas = await consultar<
    RowDataPacket & { fecha: string; estado: Jornada['estado']; pesados_total: number | null; total_beneficio: number | null; dinero_caja: number | null }
  >(
    `SELECT fecha, estado, pesados_total, total_beneficio, dinero_caja FROM jornadas
     WHERE fecha >= ? AND fecha < DATE_ADD(?, INTERVAL 1 MONTH) ORDER BY fecha`,
    [`${mes}-01`, `${mes}-01`],
  );
  return filas.map((f) => ({
    fecha: f.fecha,
    estado: f.estado,
    pesadosTotal: f.pesados_total,
    totalBeneficio: f.total_beneficio,
    dineroCaja: f.dinero_caja,
  }));
}
