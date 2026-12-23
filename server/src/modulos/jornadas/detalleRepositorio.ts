import type { RowDataPacket } from 'mysql2/promise';
import type {
  Apartado,
  ApartadoEntrada,
  EstadoPeso,
  FiltroNovedades,
  NovedadBascula,
  NovedadEntrada,
  Parada,
  ParadaEntrada,
  PesoMedido,
  TiempoFranja,
  TiempoFranjaEntrada,
} from '@corrales/shared';
import { consultar, ejecutar, horaCorta, type Ejecutor, pool } from '../../db/pool';

/** Agrupa filas por jornada para cargar varios días con una sola consulta por tabla. */
function agrupar<F extends { jornada_id: number }, T>(ids: number[], filas: F[], mapear: (f: F) => T): Map<number, T[]> {
  const mapa = new Map<number, T[]>(ids.map((id) => [id, []]));
  for (const f of filas) mapa.get(f.jornada_id)?.push(mapear(f));
  return mapa;
}

const enLista = (ids: number[]) => (ids.length ? ids : [0]);

// ---------------------------------------------------------------- Apartados
interface FilaApartado extends RowDataPacket {
  jornada_id: number;
  id: number;
  hora: string | null;
  caliente: number;
  cava: number;
  total: number;
  observacion: string | null;
}

export async function cargarApartados(ids: number[], ejecutor: Ejecutor = pool): Promise<Map<number, Apartado[]>> {
  const filas = await consultar<FilaApartado>(
    'SELECT jornada_id, id, hora, caliente, cava, total, observacion FROM apartados WHERE jornada_id IN (?) ORDER BY hora, id',
    [enLista(ids)],
    ejecutor,
  );
  return agrupar(ids, filas, ({ jornada_id: _, ...f }) => ({ ...f, hora: horaCorta(f.hora) }));
}

export async function listarApartados(jornadaId: number, ejecutor: Ejecutor = pool): Promise<Apartado[]> {
  return (await cargarApartados([jornadaId], ejecutor)).get(jornadaId) ?? [];
}

export async function existeApartadoIgual(jornadaId: number, a: ApartadoEntrada, excluirId: number | null, ejecutor: Ejecutor) {
  const filas = await consultar<RowDataPacket>(
    'SELECT id FROM apartados WHERE jornada_id = ? AND hora <=> ? AND caliente = ? AND cava = ? AND id <> ? LIMIT 1',
    [jornadaId, a.hora, a.caliente, a.cava, excluirId ?? 0],
    ejecutor,
  );
  return filas.length > 0;
}

export async function insertarApartado(jornadaId: number, a: ApartadoEntrada, usuarioId: number, ejecutor: Ejecutor) {
  const r = await ejecutar(
    'INSERT INTO apartados (jornada_id, hora, caliente, cava, observacion, creado_por) VALUES (?, ?, ?, ?, ?, ?)',
    [jornadaId, a.hora, a.caliente, a.cava, a.observacion, usuarioId],
    ejecutor,
  );
  return r.insertId;
}

export async function actualizarApartado(jornadaId: number, id: number, a: ApartadoEntrada, ejecutor: Ejecutor) {
  const r = await ejecutar(
    'UPDATE apartados SET hora = ?, caliente = ?, cava = ?, observacion = ? WHERE id = ? AND jornada_id = ?',
    [a.hora, a.caliente, a.cava, a.observacion, id, jornadaId],
    ejecutor,
  );
  return r.affectedRows === 1;
}

// ---------------------------------------------------------------- Tiempos
interface FilaTiempo extends RowDataPacket {
  jornada_id: number;
  franja_id: number;
  animales_dia: number | null;
  animales_pesados: number | null;
  minutos_pesaje: number | null;
  minutos_no_pesaje: number | null;
  observaciones: string | null;
}

