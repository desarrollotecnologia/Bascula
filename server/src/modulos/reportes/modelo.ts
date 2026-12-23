/**
 * Modelo intermedio de un reporte: los constructores producen esta estructura y los renderizadores
 * la convierten a Excel o PDF, de modo que ambos formatos muestran exactamente lo mismo.
 */
export type TipoColumna = 'texto' | 'codigo' | 'entero' | 'decimal' | 'moneda' | 'porcentaje' | 'fecha';

export interface Columna {
  titulo: string;
  tipo: TipoColumna;
  /** Ancho relativo (caracteres aproximados). */
  ancho?: number;
}

/** null = sin dato (se muestra «—», nunca como cero). El objeto permite un formato distinto al de la columna. */
export type Celda = string | number | null | { valor: number | null; tipo: TipoColumna };

export const conTipo = (valor: number | null | undefined, tipo: TipoColumna): Celda => ({ valor: valor ?? null, tipo });

export interface Seccion {
  titulo: string;
  columnas: Columna[];
  filas: Celda[][];
  totales?: Celda[];
  /** Columnas que se repiten cuando la tabla es demasiado ancha y se divide en el PDF. */
  columnasFijas?: number;
  nota?: string;
}

export interface Reporte {
  titulo: string;
  /** Texto del periodo, p. ej. «01/12/2026 al 31/12/2026». */
  periodo: string;
  /** Avisos que condicionan la lectura (días sin confirmar, días sin registro). */
  avisos: string[];
  secciones: Seccion[];
}

export interface Encabezado {
  generadoPor: string;
  generadoEn: Date;
}

export const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
export const diaMes = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

export const fechaHoraBogota = (d: Date) =>
  d.toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short', hour12: false });

export const nombreArchivo = (titulo: string, desde: string, hasta: string) =>
  `${titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')}_${desde}${desde === hasta ? '' : `_a_${hasta}`}`;
