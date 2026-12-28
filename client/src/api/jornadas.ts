import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  ApartadoEntrada,
  Catalogos,
  CierreEntrada,
  ConsolidadoMes,
  DatosSirtDia,
  DetalleJornada,
  EstadoConfiguracion,
  FiltroNovedades,
  IndicadoresDia,
  IndicadoresPeriodo,
  Jornada,
  ResumenAnual,
  NovedadEntrada,
  ParadaEntrada,
  RegistroAuditoria,
  ResultadoValidacion,
  ResumenDiaMes,
  ConsultaCorralesSirt,
  ConsultaLotesPesajeSirt,
  ConsultaPermanenciaSirt,
  ResultadoApartadosSirt,
  SeguimientoNovedades,
  TiempoFranja,
  TiempoFranjaEntrada,
} from '@corrales/shared';
import { api } from './cliente';

export const claves = {
  catalogos: ['catalogos'] as const,
  jornada: (fecha: string) => ['jornada', fecha] as const,
  mes: (mes: string) => ['mes', mes] as const,
  consolidado: (mes: string) => ['consolidado', mes] as const,
  novedades: (f: FiltroNovedades) => ['novedades', f] as const,
  configuracion: (fecha: string) => ['configuracion', fecha] as const,
  periodo: (desde: string, hasta: string) => ['periodo', desde, hasta] as const,
  anio: (anio: string) => ['anio', anio] as const,
  corrales: ['corrales-sirt'] as const,
  permanencia: (fecha: string) => ['permanencia-sirt', fecha] as const,
  lotesPesaje: (fecha: string) => ['lotes-pesaje-sirt', fecha] as const,
};

/** Tras cualquier cambio en una jornada se recalculan sus indicadores y los consolidados que dependen de ella. */
export const invalidarJornada = (cliente: QueryClient, fecha: string) =>
  Promise.all([cliente.invalidateQueries({ queryKey: claves.jornada(fecha) }), invalidarAnalisis(cliente, fecha)]);

/** Consultas de análisis (historial, indicadores, reportes) que dependen de los datos de una fecha. */
export const invalidarAnalisis = (cliente: QueryClient, fecha: string) =>
  Promise.all([
    cliente.invalidateQueries({ queryKey: claves.mes(fecha.slice(0, 7)) }),
    cliente.invalidateQueries({ queryKey: claves.consolidado(fecha.slice(0, 7)) }),
    cliente.invalidateQueries({ queryKey: ['novedades'] }),
    cliente.invalidateQueries({ queryKey: ['periodo'] }),
    cliente.invalidateQueries({ queryKey: ['anio'] }),
    cliente.invalidateQueries({ queryKey: ['auditoria-dia', fecha] }),
  ]);

export const useCatalogos = () =>
  useQuery({ queryKey: claves.catalogos, queryFn: () => api<Catalogos>('/catalogos'), staleTime: Infinity });

export const useJornada = (fecha: string, habilitado = true) =>
  useQuery({ queryKey: claves.jornada(fecha), queryFn: () => api<DetalleJornada>(`/jornadas/${fecha}`), enabled: habilitado });

export const traerDatosSirt = (fecha: string) => api<DatosSirtDia>(`/jornadas/${fecha}/sirt`);

export const useCorralesSirt = () =>
  useQuery({ queryKey: claves.corrales, queryFn: () => api<ConsultaCorralesSirt>('/sirt/corrales'), refetchOnWindowFocus: true });

export const usePermanenciaSirt = (fecha: string) =>
  useQuery({ queryKey: claves.permanencia(fecha), queryFn: () => api<ConsultaPermanenciaSirt>(`/sirt/permanencia?fecha=${fecha}`) });