export async function cargarTiempos(ids: number[], ejecutor: Ejecutor = pool): Promise<Map<number, TiempoFranja[]>> {
  const filas = await consultar<FilaTiempo>(
    `SELECT t.jornada_id, t.franja_id, t.animales_dia, t.animales_pesados, t.minutos_pesaje, t.minutos_no_pesaje, t.observaciones
     FROM tiempos_franja t JOIN franjas_horarias f ON f.id = t.franja_id
     WHERE t.jornada_id IN (?) ORDER BY f.orden`,
    [enLista(ids)],
    ejecutor,
  );
  return agrupar(ids, filas, (f) => ({
    franjaId: f.franja_id,
    animalesDia: f.animales_dia,
    animalesPesados: f.animales_pesados,
    minutosPesaje: f.minutos_pesaje,
    minutosNoPesaje: f.minutos_no_pesaje,
    observaciones: f.observaciones,
  }));
}

export async function listarTiempos(jornadaId: number, ejecutor: Ejecutor = pool): Promise<TiempoFranja[]> {
  return (await cargarTiempos([jornadaId], ejecutor)).get(jornadaId) ?? [];
}

const filaVacia = (t: TiempoFranjaEntrada) =>
  t.animalesDia === null && t.animalesPesados === null && t.minutosPesaje === null && t.minutosNoPesaje === null && !t.observaciones;

/** Reemplaza el control de tiempos de la jornada; las franjas sin datos se eliminan (quedan pendientes, no en cero). */
export async function guardarTiempos(jornadaId: number, filas: TiempoFranjaEntrada[], ejecutor: Ejecutor) {
  for (const t of filas) {
    if (filaVacia(t)) {
      await ejecutar('DELETE FROM tiempos_franja WHERE jornada_id = ? AND franja_id = ?', [jornadaId, t.franjaId], ejecutor);
      continue;
    }
    await ejecutar(
      `INSERT INTO tiempos_franja (jornada_id, franja_id, animales_dia, animales_pesados, minutos_pesaje, minutos_no_pesaje, observaciones)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE animales_dia = VALUES(animales_dia), animales_pesados = VALUES(animales_pesados),
         minutos_pesaje = VALUES(minutos_pesaje), minutos_no_pesaje = VALUES(minutos_no_pesaje), observaciones = VALUES(observaciones)`,
      [jornadaId, t.franjaId, t.animalesDia, t.animalesPesados, t.minutosPesaje, t.minutosNoPesaje, t.observaciones],
      ejecutor,
    );
  }
}

// ---------------------------------------------------------------- Paradas
interface FilaParada extends RowDataPacket {
  jornada_id: number;
  id: number;
  tipo: Parada['tipo'];
  motivo: string;
  hora_inicio: string | null;
  duracion_min: number;
  observaciones: string | null;
}

export async function cargarParadas(ids: number[], ejecutor: Ejecutor = pool): Promise<Map<number, Parada[]>> {
  const filas = await consultar<FilaParada>(
    `SELECT p.jornada_id, p.id, p.tipo, p.motivo, p.hora_inicio, p.duracion_min, p.observaciones
     FROM paradas p JOIN tipos_parada t ON t.codigo = p.tipo
     WHERE p.jornada_id IN (?) ORDER BY t.orden, p.hora_inicio IS NULL, p.hora_inicio, p.id`,
    [enLista(ids)],
    ejecutor,
  );
  return agrupar(ids, filas, (f) => ({
    id: f.id,
    tipo: f.tipo,
    motivo: f.motivo,
    horaInicio: horaCorta(f.hora_inicio),
    duracionMin: f.duracion_min,
    observaciones: f.observaciones,
  }));
}

export async function listarParadas(jornadaId: number, ejecutor: Ejecutor = pool): Promise<Parada[]> {
  return (await cargarParadas([jornadaId], ejecutor)).get(jornadaId) ?? [];
}

export async function existeParadaIgual(jornadaId: number, p: ParadaEntrada, excluirId: number | null, ejecutor: Ejecutor) {
  const filas = await consultar<RowDataPacket>(
    `SELECT id FROM paradas WHERE jornada_id = ? AND tipo = ? AND motivo = ? AND duracion_min = ?
       AND hora_inicio <=> ? AND id <> ? LIMIT 1`,
    [jornadaId, p.tipo, p.motivo, p.duracionMin, p.horaInicio, excluirId ?? 0],
    ejecutor,
  );
  return filas.length > 0;
}

