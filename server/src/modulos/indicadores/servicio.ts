import {
  calcularNovedad,
  consolidarMes,
  consolidarPeriodo,
  type ConsolidadoPeriodo,
  type IndicadoresPeriodo,
  type MotivoParada,
  type ResumenAnual,
  diasDelMes,
  dividir,
  evaluarJornada,
  type Apartado,
  type ConfiguracionOperativa,
  type ConsolidadoMes,
  type FiltroNovedades,
  type FranjaHoraria,
  type Jornada,
  type NovedadBascula,
  type Parada,
  type SeguimientoNovedades,
  type TiempoFranja,
} from '@corrales/shared';
import { type Ejecutor, pool } from '../../db/pool';
import { listarFranjas } from '../catalogos/repositorio';
import { configuracionesHasta } from '../configuracion/repositorio';
import * as detalleRepo from '../jornadas/detalleRepositorio';
import type { NovedadGuardada } from '../jornadas/detalleRepositorio';
import * as jornadasRepo from '../jornadas/repositorio';

export const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

export function conCalculo(n: NovedadGuardada, config: ConfiguracionOperativa): NovedadBascula {
  return { ...n, calculo: calcularNovedad({ camionero: n.camionero, cbf: n.cbf, repesaje: n.repesaje, numAnimales: n.numAnimales }, config) };
}

export interface DatosDia {
  jornada: Jornada;
  apartados: Apartado[];
  tiempos: TiempoFranja[];
  paradas: Parada[];
  novedades: NovedadBascula[];
  configuracion: ConfiguracionOperativa;
}

/** Carga varias jornadas con sus registros usando una consulta por tabla. */
export async function cargarJornadas(jornadas: Jornada[], ejecutor: Ejecutor = pool): Promise<DatosDia[]> {
  if (!jornadas.length) return [];
  const ids = jornadas.map((j) => j.id);
  const ultima = jornadas.reduce((m, j) => (j.fecha > m ? j.fecha : m), jornadas[0]!.fecha);
  const [apartados, tiempos, paradas, novedades, configDe] = await Promise.all([
    detalleRepo.cargarApartados(ids, ejecutor),
    detalleRepo.cargarTiempos(ids, ejecutor),
    detalleRepo.cargarParadas(ids, ejecutor),
    detalleRepo.cargarNovedades(ids, ejecutor),
    configuracionesHasta(ultima, ejecutor),
  ]);
  return jornadas.map((j) => {
    const configuracion = configDe(j.fecha);
    return {
      jornada: j,
      apartados: apartados.get(j.id) ?? [],
      tiempos: tiempos.get(j.id) ?? [],
      paradas: paradas.get(j.id) ?? [],
      novedades: (novedades.get(j.id) ?? []).map((n) => conCalculo(n, configuracion)),
      configuracion,
    };
  });
}

export function evaluarDia(d: DatosDia, franjas: FranjaHoraria[], codFinalDiaAnterior: number | null) {
  return evaluarJornada({
    cierre: d.jornada,
    estado: d.jornada.estado,
    apartados: d.apartados,
    tiempos: d.tiempos,
    paradas: d.paradas,
    novedades: d.novedades,
    franjas,
    codFinalDiaAnterior,
    configuracion: d.configuracion,
    camposNoDisponibles: d.jornada.camposNoDisponibles,
  });
}

export async function consolidadoMes(mes: string): Promise<ConsolidadoMes> {
  const fechas = diasDelMes(mes);
  const desde = fechas[0]!;
  const hasta = fechas[fechas.length - 1]!;
  const [jornadas, franjas, configDe] = await Promise.all([
    jornadasRepo.listarRango(desde, hasta),
    listarFranjas(),
    configuracionesHasta(hasta),
  ]);
  const datos = await cargarJornadas(jornadas);
  const dias = datos.map((d) => ({
    fecha: d.jornada.fecha,
    estado: d.jornada.estado,
    cierre: d.jornada,
    indicadores: evaluarDia(d, franjas, null).indicadores,
  }));
  const hoy = hoyBogota();
  return consolidarMes(mes, dias, configDe(hoy < hasta ? hoy : hasta), hoy);
}

