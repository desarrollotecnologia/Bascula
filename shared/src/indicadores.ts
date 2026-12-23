import { TIPOS_PARADA, type EstadoJornada, type TipoParada } from './catalogos';
import type { ConfiguracionOperativa } from './configuracion';
import type { CalculoNovedad } from './novedades';
import type { Apartado, CierreDiario, FranjaHoraria, Incidencia, Parada, TiempoFranja } from './tipos';

/** CALCULADO: hay datos suficientes. PENDIENTE: faltan registros. NO_APLICA: la fórmula no tiene sentido (p. ej. división entre cero). */
export type EstadoIndicador = 'CALCULADO' | 'PENDIENTE' | 'NO_APLICA';

export interface Indicador {
  valor: number | null;
  estado: EstadoIndicador;
  nota?: string;
}

const calculado = (valor: number, nota?: string): Indicador => ({ valor, estado: 'CALCULADO', ...(nota ? { nota } : {}) });
const pendiente = (nota: string): Indicador => ({ valor: null, estado: 'PENDIENTE', nota });
const noAplica = (nota: string): Indicador => ({ valor: null, estado: 'NO_APLICA', nota });

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** División protegida: null si el divisor es cero, negativo o no es un número. */
export function dividir(numerador: number | null | undefined, divisor: number | null | undefined): number | null {
  if (!esNumero(numerador) || !esNumero(divisor) || divisor <= 0) return null;
  return numerador / divisor;
}

const porcentaje = (numerador: number | null | undefined, divisor: number | null | undefined) => {
  const r = dividir(numerador, divisor);
  return r === null ? null : r * 100;
};

const sumar = (valores: (number | null | undefined)[]) => valores.reduce<number>((a, v) => a + (esNumero(v) ? v : 0), 0);

// ---------------------------------------------------------------------------
// Franjas
// ---------------------------------------------------------------------------

/** PENDIENTE: la franja no tiene registro. CERO: registrada sin actividad. REGISTRADA: con actividad. */
export type EstadoFranja = 'PENDIENTE' | 'CERO' | 'REGISTRADA';

export interface IndicadorFranja {
  franjaId: number;
  etiqueta: string;
  duracionMin: number;
  estado: EstadoFranja;
  animalesPesados: number | null;
  minutosPesaje: number | null;
  minutosNoPesaje: number | null;
  minutosTotal: number | null;
  velocidadHora: number | null;
  cumplimientoPct: number | null;
}

export function estadoFranja(t: TiempoFranja | undefined): EstadoFranja {
  if (!t) return 'PENDIENTE';
  const valores = [t.animalesDia, t.animalesPesados, t.minutosPesaje, t.minutosNoPesaje];
  if (valores.every((v) => v === null) && !t.observaciones) return 'PENDIENTE';
  return valores.some((v) => esNumero(v) && v > 0) ? 'REGISTRADA' : 'CERO';
}

/** Meta de animales para una franja: meta por hora proporcional a la duración de la franja. */
export function metaFranja(metaAnimalesHora: number | null, duracionMin: number): number | null {
  return esNumero(metaAnimalesHora) && duracionMin > 0 ? (metaAnimalesHora * duracionMin) / 60 : null;
}

export function indicadoresFranjas(
  franjas: FranjaHoraria[],
  tiempos: TiempoFranja[],
  config: Pick<ConfiguracionOperativa, 'metaAnimalesHora'>,
): IndicadorFranja[] {
  const porFranja = new Map(tiempos.map((t) => [t.franjaId, t]));
  return franjas.map((f) => {
    const t = porFranja.get(f.id);
    const estado = estadoFranja(t);
    const minutosTotal =
      t && (esNumero(t.minutosPesaje) || esNumero(t.minutosNoPesaje)) ? sumar([t.minutosPesaje, t.minutosNoPesaje]) : null;
    const pesados = t?.animalesPesados ?? null;
    const porMinuto = dividir(pesados, minutosTotal);
    return {
      franjaId: f.id,
      etiqueta: `${f.horaInicio}-${f.horaFin}`,
      duracionMin: f.duracionMin,
      estado,
      animalesPesados: pesados,
      minutosPesaje: t?.minutosPesaje ?? null,
      minutosNoPesaje: t?.minutosNoPesaje ?? null,
      minutosTotal,
      velocidadHora: porMinuto === null ? null : porMinuto * 60,
      cumplimientoPct: estado === 'PENDIENTE' ? null : porcentaje(pesados, metaFranja(config.metaAnimalesHora, f.duracionMin)),
    };
  });
}

