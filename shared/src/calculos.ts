import { TIPOS_PARADA, type TipoParada } from './catalogos';
import { dividir } from './indicadores';
import type { CierreDiario, FranjaHoraria, Incidencia, Parada, ResultadoValidacion, TiempoFranja } from './tipos';

const hayValor = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function pesadosLlegados(total: number | null, ficho: number | null): number | null {
  return hayValor(total) && hayValor(ficho) ? total - ficho : null;
}

export function rangoCodificacion(inicial: number | null, final: number | null): number | null {
  if (!hayValor(inicial) || !hayValor(final) || final < inicial) return null;
  return final - inicial + 1;
}

/** El consecutivo de pesaje se reinicia: el día del reinicio la codificación final es menor que la inicial. */
export function esReinicioConsecutivo(inicial: number | null, final: number | null): boolean {
  return hayValor(inicial) && hayValor(final) && final < inicial;
}

export function sugerirCodInicial(codFinalDiaAnterior: number | null): number | null {
  return hayValor(codFinalDiaAnterior) ? codFinalDiaAnterior + 1 : null;
}

/** Excel: MINUTOS DE NO PESAJE = SI(pesaje=""; ""; 60 − pesaje). Se generaliza a la duración real de la franja. */
export function minutosNoPesajeSugeridos(minutosPesaje: number | null, duracionFranja = 60): number | null {
  return hayValor(minutosPesaje) ? Math.max(duracionFranja - minutosPesaje, 0) : null;
}

export function totalMinutosFranja(t: Pick<TiempoFranja, 'minutosPesaje' | 'minutosNoPesaje'>): number | null {
  if (!hayValor(t.minutosPesaje) && !hayValor(t.minutosNoPesaje)) return null;
  return (t.minutosPesaje ?? 0) + (t.minutosNoPesaje ?? 0);
}

export interface ResumenTiempos {
  animalesDia: number;
  animalesPesados: number;
  minutosPesaje: number;
  minutosNoPesaje: number;
  minutosTotales: number;
  animalesPorMinuto: number | null;
  velocidadPorHora: number | null;
}

/** Excel: ANIMAL PESADO X MIN = pesados ÷ total minutos; VELOCIDAD PESAJE X HR = (pesados ÷ total minutos) × 60. */
export function resumenTiempos(filas: TiempoFranja[]): ResumenTiempos {
  const r = filas.reduce(
    (acc, f) => ({
      animalesDia: acc.animalesDia + (f.animalesDia ?? 0),
      animalesPesados: acc.animalesPesados + (f.animalesPesados ?? 0),
      minutosPesaje: acc.minutosPesaje + (f.minutosPesaje ?? 0),
      minutosNoPesaje: acc.minutosNoPesaje + (f.minutosNoPesaje ?? 0),
    }),
    { animalesDia: 0, animalesPesados: 0, minutosPesaje: 0, minutosNoPesaje: 0 },
  );
  const minutosTotales = r.minutosPesaje + r.minutosNoPesaje;
  const animalesPorMinuto = dividir(r.animalesPesados, minutosTotales);
  return {
    ...r,
    minutosTotales,
    animalesPorMinuto,
    velocidadPorHora: animalesPorMinuto === null ? null : animalesPorMinuto * 60,
  };
}

export function totalesParadas(paradas: Pick<Parada, 'tipo' | 'duracionMin'>[]): Record<TipoParada, number> {
  const base = Object.fromEntries(TIPOS_PARADA.map((t) => [t.codigo, 0])) as Record<TipoParada, number>;
  for (const p of paradas) base[p.tipo] += p.duracionMin;
  return base;
}

export const CAMPOS_OBLIGATORIOS_CIERRE: { campo: keyof CierreDiario; etiqueta: string }[] = [
  { campo: 'pesadosFicho', etiqueta: 'Pesados de ficho (noche)' },
  { campo: 'pesadosTotal', etiqueta: 'Total pesados en pie' },
  { campo: 'dineroCaja', etiqueta: 'Dinero en caja' },
  { campo: 'animalesMas24h', etiqueta: 'Animales con más de 24 h' },
  { campo: 'animalesMas48h', etiqueta: 'Animales con más de 48 h' },
  { campo: 'pesadosAutorizados', etiqueta: 'Animales pesados autorizados' },
  { campo: 'totalBeneficio', etiqueta: 'Total beneficio' },
  { campo: 'minutosCalibracion', etiqueta: 'Tiempo de verificación o calibración' },
];

