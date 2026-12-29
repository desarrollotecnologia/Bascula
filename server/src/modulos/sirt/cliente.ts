import { Pool } from 'pg';
import type { AnimalCorralSirt, AnimalPermanenciaSirt, CodigoLotePesajeSirt, ConsultaCorralesSirt, ConsultaLotesPesajeSirt, ConsultaPermanenciaSirt, DatosSirtDia, LotePesajeSirt, PesajePuestoSirt } from '@corrales/shared';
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
    // Sin este manejador, un corte de SIRT en una conexión libre tumba todo el servidor.
    poolSirt.on('error', (err) => {
      console.error('SIRT cerró una conexión inactiva:', err.message);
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

/**
 * Inventario actual de corrales en SIRT: reses con `corral_producto.estado = true`.
 * Muestra el propietario del ingreso y la empresa de la res, porque en SIRT pueden ser distintos.
 */
export async function consultarCorralesSirt(): Promise<ConsultaCorralesSirt> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{
      codigo: string;
      corral: string;
      nombre_corral: string;
      tipo_corral: string | null;
      propietario_ingreso: string | null;
      empresa_res: string | null;
      fecha_ingreso: string;
      hora_ingreso: string | null;
    }>(
      `WITH activos AS (
         SELECT cp.id_producto, cp.id_corral, cp.fecha_registro, cp.hora_registro
         FROM trazabilidad_proceso.corral_producto cp
         WHERE cp.estado = true
       ),
       empresa_res AS (
         SELECT DISTINCT ON (pe.id_producto) pe.id_producto, pe.id_empresa
         FROM trazabilidad_proceso.producto_empresa pe
         JOIN activos a ON a.id_producto = pe.id_producto
         WHERE COALESCE(pe.activo, true)
         ORDER BY pe.id_producto, pe.id DESC
       ),
       codigo AS (
         SELECT DISTINCT ON (iic.codigo) iic.codigo, iic.numero_informacion_ingreso
         FROM trazabilidad_proceso.informacion_ingreso_codigo iic
         JOIN activos a ON a.id_producto = iic.codigo
         ORDER BY iic.codigo, iic.id DESC
       )
       SELECT a.id_producto AS codigo,
              c.numeracion AS corral,
              c.identificacion AS nombre_corral,
              tc.nombre AS tipo_corral,
              NULLIF(TRIM(ep.nombre), '') AS propietario_ingreso,
              NULLIF(TRIM(e.nombre), '') AS empresa_res,
              a.fecha_registro::text AS fecha_ingreso,
              TO_CHAR(a.hora_registro, 'HH24:MI') AS hora_ingreso
       FROM activos a
       JOIN trazabilidad_proceso.corral c ON c.id = a.id_corral
       LEFT JOIN trazabilidad_proceso.tipo_corral tc ON tc.id = c.id_tipo_corral
       LEFT JOIN empresa_res pe ON pe.id_producto = a.id_producto
       LEFT JOIN organizaciones.empresa e ON e.id = pe.id_empresa
       LEFT JOIN codigo iic ON iic.codigo = a.id_producto
       LEFT JOIN trazabilidad_proceso.informacion_ingreso_detalle iid
         ON iid.numero_informacion_ingreso = iic.numero_informacion_ingreso
       LEFT JOIN organizaciones.empresa ep ON ep.id = iid.id_propietario
       ORDER BY NULLIF(regexp_replace(c.numeracion, '\\D', '', 'g'), '')::int NULLS LAST, c.identificacion, a.id_producto`,
    );
    const animales: AnimalCorralSirt[] = rows.map((r) => ({
      codigo: r.codigo,
      corral: r.corral,
      nombreCorral: r.nombre_corral,
      tipoCorral: r.tipo_corral,
      propietarioIngreso: r.propietario_ingreso,
      empresaRes: r.empresa_res,
      fechaIngreso: r.fecha_ingreso,
      horaIngreso: r.hora_ingreso,
    }));
    return { consultadoEn: new Date().toISOString(), animales };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar los corrales en SIRT. Verifique la conexión de red.');
  }
}

/**
 * Reses pesadas en pie que aún no están en un plan de faena y llevan 24 h o más.
 * Usa la misma regla de horas que el conteo del cierre diario.
 */