// ---------------------------------------------------------------------------
// Día
// ---------------------------------------------------------------------------

export interface ResumenNovedadesDia {
  registros: number;
  calculadas: number;
  pendientes: number;
  sinComparacion: number;
  fueraDeLimite: number;
  diferenciaKgTotal: number | null;
  animales: number;
}

export interface IndicadoresDia {
  animalesPesados: Indicador;
  animalesPesadosFranjas: Indicador;
  pesadosLlegados: Indicador;
  animalesCaliente: Indicador;
  animalesCava: Indicador;
  animalesApartados: Indicador;
  minutosPesaje: Indicador;
  minutosNoPesaje: Indicador;
  minutosOperativos: Indicador;
  animalesPorMinuto: Indicador;
  velocidadHora: Indicador;
  operatividadPct: Indicador;
  cumplimientoPct: Indicador;
  minutosParadas: Indicador;
  paradasPorTipo: Record<TipoParada, number>;
  dineroCaja: Indicador;
  franjas: IndicadorFranja[];
  novedades: ResumenNovedadesDia;
  inconsistencias: Incidencia[];
}

export interface EntradaIndicadoresDia {
  cierre: CierreDiario | null;
  estado: EstadoJornada | null;
  apartados: Pick<Apartado, 'caliente' | 'cava'>[];
  tiempos: TiempoFranja[];
  franjas: FranjaHoraria[];
  paradas: Pick<Parada, 'tipo' | 'duracionMin'>[];
  novedades: Pick<CalculoNovedad, 'estado' | 'diferenciaKg' | 'fueraDeLimite'>[];
  numAnimalesNovedades?: number;
  config: ConfiguracionOperativa;
}

export function calcularOperatividad(
  modo: ConfiguracionOperativa['modoOperatividad'],
  minutosPesaje: number,
  minutosOperativos: number,
  minutosParadas: number,
): number | null {
  if (minutosOperativos <= 0) return null;
  if (modo === 'PESAJE_SOBRE_TOTAL') return porcentaje(minutosPesaje, minutosOperativos);
  return porcentaje(Math.max(minutosOperativos - minutosParadas, 0), minutosOperativos);
}

