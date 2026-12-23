import { validarJornada } from './calculos';
import type { ConfiguracionOperativa } from './configuracion';
import { calcularIndicadoresDia, type IndicadoresDia } from './indicadores';
import type { Apartado, CierreDiario, FranjaHoraria, NovedadBascula, Parada, ResultadoValidacion, TiempoFranja } from './tipos';
import type { EstadoJornada } from './catalogos';

export const CIERRE_VACIO: CierreDiario = {
  codInicial: null,
  codFinal: null,
  pesadosFicho: null,
  pesadosTotal: null,
  dineroCaja: null,
  animalesMas24h: null,
  animalesMas48h: null,
  pesadosAutorizados: null,
  totalBeneficio: null,
  cambiosPesos: null,
  minutosCalibracion: null,
  observaciones: null,
};

export interface EntradaEvaluacion {
  cierre: CierreDiario | null;
  estado: EstadoJornada | null;
  apartados: Pick<Apartado, 'caliente' | 'cava'>[];
  tiempos: TiempoFranja[];
  paradas: Pick<Parada, 'tipo' | 'duracionMin'>[];
  novedades: Pick<NovedadBascula, 'calculo' | 'numAnimales'>[];
  franjas: FranjaHoraria[];
  codFinalDiaAnterior: number | null;
  configuracion: ConfiguracionOperativa;
  camposNoDisponibles?: readonly string[];
}

/**
 * Punto único de evaluación de una jornada, usado igual por el servidor (fuente de verdad) y por el cliente
 * (retroalimentación inmediata mientras se digita). Se recalcula completo con cada cambio.
 */
export function evaluarJornada(e: EntradaEvaluacion): { validacion: ResultadoValidacion; indicadores: IndicadoresDia } {
  const indicadores = calcularIndicadoresDia({
    cierre: e.cierre,
    estado: e.estado,
    apartados: e.apartados,
    tiempos: e.tiempos,
    franjas: e.franjas,
    paradas: e.paradas,
    novedades: e.novedades.map((n) => n.calculo),
    numAnimalesNovedades: e.novedades.reduce((a, n) => a + n.numAnimales, 0),
    config: e.configuracion,
  });
  const v = validarJornada({
    cierre: e.cierre ?? CIERRE_VACIO,
    tiempos: e.tiempos,
    franjas: e.franjas,
    codFinalDiaAnterior: e.codFinalDiaAnterior,
    camposNoDisponibles: e.camposNoDisponibles,
  });
  return { indicadores, validacion: { errores: v.errores, advertencias: [...v.advertencias, ...indicadores.inconsistencias] } };
}