export async function consultarPermanenciaSirt(fecha: string): Promise<ConsultaPermanenciaSirt> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{
      codigo: string;
      horas: string;
      corral: string | null;
      nombre_corral: string | null;
      propietario_ingreso: string | null;
      empresa_res: string | null;
      ingreso: string | null;
    }>(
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
         SELECT DISTINCT ON (pe.id_producto)
                pe.id_producto,
                EXTRACT(
                  EPOCH FROM (
                    LEAST(NOW() AT TIME ZONE 'America/Bogota', $1::date + TIME '23:59:59')
                    - COALESCE(ic.fecha_ingreso_corral, iic.fecha_registro, pe.ts_peso)
                  )
                ) / 3600.0 AS horas,
                COALESCE(ic.fecha_ingreso_corral, iic.fecha_registro, pe.ts_peso) AS ingreso
         FROM pesados pe
         LEFT JOIN planillados pl ON pl.id_producto = pe.id_producto
         LEFT JOIN trazabilidad_proceso.informacion_ingreso_codigo iic ON iic.codigo = pe.id_producto
         LEFT JOIN trazabilidad_proceso.informacion_ingreso_corral ic
           ON ic.numero_informacion_ingreso = iic.numero_informacion_ingreso
         WHERE pl.id_producto IS NULL
         ORDER BY pe.id_producto
       ),
       filtrados AS (
         SELECT * FROM base WHERE horas >= 24
       ),
       empresa_res AS (
         SELECT DISTINCT ON (pe.id_producto) pe.id_producto, pe.id_empresa
         FROM trazabilidad_proceso.producto_empresa pe
         JOIN filtrados f ON f.id_producto = pe.id_producto
         WHERE COALESCE(pe.activo, true)
         ORDER BY pe.id_producto, pe.id DESC
       ),
       codigo AS (
         SELECT DISTINCT ON (iic.codigo) iic.codigo, iic.numero_informacion_ingreso
         FROM trazabilidad_proceso.informacion_ingreso_codigo iic
         JOIN filtrados f ON f.id_producto = iic.codigo
         ORDER BY iic.codigo, iic.id DESC
       ),
       corral_actual AS (
         SELECT DISTINCT ON (cp.id_producto) cp.id_producto, c.numeracion AS corral, c.identificacion AS nombre_corral
         FROM trazabilidad_proceso.corral_producto cp
         JOIN filtrados f ON f.id_producto = cp.id_producto
         JOIN trazabilidad_proceso.corral c ON c.id = cp.id_corral
         WHERE cp.estado = true
         ORDER BY cp.id_producto, cp.fecha_registro DESC, cp.hora_registro DESC
       )
       SELECT f.id_producto AS codigo,
              ROUND(f.horas::numeric, 1)::text AS horas,
              ca.corral,
              ca.nombre_corral,
              NULLIF(TRIM(ep.nombre), '') AS propietario_ingreso,
              NULLIF(TRIM(e.nombre), '') AS empresa_res,
              TO_CHAR(f.ingreso, 'YYYY-MM-DD HH24:MI') AS ingreso
       FROM filtrados f
       LEFT JOIN corral_actual ca ON ca.id_producto = f.id_producto
       LEFT JOIN empresa_res er ON er.id_producto = f.id_producto
       LEFT JOIN organizaciones.empresa e ON e.id = er.id_empresa
       LEFT JOIN codigo cod ON cod.codigo = f.id_producto
       LEFT JOIN trazabilidad_proceso.informacion_ingreso_detalle iid
         ON iid.numero_informacion_ingreso = cod.numero_informacion_ingreso
       LEFT JOIN organizaciones.empresa ep ON ep.id = iid.id_propietario
       ORDER BY f.horas DESC, f.id_producto`,
      [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
    );
    const animales: AnimalPermanenciaSirt[] = rows.map((r) => {
      const horas = Number(r.horas);
      return {
        codigo: r.codigo,
        horas,
        tramo: horas >= 48 ? '48' : '24',
        corral: r.corral,
        nombreCorral: r.nombre_corral,
        propietarioIngreso: r.propietario_ingreso,
        empresaRes: r.empresa_res,
        ingreso: r.ingreso,
      };
    });
    return { fecha, consultadoEn: new Date().toISOString(), animales };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar la permanencia en SIRT. Verifique la conexión de red.');
  }
}

/**
 * Lotes de ingreso de la fecha que aún tienen reses sin peso en pie.
 * El sexo sale de la ficha de ingreso, antes del pesaje. SIRT no guarda el hierro en estos lotes.
 */
export async function consultarLotesPesajeSirt(fecha: string): Promise<ConsultaLotesPesajeSirt> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{
      lote: number;
      propietario: string | null;
      hora_ingreso: string | null;
      animales: number;
      pesados: number;
      machos: number;
      hembras: number;
      machos_por_pesar: number;
      hembras_por_pesar: number;
      codigos: CodigoLotePesajeSirt[] | null;
    }>(
      `WITH lotes AS (
         SELECT iid.numero_informacion_ingreso,
                iid.lote,
                iid.hora_ingreso,
                iid.numero_animales_ingresados AS animales,
                iid.id_propietario
         FROM trazabilidad_proceso.informacion_ingreso_detalle iid
         WHERE iid.fecha_ingreso = $1::date
           AND iid.lote > 0
           AND iid.numero_animales_ingresados > 0
       ),
       pesados AS (
         SELECT p.numero_informacion_ingreso,
                COUNT(*) FILTER (WHERE p.peso_animal_pie IS NOT NULL)::int AS pesados
         FROM trazabilidad_proceso.producto p
         JOIN lotes l ON l.numero_informacion_ingreso = p.numero_informacion_ingreso
         GROUP BY p.numero_informacion_ingreso
       ),
       sexo AS (
         SELECT pii.numero_informacion_ingreso,
                COUNT(*) FILTER (WHERE vc.nombre = 'Macho')::int AS machos,
                COUNT(*) FILTER (WHERE vc.nombre = 'Hembra')::int AS hembras,
                COUNT(*) FILTER (WHERE vc.nombre = 'Macho' AND (pr.id IS NULL OR pr.peso_animal_pie IS NULL))::int AS machos_por_pesar,
                COUNT(*) FILTER (WHERE vc.nombre = 'Hembra' AND (pr.id IS NULL OR pr.peso_animal_pie IS NULL))::int AS hembras_por_pesar
         FROM trazabilidad_proceso.producto_informacion_ingreso pii
         JOIN lotes l ON l.numero_informacion_ingreso = pii.numero_informacion_ingreso
         LEFT JOIN trazabilidad_proceso.producto pr ON pr.id = pii.id_producto
         LEFT JOIN trazabilidad_proceso.producto_informacion_ingreso_valores_caracteristica piv
           ON piv.id_producto_informacion_ingreso = pii.id AND piv.id_caracteristica = 1
         LEFT JOIN trazabilidad_proceso.valor_caracteristica vc
           ON vc.id = piv.id_valor_caracteristica AND vc.id_caracteristica = 1
         GROUP BY pii.numero_informacion_ingreso
       )
       SELECT l.lote,
              NULLIF(TRIM(e.nombre), '') AS propietario,
              TO_CHAR(l.hora_ingreso::time, 'HH24:MI') AS hora_ingreso,
              l.animales,
              COALESCE(p.pesados, 0) AS pesados,
              COALESCE(s.machos, 0) AS machos,
              COALESCE(s.hembras, 0) AS hembras,
              COALESCE(s.machos_por_pesar, 0) AS machos_por_pesar,
              COALESCE(s.hembras_por_pesar, 0) AS hembras_por_pesar,
              COALESCE((
                SELECT json_agg(json_build_object(
                         'codigo', iic.codigo,
                         'disponible', iic.disponible,
                         'sexo', pr.sexo,
                         'peso', pr.peso_animal_pie,
                         'puesto', pesaje.puesto
                       ) ORDER BY iic.secuencia, iic.codigo)
                FROM trazabilidad_proceso.informacion_ingreso_codigo iic
                LEFT JOIN trazabilidad_proceso.producto pr ON pr.id = iic.codigo
                LEFT JOIN LATERAL (
                  SELECT NULLIF(TRIM(pt.nombre), '') AS puesto
                  FROM trazabilidad_proceso.proceso_parte_producto_peso pp
                  JOIN trazabilidad_proceso.puesto_trabajo pt ON pt.id = pp.id_puesto_trabajo
                  WHERE pp.id_producto = iic.codigo
                    AND pp.id_proceso = $2
                    AND pp.id_puesto_trabajo = ANY($3::int[])
                  ORDER BY pp.fecha_peso DESC, pp.hora_peso DESC
                  LIMIT 1
                ) pesaje ON true
                WHERE iic.numero_informacion_ingreso = l.numero_informacion_ingreso
              ), '[]'::json) AS codigos
       FROM lotes l
       LEFT JOIN pesados p ON p.numero_informacion_ingreso = l.numero_informacion_ingreso
       LEFT JOIN sexo s ON s.numero_informacion_ingreso = l.numero_informacion_ingreso
       LEFT JOIN organizaciones.empresa e ON e.id = l.id_propietario
       WHERE COALESCE(p.pesados, 0) < l.animales
       ORDER BY l.hora_ingreso NULLS LAST, l.lote`,
      [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
    );
    const lotes: LotePesajeSirt[] = rows.map((r) => ({
      lote: r.lote,
      propietario: r.propietario,
      horaIngreso: r.hora_ingreso,
      animales: r.animales,
      pesados: r.pesados,
      machos: r.machos,
      hembras: r.hembras,
      machosPorPesar: r.machos_por_pesar,
      hembrasPorPesar: r.hembras_por_pesar,
      codigos: (r.codigos ?? []).map((c) => ({
        codigo: c.codigo,
        disponible: c.disponible,
        sexo: c.sexo ?? null,
        peso: c.peso === null || c.peso === undefined ? null : Number(c.peso),
        puesto: c.puesto?.trim() || null,
      })),
    }));
    return { fecha, consultadoEn: new Date().toISOString(), lotes };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar los lotes por pesar en SIRT. Verifique la conexión de red.');
  }
}

/** Nombres de los puestos de pesaje en pie, en el orden Puesto De Pesaje 1, 2 y 3. */
export async function consultarPuestosPesajePieSirt(): Promise<string[]> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{ id: number; nombre: string | null }>(
      `SELECT id, NULLIF(TRIM(nombre), '') AS nombre
       FROM trazabilidad_proceso.puesto_trabajo
       WHERE id = ANY($1::int[])`,
      [PUESTOS_PESAJE_PIE],
    );
    const porId = new Map(rows.map((r) => [r.id, r.nombre]));
    return PUESTOS_PESAJE_PIE.map((id) => porId.get(id)?.trim() || `Puesto ${id}`);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar los puestos de báscula en SIRT. Verifique la conexión de red.');
  }
}

/** Pesajes en pie de la fecha, con el puesto que registró cada peso. Un código queda con su último pesaje del día. */
export async function consultarPesajesPuestoSirt(fecha: string): Promise<PesajePuestoSirt[]> {
  const db = obtenerPool();
  try {
    const { rows } = await db.query<{
      codigo: string;
      lote: number | null;
      peso: string | null;
      hora: string | null;
      puesto: string | null;
    }>(
      `SELECT DISTINCT ON (p.id_producto)
              p.id_producto::text AS codigo,
              iid.lote,
              p.peso::text AS peso,
              TO_CHAR(p.hora_peso::time, 'HH24:MI') AS hora,
              NULLIF(TRIM(pt.nombre), '') AS puesto
       FROM trazabilidad_proceso.proceso_parte_producto_peso p
       JOIN trazabilidad_proceso.puesto_trabajo pt ON pt.id = p.id_puesto_trabajo
       LEFT JOIN trazabilidad_proceso.informacion_ingreso_codigo iic ON iic.codigo = p.id_producto
       LEFT JOIN trazabilidad_proceso.informacion_ingreso_detalle iid ON iid.numero_informacion_ingreso = iic.numero_informacion_ingreso
       WHERE p.fecha_peso = $1::date
         AND p.id_proceso = $2
         AND p.id_puesto_trabajo = ANY($3::int[])
       ORDER BY p.id_producto, p.hora_peso DESC`,
      [fecha, PROCESO_PESAJE, PUESTOS_PESAJE_PIE],
    );
    return rows
      .map((r) => ({
        codigo: r.codigo,
        lote: r.lote,
        peso: r.peso === null ? null : Number(r.peso),
        hora: r.hora,
        puesto: r.puesto,
      }))
      .sort((a, b) => (b.hora ?? '').localeCompare(a.hora ?? '') || a.codigo.localeCompare(b.codigo));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'No se pudo consultar el puesto de báscula en SIRT. Verifique la conexión de red.');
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