export function calcularIndicadoresDia(e: EntradaIndicadoresDia): IndicadoresDia {
  const { cierre: c, config } = e;
  const cerrada = e.estado === 'CERRADO';
  const inconsistencias: Incidencia[] = [];

  // Pesaje (cierre)
  const animalesPesados = esNumero(c?.pesadosTotal) ? calculado(c.pesadosTotal) : pendiente('Falta el total pesados en pie del cierre.');
  const pesadosLlegados =
    esNumero(c?.pesadosTotal) && esNumero(c?.pesadosFicho)
      ? calculado(c.pesadosTotal - c.pesadosFicho)
      : pendiente('Se calcula con el total en pie y los pesados de ficho.');

  // Apartado: sin registros es «pendiente» mientras la jornada esté abierta; al cerrar, cero.
  const hayApartados = e.apartados.length > 0;
  const apartado = (valor: number) =>
    hayApartados || cerrada ? calculado(valor) : pendiente('Aún no hay registros de apartado.');
  const caliente = sumar(e.apartados.map((a) => a.caliente));
  const cava = sumar(e.apartados.map((a) => a.cava));

  // Tiempos
  const franjas = indicadoresFranjas(e.franjas, e.tiempos, config);
  const conRegistro = franjas.filter((f) => f.estado !== 'PENDIENTE');
  const hayTiempos = conRegistro.length > 0;
  const minPesaje = sumar(conRegistro.map((f) => f.minutosPesaje));
  const minNoPesaje = sumar(conRegistro.map((f) => f.minutosNoPesaje));
  const minOperativos = minPesaje + minNoPesaje;
  const pesadosFranjas = sumar(conRegistro.map((f) => f.animalesPesados));
  const sinTiempos = 'Aún no hay franjas registradas en el control de tiempos.';
  const tiempo = (v: number) => (hayTiempos ? calculado(v) : pendiente(sinTiempos));

  const porMinuto = dividir(pesadosFranjas, minOperativos);
  const animalesPorMinuto = !hayTiempos
    ? pendiente(sinTiempos)
    : porMinuto === null
      ? noAplica('El tiempo total operativo es 0 minutos.')
      : calculado(porMinuto);
  const velocidadHora =
    animalesPorMinuto.estado === 'CALCULADO' ? calculado(animalesPorMinuto.valor! * 60) : { ...animalesPorMinuto };

  // Paradas
  const paradasPorTipo = Object.fromEntries(TIPOS_PARADA.map((t) => [t.codigo, 0])) as Record<TipoParada, number>;
  for (const p of e.paradas) paradasPorTipo[p.tipo] += p.duracionMin;
  const totalParadas = sumar(Object.values(paradasPorTipo));
  const minutosParadas = calculado(totalParadas, e.paradas.length === 0 ? 'Sin paradas registradas.' : undefined);

  // Operatividad
  const operatividad = calcularOperatividad(config.modoOperatividad, minPesaje, minOperativos, totalParadas);
  const operatividadPct = !hayTiempos
    ? pendiente(sinTiempos)
    : operatividad === null
      ? noAplica('El tiempo total operativo es 0 minutos.')
      : calculado(operatividad);

  // Cumplimiento
  let cumplimientoPct: Indicador;
  if (config.modoCumplimiento === 'META_DIARIA') {
    if (!esNumero(config.metaAnimalesDia)) cumplimientoPct = noAplica('Configure la meta diaria de animales.');
    else if (animalesPesados.estado !== 'CALCULADO') cumplimientoPct = pendiente('Falta el total pesados en pie.');
    else cumplimientoPct = calculado(porcentaje(animalesPesados.valor, config.metaAnimalesDia)!);
  } else if (!esNumero(config.metaAnimalesHora)) {
    cumplimientoPct = noAplica('Configure la meta de pesaje por hora.');
  } else if (!hayTiempos) {
    cumplimientoPct = pendiente(sinTiempos);
  } else if (config.modoCumplimiento === 'VELOCIDAD_SOBRE_META') {
    cumplimientoPct =
      velocidadHora.estado === 'CALCULADO'
        ? calculado(porcentaje(velocidadHora.valor, config.metaAnimalesHora)!)
        : noAplica('Sin tiempo operativo no hay velocidad de pesaje.');
  } else {
    const conPesaje = conRegistro.filter((f) => esNumero(f.minutosPesaje) && f.minutosPesaje > 0 && f.cumplimientoPct !== null);
    cumplimientoPct = conPesaje.length
      ? calculado(sumar(conPesaje.map((f) => f.cumplimientoPct)) / conPesaje.length)
      : noAplica('Ninguna franja tiene minutos de pesaje.');
  }

  // Dinero
  const dineroCaja = esNumero(c?.dineroCaja) ? calculado(c.dineroCaja) : pendiente('Falta el dinero en caja del cierre.');

  // Novedades
  const novedades: ResumenNovedadesDia = {
    registros: e.novedades.length,
    calculadas: e.novedades.filter((n) => n.estado === 'CALCULADA').length,
    pendientes: e.novedades.filter((n) => n.estado === 'PENDIENTE').length,
    sinComparacion: e.novedades.filter((n) => n.estado === 'SIN_COMPARACION').length,
    fueraDeLimite: e.novedades.filter((n) => n.fueraDeLimite).length,
    diferenciaKgTotal: e.novedades.some((n) => n.diferenciaKg !== null) ? sumar(e.novedades.map((n) => n.diferenciaKg)) : null,
    animales: e.numAnimalesNovedades ?? 0,
  };

  // Inconsistencias (no bloquean el cierre; la franja que supera su duración es un error de validarJornada)
  for (const f of franjas) {
    if (f.estado === 'PENDIENTE') continue;
    if (esNumero(f.animalesPesados) && f.animalesPesados > 0 && !(esNumero(f.minutosPesaje) && f.minutosPesaje > 0)) {
      inconsistencias.push({
        campo: `tiempos.${f.franjaId}`,
        mensaje: `La franja ${f.etiqueta} registra ${f.animalesPesados} animales pesados sin minutos de pesaje.`,
      });
    }
    if (esNumero(f.minutosPesaje) && f.minutosPesaje > 0 && f.animalesPesados === null) {
      inconsistencias.push({
        campo: `tiempos.${f.franjaId}`,
        mensaje: `La franja ${f.etiqueta} tiene minutos de pesaje pero no registra animales pesados.`,
      });
    }
  }
  if (hayTiempos && animalesPesados.estado === 'CALCULADO' && pesadosFranjas !== animalesPesados.valor) {
    inconsistencias.push({
      campo: 'pesadosTotal',
      mensaje: `El control de tiempos suma ${pesadosFranjas} animales pesados y el cierre registra ${animalesPesados.valor}.`,
    });
  }
  if (hayTiempos && totalParadas > minNoPesaje + (c?.minutosCalibracion ?? 0)) {
    inconsistencias.push({
      campo: 'paradas',
      mensaje: `Las paradas suman ${totalParadas} min y el tiempo de no pesaje más la calibración suman ${minNoPesaje + (c?.minutosCalibracion ?? 0)} min.`,
    });
  }
  if (novedades.pendientes > 0) {
    inconsistencias.push({
      campo: 'novedades',
      mensaje: `${novedades.pendientes} seguimiento(s) de báscula sin peso de comparación: registre el peso o márquelo como ND / NO.`,
    });
  }
  if (novedades.fueraDeLimite > 0) {
    inconsistencias.push({ campo: 'novedades', mensaje: `${novedades.fueraDeLimite} seguimiento(s) de báscula superan el límite de diferencia configurado.` });
  }
  if (esNumero(config.metaOperatividadPct) && operatividadPct.estado === 'CALCULADO' && operatividadPct.valor! < config.metaOperatividadPct) {
    inconsistencias.push({
      campo: 'operatividad',
      mensaje: `La operatividad (${operatividadPct.valor!.toFixed(1)} %) está por debajo de la meta (${config.metaOperatividadPct} %).`,
    });
  }

  return {
    animalesPesados,
    animalesPesadosFranjas: tiempo(pesadosFranjas),
    pesadosLlegados,
    animalesCaliente: apartado(caliente),
    animalesCava: apartado(cava),
    animalesApartados: apartado(caliente + cava),
    minutosPesaje: tiempo(minPesaje),
    minutosNoPesaje: tiempo(minNoPesaje),
    minutosOperativos: tiempo(minOperativos),
    animalesPorMinuto,
    velocidadHora,
    operatividadPct,
    cumplimientoPct,
    minutosParadas,
    paradasPorTipo,
    dineroCaja,
    franjas,
    novedades,
    inconsistencias,
  };
}

