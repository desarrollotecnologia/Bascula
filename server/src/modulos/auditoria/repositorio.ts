import type { RowDataPacket } from 'mysql2/promise';
import type { CambioCampo, FiltroAuditoria, PaginaAuditoria, RegistroAuditoria } from '@corrales/shared';
import { consultar, ejecutar, type Ejecutor, pool } from '../../db/pool';

export type EntidadAuditada =
  | 'jornada'
  | 'cierre'
  | 'apartado'
  | 'tiempos'
  | 'parada'
  | 'novedad'
  | 'configuracion'
  | 'usuario'
  | 'rol'
  | 'sesion'
  | 'importacion'
  | 'reporte';

export interface Actor {
  id: number | null;
  ip?: string | null;
}

export interface EventoAuditoria {
  entidad: EntidadAuditada;
  entidadId: number | null;
  fecha?: string | null;
  accion: string;
  actor: Actor;
  /** Valores previo y nuevo: se guardan solo los campos que cambiaron. */
  antes?: object | null;
  despues?: object | null;
  detalle?: Record<string, unknown>;
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Lista campo a campo lo que cambió entre dos versiones de un registro. */
export function diferencias(antes: object | null | undefined, despues: object | null | undefined, ignorar: string[] = []): CambioCampo[] {
  const a = (antes ?? {}) as Record<string, unknown>;
  const d = (despues ?? {}) as Record<string, unknown>;
  const campos = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((c) => !ignorar.includes(c));
  return campos.filter((c) => !igual(a[c], d[c])).map((c) => ({ campo: c, antes: a[c] ?? null, despues: d[c] ?? null }));
}

const IGNORADOS = ['id', 'version', 'actualizadoEn', 'calculo', 'total'];

/** Registra el evento. Devuelve false (sin escribir) si es una actualización sin cambios reales. */
export async function registrarAuditoria(e: EventoAuditoria, ejecutor: Ejecutor): Promise<boolean> {
  const cambios = e.antes !== undefined || e.despues !== undefined ? diferencias(e.antes, e.despues, IGNORADOS) : [];
  if (e.accion === 'ACTUALIZAR' && e.antes && e.despues && cambios.length === 0) return false;
  const detalle = { ...(cambios.length ? { cambios } : {}), ...(e.detalle ?? {}) };
  await ejecutar(
    `INSERT INTO auditoria (entidad, entidad_id, fecha_jornada, accion, usuario_id, ip, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [e.entidad, e.entidadId, e.fecha ?? null, e.accion, e.actor.id, e.actor.ip ?? null, Object.keys(detalle).length ? JSON.stringify(detalle) : null],
    ejecutor,
  );
  return true;
}

interface FilaAuditoria extends RowDataPacket {
  id: number;
  creado_en: string;
  usuario: string | null;
  entidad: string;
  entidad_id: number | null;
  fecha_jornada: string | null;
  accion: string;
  ip: string | null;
  detalle: (Record<string, unknown> & { cambios?: CambioCampo[] }) | string | null;
}

const aRegistro = (f: FilaAuditoria): RegistroAuditoria => {
  const detalle: Record<string, unknown> & { cambios?: CambioCampo[] } = typeof f.detalle === 'string' ? JSON.parse(f.detalle) : (f.detalle ?? {});
  const { cambios = [], ...resto } = detalle;
  return {
    id: f.id,
    creadoEn: f.creado_en,
    usuario: f.usuario,
    entidad: f.entidad,
    entidadId: f.entidad_id,
    fechaJornada: f.fecha_jornada,
    accion: f.accion,
    ip: f.ip,
    cambios,
    detalle: Object.keys(resto).length ? resto : null,
  };
};

const SELECT = `SELECT a.id, a.creado_en, CONCAT(u.nombre, ' (', u.usuario, ')') AS usuario, a.entidad, a.entidad_id,
  a.fecha_jornada, a.accion, a.ip, a.detalle
  FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id`;

export const POR_PAGINA = 50;

export async function buscarAuditoria(f: FiltroAuditoria): Promise<PaginaAuditoria> {
  const condiciones = ['a.creado_en >= ?', 'a.creado_en < DATE_ADD(?, INTERVAL 1 DAY)'];
  const params: unknown[] = [f.desde, f.hasta];
  if (f.usuarioId) {
    condiciones.push('a.usuario_id = ?');
    params.push(f.usuarioId);
  }
  if (f.entidad) {
    condiciones.push('a.entidad = ?');
    params.push(f.entidad);
  }
  if (f.fechaJornada) {
    condiciones.push('a.fecha_jornada = ?');
    params.push(f.fechaJornada);
  }
  const donde = `WHERE ${condiciones.join(' AND ')}`;
  const [conteo] = await consultar<RowDataPacket & { total: number }>(`SELECT COUNT(*) AS total FROM auditoria a ${donde}`, params);
  const total = conteo?.total ?? 0;
  const filas = await consultar<FilaAuditoria>(`${SELECT} ${donde} ORDER BY a.id DESC LIMIT ? OFFSET ?`, [
    ...params,
    POR_PAGINA,
    (f.pagina - 1) * POR_PAGINA,
  ]);
  return { registros: filas.map(aRegistro), total: Number(total), pagina: f.pagina, porPagina: POR_PAGINA };
}

/** Historial de cambios de un día (para la vista de la jornada). */
export async function auditoriaDeFecha(fecha: string, ejecutor: Ejecutor = pool): Promise<RegistroAuditoria[]> {
  const filas = await consultar<FilaAuditoria>(`${SELECT} WHERE a.fecha_jornada = ? ORDER BY a.id DESC LIMIT 500`, [fecha], ejecutor);
  return filas.map(aRegistro);
}
