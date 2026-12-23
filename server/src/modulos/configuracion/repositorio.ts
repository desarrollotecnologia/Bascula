import type { RowDataPacket } from 'mysql2/promise';
import { resolverConfiguracion, type ConfiguracionOperativa, type ValorParametro } from '@corrales/shared';
import { consultar, ejecutar, type Ejecutor, pool } from '../../db/pool';

interface FilaParametro extends RowDataPacket {
  clave: string;
  vigente_desde: string;
  valor: unknown;
  actualizado_por_nombre: string | null;
  actualizado_en: string;
}

/** mysql2 entrega las columnas JSON ya interpretadas; algunos servidores las devuelven como texto. */
const valorJson = (v: unknown) => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return v;
  }
};

async function filasHasta(hasta: string, ejecutor: Ejecutor): Promise<FilaParametro[]> {
  return consultar<FilaParametro>(
    `SELECT c.clave, c.vigente_desde, c.valor, u.nombre AS actualizado_por_nombre, c.actualizado_en
     FROM configuracion c LEFT JOIN usuarios u ON u.id = c.actualizado_por
     WHERE c.vigente_desde <= ? ORDER BY c.clave, c.vigente_desde`,
    [hasta],
    ejecutor,
  );
}

function resolverEn(filas: FilaParametro[], fecha: string): ConfiguracionOperativa {
  const valores: Record<string, unknown> = {};
  for (const f of filas) if (f.vigente_desde <= fecha) valores[f.clave] = valorJson(f.valor);
  return resolverConfiguracion(valores);
}

export async function configuracionVigente(fecha: string, ejecutor: Ejecutor = pool): Promise<ConfiguracionOperativa> {
  return resolverEn(await filasHasta(fecha, ejecutor), fecha);
}

/** Devuelve un resolvedor de configuración por fecha para un rango, con una sola consulta. */
export async function configuracionesHasta(hasta: string, ejecutor: Ejecutor = pool): Promise<(fecha: string) => ConfiguracionOperativa> {
  const filas = await filasHasta(hasta, ejecutor);
  const cache = new Map<string, ConfiguracionOperativa>();
  return (fecha) => {
    let c = cache.get(fecha);
    if (!c) cache.set(fecha, (c = resolverEn(filas, fecha)));
    return c;
  };
}

export async function historial(): Promise<ValorParametro[]> {
  const filas = await consultar<FilaParametro>(
    `SELECT c.clave, c.vigente_desde, c.valor, u.nombre AS actualizado_por_nombre, c.actualizado_en
     FROM configuracion c LEFT JOIN usuarios u ON u.id = c.actualizado_por
     ORDER BY c.clave, c.vigente_desde DESC`,
  );
  return filas.map((f) => ({
    clave: f.clave,
    valor: valorJson(f.valor),
    vigenteDesde: f.vigente_desde,
    actualizadoPor: f.actualizado_por_nombre,
    actualizadoEn: f.actualizado_en,
  }));
}

export async function guardarParametro(clave: string, valor: unknown, vigenteDesde: string, usuarioId: number, ejecutor: Ejecutor) {
  await ejecutar(
    `INSERT INTO configuracion (clave, vigente_desde, valor, actualizado_por) VALUES (?, ?, CAST(? AS JSON), ?)
     ON DUPLICATE KEY UPDATE valor = VALUES(valor), actualizado_por = VALUES(actualizado_por)`,
    [clave, vigenteDesde, JSON.stringify(valor), usuarioId],
    ejecutor,
  );
}

export async function eliminarParametro(clave: string, vigenteDesde: string, ejecutor: Ejecutor) {
  const r = await ejecutar('DELETE FROM configuracion WHERE clave = ? AND vigente_desde = ?', [clave, vigenteDesde], ejecutor);
  return r.affectedRows === 1;
}
