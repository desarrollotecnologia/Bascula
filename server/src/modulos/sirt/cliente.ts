import { Pool } from 'pg';
import type { DatosSirtDia } from '@corrales/shared';
import { config } from '../../config';
import { HttpError } from '../../http/errores';

/** Puestos de trabajo de báscula en pie en SIRT (Puesto De Pesaje 1, 2 y 3, proceso 3 = Pesaje). */
const PROCESO_PESAJE = 3;
const PUESTOS_PESAJE_PIE = [3, 4, 100];

let poolSirt: Pool | null = null;

function obtenerPool(): Pool {
  if (!config.sirt.habilitado) {
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'La conexión con SIRT no está configurada en el servidor.');
  }
  if (!poolSirt) {
    poolSirt = new Pool({
      host: config.sirt.host,
      port: config.sirt.port,
      database: config.sirt.database,
      user: config.sirt.user,
      password: config.sirt.password,
      max: 5,
      connectionTimeoutMillis: 8_000,
      idleTimeoutMillis: 30_000,
    });
  }
  return poolSirt;
}

/**
 * Lotes de plan de faena del día en SIRT, listos para precargar Apartado de corrales (en cava).
 * La hora queda en `null` para que el operador la digite manualmente al finalizar el plan
 * (SIRT no registra la hora de cierre de `plan_faena`, solo el booleano `cerrado`).
 */
export async function consultarApartadosSirt(fecha: string): Promise<DatosSirtDia['apartados']> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{ id: number; total: number }>(
      `SELECT pf.id, COUNT(DISTINCT pfp.id_producto)::int AS total
       FROM trazabilidad_proceso.plan_faena pf
       JOIN trazabilidad_proceso.plan_faena_producto pfp ON pfp.id_plan_faena = pf.id
       WHERE pf.fecha_plan = $1::date
       GROUP BY pf.id
       HAVING COUNT(DISTINCT pfp.id_producto) > 0
       ORDER BY pf.id`,
      [fecha],
    );
    return rows.map((l) => ({
      hora: null,
      caliente: 0,
      cava: l.total,
      observacion: `Lote SIRT #${l.id}`,
    }));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar la base de datos SIRT. Verifique la conexión de red.');
  }
}