export function motivosParada(datos: DatosDia[]): MotivoParada[] {
  const mapa = new Map<string, MotivoParada>();
  for (const d of datos) {
    for (const p of d.paradas) {
      const clave = `${p.tipo}|${p.motivo.trim().toUpperCase()}`;
      const m = mapa.get(clave) ?? { tipo: p.tipo, motivo: p.motivo.trim(), minutos: 0, veces: 0 };
      m.minutos += p.duracionMin;
      m.veces += 1;
      mapa.set(clave, m);
    }
  }
  return [...mapa.values()].sort((a, b) => b.minutos - a.minutos);
}

export async function cargarPeriodo(desde: string, hasta: string) {
  const [jornadas, franjas, configDe] = await Promise.all([
    jornadasRepo.listarRango(desde, hasta),
    listarFranjas(),
    configuracionesHasta(hasta),
  ]);
  const datos = await cargarJornadas(jornadas);
  const dias = datos.map((d) => ({
    fecha: d.jornada.fecha,
    estado: d.jornada.estado,
    cierre: d.jornada,
    indicadores: evaluarDia(d, franjas, null).indicadores,
  }));
  const hoy = hoyBogota();
  return { datos, dias, hoy, franjas, config: configDe(hoy < hasta ? hoy : hasta) };
}

export async function indicadoresPeriodo(desde: string, hasta: string): Promise<IndicadoresPeriodo> {
  const { datos, dias, hoy, config } = await cargarPeriodo(desde, hasta);
  return { ...consolidarPeriodo(desde, hasta, dias, config, hoy), paradasPorMotivo: motivosParada(datos) };
}

export async function resumenAnual(anio: string): Promise<ResumenAnual> {
  const { datos, dias, hoy, config } = await cargarPeriodo(`${anio}-01-01`, `${anio}-12-31`);
  const resumir = ({ dias: _d, porFranja: _f, ...r }: ConsolidadoPeriodo) => r;
  const meses = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`).map((mes) => {
    const delMes = dias.filter((d) => d.fecha.startsWith(mes));
    return { ...resumir(consolidarMes(mes, delMes, config, hoy)), mes };
  });
  return {
    anio,
    total: resumir(consolidarPeriodo(`${anio}-01-01`, `${anio}-12-31`, dias, config, hoy)),
    meses,
    paradasPorMotivo: motivosParada(datos),
  };
}

export async function seguimientoNovedades(filtro: FiltroNovedades): Promise<SeguimientoNovedades> {
  const [guardadas, configDe] = await Promise.all([detalleRepo.buscarNovedades(filtro), configuracionesHasta(filtro.hasta)]);
  let registros = guardadas.map((n) => conCalculo(n, configDe(n.fecha)));
  if (filtro.estado === 'FUERA_LIMITE') registros = registros.filter((n) => n.calculo.fueraDeLimite);
  else if (filtro.estado) registros = registros.filter((n) => n.calculo.estado === filtro.estado);

  const conDiferencia = registros.filter((n) => n.calculo.diferenciaKg !== null);
  const diferenciaKgTotal = conDiferencia.length ? conDiferencia.reduce((a, n) => a + n.calculo.diferenciaKg!, 0) : null;
  const animalesConDiferencia = conDiferencia.reduce((a, n) => a + n.numAnimales, 0);
  return {
    filtro,
    registros,
    resumen: {
      registros: registros.length,
      animales: registros.reduce((a, n) => a + n.numAnimales, 0),
      calculadas: conDiferencia.length,
      pendientes: registros.filter((n) => n.calculo.estado === 'PENDIENTE').length,
      sinComparacion: registros.filter((n) => n.calculo.estado === 'SIN_COMPARACION').length,
      fueraDeLimite: registros.filter((n) => n.calculo.fueraDeLimite).length,
      diferenciaKgTotal,
      promedioPorBovino: dividir(diferenciaKgTotal, animalesConDiferencia),
    },
    configuracion: configDe(filtro.hasta),
  };
}