// ---------------------------------------------------------------------------
// Periodo (rango de fechas, mes o año)
// ---------------------------------------------------------------------------

export interface DiaConsolidado {
  fecha: string;
  estado: EstadoJornada | null;
  cierre: CierreDiario | null;
  indicadores: IndicadoresDia;
}

export interface TotalesMes {
  animalesPesados: number;
  animalesPesadosFranjas: number;
  pesadosFicho: number;
  pesadosLlegados: number;
  animalesCaliente: number;
  animalesCava: number;
  animalesApartados: number;
  minutosPesaje: number;
  minutosNoPesaje: number;
  minutosOperativos: number;
  minutosParadas: number;
  paradasPorTipo: Record<TipoParada, number>;
  dineroCaja: number;
  totalBeneficio: number;
  pesadosAutorizados: number;
  animalesMas24h: number;
  animalesMas48h: number;
  cambiosPesos: number;
  minutosCalibracion: number;
  novedades: number;
  novedadesFueraDeLimite: number;
  diferenciaKgNovedades: number;
}

/** Acumulado de una franja horaria en el periodo (comportamiento del pesaje por hora). */
export interface FranjaPeriodo {
  etiqueta: string;
  animalesPesados: number;
  minutosPesaje: number;
  minutosNoPesaje: number;
  /** Días con la franja registrada. */
  dias: number;
  velocidadHora: number | null;
}