export const useLotesPesajeSirt = (fecha: string) =>
  useQuery({
    queryKey: claves.lotesPesaje(fecha),
    queryFn: () => api<ConsultaLotesPesajeSirt>(`/sirt/lotes-pesaje?fecha=${fecha}`),
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

/** Trae los lotes de apartado de SIRT al servidor: inserta los que falten y actualiza cava/hora de los ya importados (idempotente: nunca duplica). */
export const importarApartadosSirt = (fecha: string) =>
  api<ResultadoApartadosSirt>(`/jornadas/${fecha}/sirt/apartados`, { metodo: 'POST' });

export const useMes = (mes: string) =>
  useQuery({ queryKey: claves.mes(mes), queryFn: () => api<ResumenDiaMes[]>(`/jornadas?mes=${mes}`) });

export const useConsolidadoMes = (mes: string) =>
  useQuery({ queryKey: claves.consolidado(mes), queryFn: () => api<ConsolidadoMes>(`/indicadores/mes/${mes}`) });

export const usePeriodo = (desde: string, hasta: string, habilitado = true) =>
  useQuery({
    queryKey: claves.periodo(desde, hasta),
    queryFn: () => api<IndicadoresPeriodo>(`/indicadores/periodo?desde=${desde}&hasta=${hasta}`),
    enabled: habilitado,
    placeholderData: keepPreviousData,
  });

export const useResumenAnual = (anio: string, habilitado = true) =>
  useQuery({ queryKey: claves.anio(anio), queryFn: () => api<ResumenAnual>(`/indicadores/anio/${anio}`), enabled: habilitado });

export const useSeguimientoNovedades = (f: FiltroNovedades, habilitado = true) =>
  useQuery({
    enabled: habilitado,
    placeholderData: keepPreviousData,
    queryKey: claves.novedades(f),
    queryFn: () => {
      const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
      return api<SeguimientoNovedades>(`/novedades?${q}`);
    },
  });

export const useConfiguracion = (fecha: string) =>
  useQuery({ queryKey: claves.configuracion(fecha), queryFn: () => api<EstadoConfiguracion>(`/configuracion?fecha=${fecha}`) });

export const guardarParametro = (clave: string, valor: unknown, vigenteDesde: string) =>
  api<{ clave: string; valor: unknown; vigenteDesde: string }>(`/configuracion/${clave}`, { metodo: 'PUT', cuerpo: { valor, vigenteDesde } });

export const eliminarParametro = (clave: string, vigenteDesde: string) =>
  api<void>(`/configuracion/${clave}/${vigenteDesde}`, { metodo: 'DELETE' });

export const guardarCierre = (fecha: string, datos: CierreEntrada) =>
  api<{ jornada: Jornada; validacion: ResultadoValidacion; indicadores: IndicadoresDia }>(`/jornadas/${fecha}/cierre`, {
    metodo: 'PUT',
    cuerpo: datos,
  });

export const guardarTiempos = (fecha: string, filas: TiempoFranjaEntrada[]) =>
  api<{ tiempos: TiempoFranja[]; validacion: ResultadoValidacion; indicadores: IndicadoresDia }>(`/jornadas/${fecha}/tiempos`, {
    metodo: 'PUT',
    cuerpo: { filas },
  });

export const cerrarJornada = (fecha: string, justificacion: string) =>
  api<DetalleJornada>(`/jornadas/${fecha}/cerrar`, { metodo: 'POST', cuerpo: { justificacion } });

export const useAuditoriaDia = (fecha: string, habilitado: boolean) =>
  useQuery({ queryKey: ['auditoria-dia', fecha], queryFn: () => api<RegistroAuditoria[]>(`/jornadas/${fecha}/auditoria`), enabled: habilitado });

export const reabrirJornada = (fecha: string, motivo: string) =>
  api<DetalleJornada>(`/jornadas/${fecha}/reabrir`, { metodo: 'POST', cuerpo: { motivo } });

export type RutaDetalle = 'apartados' | 'paradas' | 'novedades';
type EntradaDetalle = ApartadoEntrada | ParadaEntrada | NovedadEntrada;

export const guardarDetalle = (fecha: string, ruta: RutaDetalle, id: number | null, datos: EntradaDetalle, forzar = false) =>
  api<{ id: number }>(`/jornadas/${fecha}/${ruta}${id ? `/${id}` : ''}${forzar ? '?forzar=1' : ''}`, {
    metodo: id ? 'PUT' : 'POST',
    cuerpo: datos,
  });

export const eliminarDetalle = (fecha: string, ruta: RutaDetalle, id: number) =>
  api<void>(`/jornadas/${fecha}/${ruta}/${id}`, { metodo: 'DELETE' });

export const buscarPropietarios = (q: string) => api<string[]>(`/jornadas/propietarios?q=${encodeURIComponent(q)}`);
