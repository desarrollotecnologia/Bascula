export type TipoHojaImportacion = 'CIERRE' | 'TIEMPOS' | 'NOVEDADES' | 'PLANTILLA' | 'NO_RECONOCIDA' | 'EXCLUIDA';
export type NivelProblema = 'ERROR' | 'ADVERTENCIA' | 'INFO';

export const ETIQUETA_TIPO_HOJA: Record<TipoHojaImportacion, string> = {
  CIERRE: 'Cierre diario (actividades por día)',
  TIEMPOS: 'Control de tiempos operativos',
  NOVEDADES: 'Novedades de báscula',
  PLANTILLA: 'Plantilla sin datos',
  NO_RECONOCIDA: 'No reconocida',
  EXCLUIDA: 'Excluida por el usuario',
};

/** Mismo día con valores distintos en dos hojas. */
export interface ConflictoHojas {
  clave: string;
  modulo: 'cierre' | 'tiempos';
  hojas: string[];
  fechas: string[];
  /** Hoja usada, 'NINGUNA' o null si quedó sin resolver (esos días no importan ese dato). */
  resolucion: string | null;
  /** ELECCION = la eligió el usuario; MES = se propone la hoja del mes al que pertenece la fecha. */
  criterio: 'ELECCION' | 'MES' | null;
}

export interface OpcionesAnalisis {
  excluidas: string[];
  elecciones: Record<string, string>;
}

export interface ProblemaImportacion {
  nivel: NivelProblema;
  hoja: string | null;
  celda: string | null;
  fecha: string | null;
  mensaje: string;
}

export interface HojaAnalizada {
  nombre: string;
  tipo: TipoHojaImportacion;
  /** Días con datos encontrados en la hoja. */
  dias: number;
  /** Registros individuales (franjas o novedades). */
  registros: number;
  descripcion: string;
}

export interface DiaAnalizado {
  fecha: string;
  hojas: string[];
  cierre: boolean;
  franjas: number;
  paradas: number;
  novedades: number;
  camposNoDisponibles: string[];
  accion: 'IMPORTAR' | 'OMITIR';
  /** Estado con el que quedará el día (solo si se importa). */
  estadoResultante: 'CONFIRMADO' | 'EN_PROCESO' | null;
  motivo: string | null;
  errores: string[];
  inconsistencias: string[];
}

export interface AnalisisImportacion {
  token: string;
  archivo: string;
  tamano: number;
  hash: string;
  importadoAntes: { id: number; fecha: string; usuario: string } | null;
  hojas: HojaAnalizada[];
  dias: DiaAnalizado[];
  problemas: ProblemaImportacion[];
  conflictos: ConflictoHojas[];
  opciones: OpcionesAnalisis;
  resumen: {
    diasImportar: number;
    confirmados: number;
    enProceso: number;
    omitidosExistentes: number;
    novedades: number;
    errores: number;
    advertencias: number;
  };
  /** Hasta cuándo se puede confirmar este análisis (luego hay que volver a cargar el archivo). */
  vence: string;
}

export interface ResultadoImportacion {
  importacionId: number;
  dias: number;
  confirmados: number;
  enProceso: number;
  novedades: number;
}

export interface ImportacionRegistrada {
  id: number;
  archivo: string;
  usuario: string;
  creadoEn: string;
  resumen: ResultadoImportacion & { omitidos: number };
}
