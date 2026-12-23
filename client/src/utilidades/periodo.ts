import { diasDelMes } from '@corrales/shared';
import { aFecha, fechaISO, mesDe, sumarDias } from './formato';

export type ModoPeriodo = 'dia' | 'rango' | 'mes' | 'anio';

export interface Periodo {
  modo: ModoPeriodo;
  desde: string;
  hasta: string;
  etiqueta: string;
}

export const MODOS_PERIODO: { id: ModoPeriodo; nombre: string }[] = [
  { id: 'dia', nombre: 'Día' },
  { id: 'rango', nombre: 'Rango' },
  { id: 'mes', nombre: 'Mes' },
  { id: 'anio', nombre: 'Año' },
];

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const nombreMes = (mes: string) => capitalizar(aFecha(`${mes}-01`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }));
export const mesCorto = (mes: string) => capitalizar(aFecha(`${mes}-01`).toLocaleDateString('es-CO', { month: 'short' }).replace('.', ''));
export const fechaCorta = (iso: string) => aFecha(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '');

export function moverMes(mes: string, delta: number) {
  const d = aFecha(`${mes}-01`);
  d.setMonth(d.getMonth() + delta);
  return mesDe(fechaISO(d));
}

/** Lee el periodo de los parámetros de la URL; por defecto, el mes en curso. */
export function leerPeriodo(params: URLSearchParams, fechaTrabajo: string, porDefecto: ModoPeriodo = 'mes'): Periodo {
  const modo = (['dia', 'rango', 'mes', 'anio'] as const).find((m) => m === params.get('modo')) ?? porDefecto;
  const valida = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  if (modo === 'dia') {
    const fecha = valida(params.get('fecha')) ?? fechaTrabajo;
    return { modo, desde: fecha, hasta: fecha, etiqueta: capitalizar(aFecha(fecha).toLocaleDateString('es-CO', { dateStyle: 'full' })) };
  }
  if (modo === 'rango') {
    let desde = valida(params.get('desde')) ?? sumarDias(fechaTrabajo, -6);
    let hasta = valida(params.get('hasta')) ?? fechaTrabajo;
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    return { modo, desde, hasta, etiqueta: `${fechaCorta(desde)} – ${fechaCorta(hasta)} ${hasta.slice(0, 4)}` };
  }
  if (modo === 'anio') {
    const anio = /^\d{4}$/.test(params.get('anio') ?? '') ? params.get('anio')! : fechaTrabajo.slice(0, 4);
    return { modo, desde: `${anio}-01-01`, hasta: `${anio}-12-31`, etiqueta: `Año ${anio}` };
  }
  const mes = /^\d{4}-\d{2}$/.test(params.get('mes') ?? '') ? params.get('mes')! : mesDe(fechaTrabajo);
  const dias = diasDelMes(mes);
  return { modo, desde: dias[0]!, hasta: dias[dias.length - 1]!, etiqueta: nombreMes(mes) };
}

export const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;

/**
 * Periodo inmediatamente anterior y de la misma duración (para comparar).
 * Si el periodo actual está en curso, se compara con el mismo tramo transcurrido del anterior (1–22 nov frente a 1–22 dic).
 */
export function periodoAnterior(p: Periodo, hoy: string): { desde: string; hasta: string; etiqueta: string } {
  if (p.modo === 'mes' || p.modo === 'anio') {
    const completo =
      p.modo === 'mes'
        ? (() => {
            const mes = moverMes(p.desde.slice(0, 7), -1);
            const dias = diasDelMes(mes);
            return { desde: dias[0]!, hasta: dias[dias.length - 1]!, etiqueta: nombreMes(mes) };
          })()
        : (() => {
            const anio = String(Number(p.desde.slice(0, 4)) - 1);
            return { desde: `${anio}-01-01`, hasta: `${anio}-12-31`, etiqueta: `año ${anio}` };
          })();
    if (p.hasta <= hoy || p.desde > hoy) return completo;
    const hasta = sumarDias(completo.desde, diasEntre(p.desde, hoy) - 1);
    return hasta >= completo.hasta ? completo : { desde: completo.desde, hasta, etiqueta: `${fechaCorta(completo.desde)} – ${fechaCorta(hasta)}` };
  }
  const duracion = diasEntre(p.desde, p.hasta);
  const hasta = sumarDias(p.desde, -1);
  const desde = sumarDias(hasta, -(duracion - 1));
  return { desde, hasta, etiqueta: p.modo === 'dia' ? 'el día anterior' : 'el periodo anterior' };
}