export function codificacionObligatoria(c: Pick<CierreDiario, 'pesadosTotal'>): boolean {
  return hayValor(c.pesadosTotal) && c.pesadosTotal > 0;
}

export interface ContextoValidacion {
  cierre: CierreDiario;
  tiempos: TiempoFranja[];
  franjas: FranjaHoraria[];
  codFinalDiaAnterior: number | null;
  /** Campos que no existían en el formato del Excel del que se importó el día: no se exigen. */
  camposNoDisponibles?: readonly string[];
}

/**
 * Reglas del cierre. Los errores bloquean la confirmación; las advertencias (inconsistencias) exigen
 * una justificación escrita para confirmar.
 */
export function validarJornada({ cierre: c, tiempos, franjas, codFinalDiaAnterior, camposNoDisponibles = [] }: ContextoValidacion): ResultadoValidacion {
  const errores: Incidencia[] = [];
  const advertencias: Incidencia[] = [];

  for (const { campo, etiqueta } of CAMPOS_OBLIGATORIOS_CIERRE) {
    if (camposNoDisponibles.includes(campo)) continue;
    if (!hayValor(c[campo] as number | null)) errores.push({ campo, mensaje: `${etiqueta} es obligatorio.`, obligatorio: true });
  }
  if (codificacionObligatoria(c)) {
    if (!hayValor(c.codInicial)) {
      errores.push({ campo: 'codInicial', mensaje: 'La codificación inicial es obligatoria cuando hubo pesaje.', obligatorio: true });
    }
    if (!hayValor(c.codFinal)) {
      errores.push({ campo: 'codFinal', mensaje: 'La codificación final es obligatoria cuando hubo pesaje.', obligatorio: true });
    }
  }

  if (hayValor(c.pesadosTotal) && hayValor(c.pesadosFicho) && c.pesadosTotal < c.pesadosFicho) {
    errores.push({ campo: 'pesadosTotal', mensaje: 'El total en pie no puede ser menor que los pesados de ficho.' });
  }

  const porId = new Map(franjas.map((f) => [f.id, f]));
  for (const t of tiempos) {
    const f = porId.get(t.franjaId);
    if (!f) {
      errores.push({ campo: `tiempos.${t.franjaId}`, mensaje: `La franja ${t.franjaId} no existe en el catálogo de franjas horarias.` });
      continue;
    }
    const total = totalMinutosFranja(t);
    if (total !== null && total > f.duracionMin) {
      errores.push({
        campo: `tiempos.${t.franjaId}`,
        mensaje: `La franja ${f.horaInicio}-${f.horaFin} suma ${total} min y supera su duración de ${f.duracionMin} min.`,
      });
    }
    for (const [campo, etiqueta] of [
      ['minutosPesaje', 'minutos de pesaje'],
      ['minutosNoPesaje', 'minutos de no pesaje'],
    ] as const) {
      const v = t[campo];
      if (hayValor(v) && v > f.duracionMin) {
        errores.push({
          campo: `tiempos.${t.franjaId}`,
          mensaje: `La franja ${f.horaInicio}-${f.horaFin} registra ${v} ${etiqueta}, más que su duración (${f.duracionMin} min).`,
        });
      }
    }
  }

  if (esReinicioConsecutivo(c.codInicial, c.codFinal)) {
    advertencias.push({ campo: 'codFinal', mensaje: 'La codificación final es menor que la inicial: se asume reinicio del consecutivo.' });
  } else {
    const rango = rangoCodificacion(c.codInicial, c.codFinal);
    if (rango !== null && hayValor(c.pesadosTotal) && rango !== c.pesadosTotal) {
      advertencias.push({
        campo: 'codFinal',
        mensaje: `El rango de codificación (${rango}) no coincide con el total pesado en pie (${c.pesadosTotal}).`,
      });
    }
  }

  const sugerida = sugerirCodInicial(codFinalDiaAnterior);
  if (sugerida !== null && hayValor(c.codInicial) && c.codInicial !== sugerida) {
    advertencias.push({
      campo: 'codInicial',
      mensaje: `La codificación inicial esperada según el día anterior es ${sugerida}.`,
    });
  }

  return { errores, advertencias };
}
