import ExcelJS from 'exceljs';

/** Valor de celda ya resuelto: las fórmulas se reemplazan por su resultado guardado en el archivo. */
export type Valor = number | string | Date | null;

export interface CeldaLeida {
  valor: Valor;
  /** Texto de la fórmula, si la celda tenía una (p. ej. «4533+2253»). */
  formula: string | null;
  error: boolean;
}

export interface HojaLeida {
  nombre: string;
  filas: number;
  columnas: number;
  celda(fila: number, columna: number): CeldaLeida;
}

const VACIA: CeldaLeida = { valor: null, formula: null, error: false };

function resolver(v: ExcelJS.CellValue): { valor: Valor; error: boolean } {
  if (v === null || v === undefined) return { valor: null, error: false };
  if (typeof v === 'number' || v instanceof Date) return { valor: v, error: false };
  if (typeof v === 'string') return { valor: v.trim() === '' ? null : v, error: false };
  if (typeof v === 'boolean') return { valor: null, error: false };
  if (typeof v === 'object') {
    if ('error' in v) return { valor: null, error: true };
    if ('richText' in v) return resolver(v.richText.map((t) => t.text).join(''));
    if ('result' in v) return resolver((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ('text' in v) return resolver((v as { text: string }).text);
    if ('formula' in v || 'sharedFormula' in v) return { valor: null, error: false };
  }
  return { valor: null, error: false };
}

export function aHoja(ws: ExcelJS.Worksheet): HojaLeida {
  return {
    nombre: ws.name,
    filas: ws.rowCount,
    columnas: ws.columnCount,
    celda(fila, columna) {
      if (fila < 1 || columna < 1) return VACIA;
      const c = ws.findCell(fila, columna);
      if (!c) return VACIA;
      const crudo = c.value;
      const { valor, error } = resolver(crudo);
      const formula = crudo && typeof crudo === 'object' && 'formula' in crudo && typeof crudo.formula === 'string' ? crudo.formula : null;
      return { valor, formula, error };
    },
  };
}

export async function leerLibro(contenido: Buffer): Promise<HojaLeida[]> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(contenido as unknown as ArrayBuffer);
  return libro.worksheets.map(aHoja);
}

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function letraColumna(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = LETRAS[(x - 1) % 26] + s;
  return s;
}
export const ref = (fila: number, columna: number) => `${letraColumna(columna)}${fila}`;

/** Texto en mayúsculas, sin tildes ni espacios repetidos, para reconocer encabezados. */
export function normalizar(v: Valor): string {
  if (typeof v !== 'string') return '';
  return v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Fecha AAAA-MM-DD de una celda con fecha (exceljs entrega las fechas en UTC). */
export function fechaDe(v: Valor): string | null {
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return null;
  const f = v.toISOString().slice(0, 10);
  return f >= '2000-01-01' && f <= '2100-12-31' ? f : null;
}