/** Consulta en solo lectura los datos operativos del día en SIRT (PostgreSQL). */
export async function consultarDiaSirt(fecha: string): Promise<DatosSirtDia> {
  const db = obtenerPool();
  try {
    const [pesaje, beneficio, franjas, apartados, permanencia] = await Promise.all([
      db.query<{
        pesados_total: number;
        pesados_ficho: number;
        cod_inicial: number | null;
        cod_final: number | null;
      }>(
        `SELECT
           COUNT(DISTINCT p.id_producto)::int AS pesados_total,
           COUNT(DISTINCT CASE WHEN iic.fecha_registro::date < $1::date THEN p.id_producto END)::int AS pesados_ficho,
           MIN(iic.secuencia)::int AS cod_inicial,
           MAX(iic.secuencia)::int AS cod_final
         FROM trazabilidad_proceso.proceso_parte_producto_peso p
         LEFT JOIN trazabilidad_proceso.informacion_ingreso_codigo iic ON iic.codigo = p.id_producto
         WHERE p.fecha_peso = $1::date
           AND p.id_proceso = $2
           AND p.id_puesto_trabajo = ANY($3::int[])`,
        [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
      ),
      db.query<{ total_beneficio: number }>(
        `SELECT COUNT(pfp.id_producto)::int AS total_beneficio
         FROM trazabilidad_proceso.plan_faena pf
         JOIN trazabilidad_proceso.plan_faena_producto pfp ON pfp.id_plan_faena = pf.id
         WHERE pf.fecha_plan = $1::date`,
        [fecha],
      ),
      db.query<{ hora: number; pesados: number; minutos: number }>(
        `SELECT EXTRACT(HOUR FROM p.hora_peso)::int AS hora,
                COUNT(DISTINCT p.id_producto)::int AS pesados,
                (ROUND(EXTRACT(EPOCH FROM (MAX(p.hora_peso) - MIN(p.hora_peso))) / 60) + 1)::int AS minutos
         FROM trazabilidad_proceso.proceso_parte_producto_peso p
         WHERE p.fecha_peso = $1::date
           AND p.id_proceso = $2
           AND p.id_puesto_trabajo = ANY($3::int[])
         GROUP BY 1
         ORDER BY 1`,
        [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
      ),
      consultarApartadosSirt(fecha),
      db.query<{ mas_24h: number; mas_48h: number }>(
        `WITH pesados AS (
           SELECT p.id_producto, MIN(p.fecha_peso + p.hora_peso) AS ts_peso
           FROM trazabilidad_proceso.proceso_parte_producto_peso p
           WHERE p.id_proceso = $2
             AND p.id_puesto_trabajo = ANY($3::int[])
             AND p.fecha_peso BETWEEN ($1::date - INTERVAL '30 days') AND $1::date
           GROUP BY p.id_producto
         ),
         planillados AS (
           SELECT DISTINCT pfp.id_producto
           FROM trazabilidad_proceso.plan_faena pf
           JOIN trazabilidad_proceso.plan_faena_producto pfp ON pfp.id_plan_faena = pf.id
           WHERE pf.fecha_plan <= $1::date
             AND pf.fecha_plan >= ($1::date - INTERVAL '35 days')
         ),
         base AS (
           SELECT
             EXTRACT(
               EPOCH FROM (
                 LEAST(NOW() AT TIME ZONE 'America/Bogota', $1::date + TIME '23:59:59')
                 - COALESCE(ic.fecha_ingreso_corral, iic.fecha_registro, pe.ts_peso)
               )
             ) / 3600.0 AS horas
           FROM pesados pe
           LEFT JOIN planillados pl ON pl.id_producto = pe.id_producto
           LEFT JOIN trazabilidad_proceso.informacion_ingreso_codigo iic ON iic.codigo = pe.id_producto
           LEFT JOIN trazabilidad_proceso.informacion_ingreso_corral ic ON ic.numero_informacion_ingreso = iic.numero_informacion_ingreso
           WHERE pl.id_producto IS NULL
         )
         SELECT
           COUNT(*) FILTER (WHERE horas >= 24 AND horas < 48)::int AS mas_24h,
           COUNT(*) FILTER (WHERE horas >= 48)::int AS mas_48h
         FROM base`,
        [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
      ),
    ]);

    const p = pesaje.rows[0];
    const totalPesados = p?.pesados_total ?? 0;
    const totalBen = beneficio.rows[0]?.total_beneficio ?? 0;
    const perm = permanencia.rows[0];

    const tiemposPorHora: Record<string, number> = {};
    const minutosPesajePorHora: Record<string, number> = {};
    for (const f of franjas.rows) {
      const clave = `${String(f.hora).padStart(2, '0')}:00`;
      tiemposPorHora[clave] = f.pesados;
      minutosPesajePorHora[clave] = Math.min(60, f.minutos);
    }

    return {
      fecha,
      cierre: {
        codInicial: totalPesados > 0 ? (p?.cod_inicial ?? null) : null,
        codFinal: totalPesados > 0 ? (p?.cod_final ?? null) : null,
        pesadosFicho: totalPesados > 0 ? (p?.pesados_ficho ?? 0) : null,
        pesadosTotal: totalPesados > 0 ? totalPesados : null,
        animalesMas24h: perm ? perm.mas_24h : null,
        animalesMas48h: perm ? perm.mas_48h : null,
        totalBeneficio: totalBen > 0 ? totalBen : null,
      },
      tiemposPorHora,
      minutosPesajePorHora,
      apartados,
    };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar la base de datos SIRT. Verifique la conexión de red.');
  }
}

/** Busca nombres de empresas en SIRT para autocompletar propietarios; si SIRT no responde, devuelve []. */
export async function buscarPropietariosSirt(termino: string): Promise<string[]> {
  if (!config.sirt.habilitado) return [];
  try {
    const db = obtenerPool();
    const limpio = termino.trim();
    const { rows } = await db.query<{ nombre: string }>(
      `SELECT DISTINCT TRIM(nombre) AS nombre
       FROM organizaciones.empresa
       WHERE nombre IS NOT NULL AND TRIM(nombre) <> ''
         AND ($1 = '' OR nombre ILIKE '%' || $1 || '%')
       ORDER BY 1
       LIMIT 25`,
      [limpio],
    );
    return rows.map((r) => r.nombre);
  } catch {
    return [];
  }
}