export async function insertarParada(jornadaId: number, p: ParadaEntrada, usuarioId: number, ejecutor: Ejecutor) {
  const r = await ejecutar(
    'INSERT INTO paradas (jornada_id, tipo, motivo, hora_inicio, duracion_min, observaciones, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [jornadaId, p.tipo, p.motivo, p.horaInicio, p.duracionMin, p.observaciones, usuarioId],
    ejecutor,
  );
  return r.insertId;
}

export async function actualizarParada(jornadaId: number, id: number, p: ParadaEntrada, ejecutor: Ejecutor) {
  const r = await ejecutar(
    'UPDATE paradas SET tipo = ?, motivo = ?, hora_inicio = ?, duracion_min = ?, observaciones = ? WHERE id = ? AND jornada_id = ?',
    [p.tipo, p.motivo, p.horaInicio, p.duracionMin, p.observaciones, id, jornadaId],
    ejecutor,
  );
  return r.affectedRows === 1;
}

// ---------------------------------------------------------------- Novedades de báscula
/** Novedad tal como está guardada; el cálculo de diferencias depende de la configuración vigente del día. */
export type NovedadGuardada = Omit<NovedadBascula, 'calculo'>;

interface FilaNovedad extends RowDataPacket {
  jornada_id: number;
  fecha: string;
  id: number;
  propietario: string;
  cuarentena: NovedadBascula['cuarentena'];
  camionero_estado: EstadoPeso;
  peso_camionero: number | null;
  camionero_detalle: string | null;
  peso_cbf: number;
  cbf_detalle: string | null;
  repesaje_estado: EstadoPeso;
  repesaje: number | null;
  repesaje_detalle: string | null;
  num_animales: number;
  observaciones: string | null;
}

const COLUMNAS_NOVEDAD = `n.jornada_id, j.fecha, n.id, n.propietario, n.cuarentena,
  n.camionero_estado, n.peso_camionero, n.camionero_detalle, n.peso_cbf, n.cbf_detalle,
  n.repesaje_estado, n.repesaje, n.repesaje_detalle, n.num_animales, n.observaciones`;

const peso = (estado: EstadoPeso, valor: number | null, detalle: string | null): PesoMedido => ({
  estado,
  valor: estado === 'VALOR' ? valor : null,
  detalle: estado === 'VALOR' ? detalle : null,
});

const aNovedad = (f: FilaNovedad): NovedadGuardada => ({
  id: f.id,
  fecha: f.fecha,
  propietario: f.propietario,
  cuarentena: f.cuarentena,
  camionero: peso(f.camionero_estado, f.peso_camionero, f.camionero_detalle),
  cbf: peso('VALOR', f.peso_cbf, f.cbf_detalle),
  repesaje: peso(f.repesaje_estado, f.repesaje, f.repesaje_detalle),
  numAnimales: f.num_animales,
  observaciones: f.observaciones,
});

export async function cargarNovedades(ids: number[], ejecutor: Ejecutor = pool): Promise<Map<number, NovedadGuardada[]>> {
  const filas = await consultar<FilaNovedad>(
    `SELECT ${COLUMNAS_NOVEDAD} FROM novedades_bascula n JOIN jornadas j ON j.id = n.jornada_id
     WHERE n.jornada_id IN (?) ORDER BY n.id`,
    [enLista(ids)],
    ejecutor,
  );
  return agrupar(ids, filas, aNovedad);
}

export async function listarNovedades(jornadaId: number, ejecutor: Ejecutor = pool): Promise<NovedadGuardada[]> {
  return (await cargarNovedades([jornadaId], ejecutor)).get(jornadaId) ?? [];
}