export interface ConsolidadoPeriodo {
  desde: string;
  hasta: string;
  diasDelPeriodo: number;
  diasConRegistro: number;
  diasCerrados: number;
  diasAbiertos: string[];
  diasSinRegistro: string[];
  totales: TotalesMes;
  animalesPorMinuto: Indicador;
  velocidadHora: Indicador;
  operatividadPct: Indicador;
  cumplimientoPct: Indicador;
  porFranja: FranjaPeriodo[];
  dias: DiaConsolidado[];
  inconsistencias: Incidencia[];
  /** Configuración con la que se calcularon los porcentajes del periodo. */
  configuracion: ConfiguracionOperativa;
}

export interface ConsolidadoMes extends ConsolidadoPeriodo {
  mes: string;
  diasDelMes: number;
}

const valor = (i: Indicador) => (i.estado === 'CALCULADO' ? i.valor : null);

/** Días AAAA-MM-DD del mes, sin depender de la zona horaria. */
export function diasDelMes(mes: string): string[] {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
}

/** Días AAAA-MM-DD entre dos fechas (inclusive), sin depender de la zona horaria. */
export function diasEntre(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${desde}T00:00:00Z`);
  const fin = new Date(`${hasta}T00:00:00Z`);
  while (d <= fin && dias.length < 4000) {
    dias.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}

/**
 * Consolida un periodo a partir de los días. Los totales suman todos los días del periodo (el Excel omitía el día 31
 * en algunas filas) y los porcentajes se recalculan con los totales, no promediando porcentajes diarios.
 */
export function consolidarPeriodo(
  desde: string,
  hasta: string,
  dias: DiaConsolidado[],
  config: ConfiguracionOperativa,
  hoy: string,
): ConsolidadoPeriodo {
  const fechas = diasEntre(desde, hasta);
  const unMes = desde.slice(0, 7) === hasta.slice(0, 7);
  const dia = (f: string) => (unMes ? f.slice(8) : `${f.slice(8)}/${f.slice(5, 7)}`);
  const lista = (fs: string[]) => (fs.length > 15 ? `${fs.slice(0, 15).map(dia).join(', ')} y ${fs.length - 15} más` : fs.map(dia).join(', '));
  const porFecha = new Map(dias.map((d) => [d.fecha, d]));
  const registrados = fechas.map((f) => porFecha.get(f)).filter((d): d is DiaConsolidado => !!d && d.estado !== null);
  const c = (d: DiaConsolidado) => d.cierre;

  const paradasPorTipo = Object.fromEntries(TIPOS_PARADA.map((t) => [t.codigo, 0])) as Record<TipoParada, number>;
  for (const d of registrados) for (const t of TIPOS_PARADA) paradasPorTipo[t.codigo] += d.indicadores.paradasPorTipo[t.codigo];

  const suma = (f: (d: DiaConsolidado) => number | null | undefined) => sumar(registrados.map(f));
  const totales: TotalesMes = {
    animalesPesados: suma((d) => c(d)?.pesadosTotal),
    animalesPesadosFranjas: suma((d) => valor(d.indicadores.animalesPesadosFranjas)),
    pesadosFicho: suma((d) => c(d)?.pesadosFicho),
    pesadosLlegados: suma((d) => valor(d.indicadores.pesadosLlegados)),
    animalesCaliente: suma((d) => valor(d.indicadores.animalesCaliente)),
    animalesCava: suma((d) => valor(d.indicadores.animalesCava)),
    animalesApartados: suma((d) => valor(d.indicadores.animalesApartados)),
    minutosPesaje: suma((d) => valor(d.indicadores.minutosPesaje)),
    minutosNoPesaje: suma((d) => valor(d.indicadores.minutosNoPesaje)),
    minutosOperativos: suma((d) => valor(d.indicadores.minutosOperativos)),
    minutosParadas: suma((d) => valor(d.indicadores.minutosParadas)),
    paradasPorTipo,
    dineroCaja: suma((d) => c(d)?.dineroCaja),
    totalBeneficio: suma((d) => c(d)?.totalBeneficio),
    pesadosAutorizados: suma((d) => c(d)?.pesadosAutorizados),
    animalesMas24h: suma((d) => c(d)?.animalesMas24h),
    animalesMas48h: suma((d) => c(d)?.animalesMas48h),
    cambiosPesos: suma((d) => c(d)?.cambiosPesos),
    minutosCalibracion: suma((d) => c(d)?.minutosCalibracion),
    novedades: suma((d) => d.indicadores.novedades.registros),
    novedadesFueraDeLimite: suma((d) => d.indicadores.novedades.fueraDeLimite),
    diferenciaKgNovedades: suma((d) => d.indicadores.novedades.diferenciaKgTotal),
  };

  const hayTiempos = registrados.some((d) => d.indicadores.minutosOperativos.estado === 'CALCULADO');
  const sinTiempos = 'No hay control de tiempos registrado en el periodo.';
  const porMinuto = dividir(totales.animalesPesadosFranjas, totales.minutosOperativos);
  const animalesPorMinuto = !hayTiempos ? pendiente(sinTiempos) : porMinuto === null ? noAplica('Tiempo operativo de 0 minutos.') : calculado(porMinuto);
  const velocidadHora = porMinuto === null ? { ...animalesPorMinuto } : calculado(porMinuto * 60);

  const op = calcularOperatividad(config.modoOperatividad, totales.minutosPesaje, totales.minutosOperativos, totales.minutosParadas);
  const operatividadPct = !hayTiempos ? pendiente(sinTiempos) : op === null ? noAplica('Tiempo operativo de 0 minutos.') : calculado(op);

  let cumplimientoPct: Indicador;
  if (config.modoCumplimiento === 'META_DIARIA') {
    const diasConPesaje = registrados.filter((d) => (c(d)?.pesadosTotal ?? 0) > 0).length;
    cumplimientoPct = !esNumero(config.metaAnimalesDia)
      ? noAplica('Configure la meta diaria de animales.')
      : diasConPesaje === 0
        ? pendiente('No hay días con pesaje.')
        : calculado(porcentaje(totales.animalesPesados, config.metaAnimalesDia * diasConPesaje)!);
  } else if (!esNumero(config.metaAnimalesHora)) {
    cumplimientoPct = noAplica('Configure la meta de pesaje por hora.');
  } else if (config.modoCumplimiento === 'VELOCIDAD_SOBRE_META') {
    cumplimientoPct = velocidadHora.estado === 'CALCULADO' ? calculado(porcentaje(velocidadHora.valor, config.metaAnimalesHora)!) : { ...velocidadHora };
  } else {
    const pct = registrados
      .flatMap((d) => d.indicadores.franjas)
      .filter((f) => esNumero(f.minutosPesaje) && f.minutosPesaje > 0 && f.cumplimientoPct !== null)
      .map((f) => f.cumplimientoPct!);
    cumplimientoPct = pct.length ? calculado(sumar(pct) / pct.length) : pendiente(sinTiempos);
  }

  const franjas = new Map<string, FranjaPeriodo>();
  for (const d of registrados) {
    for (const f of d.indicadores.franjas) {
      const a = franjas.get(f.etiqueta) ?? { etiqueta: f.etiqueta, animalesPesados: 0, minutosPesaje: 0, minutosNoPesaje: 0, dias: 0, velocidadHora: null };
      if (f.estado !== 'PENDIENTE') {
        a.animalesPesados += f.animalesPesados ?? 0;
        a.minutosPesaje += f.minutosPesaje ?? 0;
        a.minutosNoPesaje += f.minutosNoPesaje ?? 0;
        a.dias += 1;
      }
      franjas.set(f.etiqueta, a);
    }
  }
  const porFranja = [...franjas.values()]
    .map((f) => {
      const v = dividir(f.animalesPesados, f.minutosPesaje + f.minutosNoPesaje);
      return { ...f, velocidadHora: v === null ? null : v * 60 };
    })
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta));

  const diasSinRegistro = fechas.filter((f) => f <= hoy && !porFecha.get(f)?.estado);
  const diasAbiertos = registrados.filter((d) => d.estado === 'BORRADOR').map((d) => d.fecha);

  const inconsistencias: Incidencia[] = [];
  if (diasSinRegistro.length) {
    inconsistencias.push({ campo: 'dias', mensaje: `${diasSinRegistro.length} día(s) sin registro: ${lista(diasSinRegistro)}.` });
  }
  if (diasAbiertos.length) {
    inconsistencias.push({
      campo: 'dias',
      mensaje: `${diasAbiertos.length} día(s) sin cierre confirmado (el consolidado es provisional): ${lista(diasAbiertos)}.`,
    });
  }
  // Continuidad del consecutivo de pesaje entre días registrados consecutivos.
  for (let i = 1; i < registrados.length; i++) {
    const ant = registrados[i - 1]!;
    const act = registrados[i]!;
    const fin = c(ant)?.codFinal;
    const ini = c(act)?.codInicial;
    if (esNumero(fin) && esNumero(ini) && ini !== fin + 1 && ini > fin) {
      inconsistencias.push({
        campo: `codificacion.${act.fecha}`,
        mensaje: `Salto de codificación: el ${dia(ant.fecha)} terminó en ${fin} y el ${dia(act.fecha)} inició en ${ini}.`,
      });
    }
  }
  for (const d of registrados) {
    const n = d.indicadores.inconsistencias.length;
    if (n) inconsistencias.push({ campo: `dia.${d.fecha}`, mensaje: `El día ${dia(d.fecha)} tiene ${n} inconsistencia(s) por revisar.` });
  }

  return {
    desde,
    hasta,
    diasDelPeriodo: fechas.length,
    diasConRegistro: registrados.length,
    diasCerrados: registrados.filter((d) => d.estado === 'CERRADO').length,
    diasAbiertos,
    diasSinRegistro,
    totales,
    animalesPorMinuto,
    velocidadHora,
    operatividadPct,
    cumplimientoPct,
    porFranja,
    dias: fechas.map((f) => porFecha.get(f)).filter((d): d is DiaConsolidado => !!d),
    inconsistencias,
    configuracion: config,
  };
}

export function consolidarMes(mes: string, dias: DiaConsolidado[], config: ConfiguracionOperativa, hoy: string): ConsolidadoMes {
  const fechas = diasDelMes(mes);
  return { ...consolidarPeriodo(fechas[0]!, fechas[fechas.length - 1]!, dias, config, hoy), mes, diasDelMes: fechas.length };
}

// ---------------------------------------------------------------------------
// Tipos de las consultas de análisis
// ---------------------------------------------------------------------------

export interface MotivoParada {
  tipo: TipoParada;
  motivo: string;
  minutos: number;
  veces: number;
}

/** Consolidado de un rango con el detalle que necesitan los gráficos. */
export interface IndicadoresPeriodo extends ConsolidadoPeriodo {
  paradasPorMotivo: MotivoParada[];
}

export type ResumenPeriodo = Omit<ConsolidadoPeriodo, 'dias' | 'porFranja'>;

/** Comparación entre meses de un año. */
export interface ResumenAnual {
  anio: string;
  total: ResumenPeriodo;
  meses: (ResumenPeriodo & { mes: string })[];
  paradasPorMotivo: MotivoParada[];
}