/** Seguimiento entre fechas. El filtro por estado de cálculo se aplica después, porque depende de la configuración. */
export async function buscarNovedades(f: FiltroNovedades): Promise<NovedadGuardada[]> {
  const condiciones = ['j.fecha BETWEEN ? AND ?'];
  const params: unknown[] = [f.desde, f.hasta];
  if (f.propietario) {
    condiciones.push('n.propietario LIKE ?');
    params.push(`%${f.propietario.toUpperCase()}%`);
  }
  if (f.cuarentena === 'PENDIENTE') condiciones.push('n.cuarentena IS NULL');
  else if (f.cuarentena) {
    condiciones.push('n.cuarentena = ?');
    params.push(f.cuarentena);
  }
  const filas = await consultar<FilaNovedad>(
    `SELECT ${COLUMNAS_NOVEDAD} FROM novedades_bascula n JOIN jornadas j ON j.id = n.jornada_id
     WHERE ${condiciones.join(' AND ')} ORDER BY j.fecha, n.id LIMIT 5000`,
    params,
  );
  return filas.map(aNovedad);
}

const valoresNovedad = (n: NovedadEntrada) => [
  n.propietario,
  n.cuarentena,
  n.camionero.estado,
  n.camionero.valor,
  n.camionero.detalle,
  n.cbf.valor,
  n.cbf.detalle,
  n.repesaje.estado,
  n.repesaje.valor,
  n.repesaje.detalle,
  n.numAnimales,
  n.observaciones,
];

export async function existeNovedadIgual(jornadaId: number, n: NovedadEntrada, excluirId: number | null, ejecutor: Ejecutor) {
  const filas = await consultar<RowDataPacket>(
    `SELECT id FROM novedades_bascula WHERE jornada_id = ? AND propietario = ? AND peso_cbf = ? AND num_animales = ? AND id <> ? LIMIT 1`,
    [jornadaId, n.propietario, n.cbf.valor, n.numAnimales, excluirId ?? 0],
    ejecutor,
  );
  return filas.length > 0;
}

export async function insertarNovedad(jornadaId: number, n: NovedadEntrada, usuarioId: number, ejecutor: Ejecutor) {
  const r = await ejecutar(
    `INSERT INTO novedades_bascula (jornada_id, propietario, cuarentena, camionero_estado, peso_camionero, camionero_detalle,
       peso_cbf, cbf_detalle, repesaje_estado, repesaje, repesaje_detalle, num_animales, observaciones, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [jornadaId, ...valoresNovedad(n), usuarioId],
    ejecutor,
  );
  return r.insertId;
}

export async function actualizarNovedad(jornadaId: number, id: number, n: NovedadEntrada, ejecutor: Ejecutor) {
  const r = await ejecutar(
    `UPDATE novedades_bascula SET propietario = ?, cuarentena = ?, camionero_estado = ?, peso_camionero = ?, camionero_detalle = ?,
       peso_cbf = ?, cbf_detalle = ?, repesaje_estado = ?, repesaje = ?, repesaje_detalle = ?, num_animales = ?, observaciones = ?
     WHERE id = ? AND jornada_id = ?`,
    [...valoresNovedad(n), id, jornadaId],
    ejecutor,
  );
  return r.affectedRows === 1;
}

export async function buscarPropietarios(texto: string): Promise<string[]> {
  const filas = await consultar<RowDataPacket & { propietario: string }>(
    `SELECT propietario, COUNT(*) AS usos FROM novedades_bascula
     WHERE propietario LIKE ? GROUP BY propietario ORDER BY usos DESC, propietario LIMIT 15`,
    [`%${texto.toUpperCase()}%`],
  );
  return filas.map((f) => f.propietario);
}

// ---------------------------------------------------------------- Eliminación genérica
const TABLAS = { apartado: 'apartados', parada: 'paradas', novedad: 'novedades_bascula' } as const;

export async function eliminarDetalle(tipo: keyof typeof TABLAS, jornadaId: number, id: number, ejecutor: Ejecutor) {
  const r = await ejecutar(`DELETE FROM ${TABLAS[tipo]} WHERE id = ? AND jornada_id = ?`, [id, jornadaId], ejecutor);
  return r.affectedRows === 1;
}
