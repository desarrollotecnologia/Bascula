import ExcelJS from 'exceljs';
import { type Celda, type Encabezado, fechaHoraBogota, type Reporte, type TipoColumna } from './modelo';

const VERDE = 'FF1F5F3F';
const VERDE_CLARO = 'FFE8F1EC';
const GRIS = 'FFF3F4F6';
const BORDE: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};

const FORMATOS: Record<TipoColumna, string | undefined> = {
  texto: undefined,
  codigo: '0',
  entero: '#,##0',
  decimal: '#,##0.00',
  moneda: '"$"#,##0',
  porcentaje: '0.0"%"',
  fecha: 'dd/mm/yyyy',
};

function valorCelda(c: Celda, tipoColumna: TipoColumna): { valor: ExcelJS.CellValue; tipo: TipoColumna } {
  const { valor, tipo } = typeof c === 'object' && c !== null ? c : { valor: c, tipo: tipoColumna };
  if (valor === null || valor === undefined) return { valor: '—', tipo: 'texto' };
  if (tipo === 'fecha' && typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return { valor: new Date(`${valor}T00:00:00Z`), tipo };
  }
  return { valor, tipo: typeof valor === 'number' ? tipo : 'texto' };
}

export async function reporteAExcel(r: Reporte, e: Encabezado): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Control Operativo de Báscula y Corrales - Colbeef';
  libro.created = e.generadoEn;
  const hoja = libro.addWorksheet(r.titulo.slice(0, 31), {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: `&L${r.titulo}&RPágina &P de &N` },
    views: [{ showGridLines: false }],
  });

  const anchoMax = Math.max(...r.secciones.map((s) => s.columnas.length), 4);
  const anchos = Array.from({ length: anchoMax }, () => 10);
  for (const s of r.secciones) s.columnas.forEach((c, i) => (anchos[i] = Math.max(anchos[i]!, c.ancho ?? Math.min(Math.max(c.titulo.length * 0.9, 10), 18))));
  hoja.columns = anchos.map((w) => ({ width: w }));

  const titulo = (texto: string, tamano: number, color = VERDE) => {
    const fila = hoja.addRow([texto]);
    fila.font = { bold: true, size: tamano, color: { argb: color } };
    hoja.mergeCells(fila.number, 1, fila.number, anchoMax);
  };
  titulo('COLBEEF · CONTROL OPERATIVO DE BÁSCULA Y CORRALES', 10, 'FF6B7280');
  titulo(r.titulo.toUpperCase(), 16);
  const info = hoja.addRow([`Periodo: ${r.periodo}    ·    Generado por ${e.generadoPor} el ${fechaHoraBogota(e.generadoEn)}`]);
  info.font = { size: 9, color: { argb: 'FF4B5563' } };
  hoja.mergeCells(info.number, 1, info.number, anchoMax);
  for (const aviso of r.avisos) {
    const f = hoja.addRow([`⚠ ${aviso}`]);
    f.font = { size: 9, color: { argb: 'FF92400E' } };
    f.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    hoja.mergeCells(f.number, 1, f.number, anchoMax);
  }

  for (const s of r.secciones) {
    hoja.addRow([]);
    const t = hoja.addRow([s.titulo]);
    t.font = { bold: true, size: 11, color: { argb: VERDE } };
    hoja.mergeCells(t.number, 1, t.number, Math.max(s.columnas.length, 1));

    const cab = hoja.addRow(s.columnas.map((c) => c.titulo));
    cab.height = 30;
    cab.eachCell((celda) => {
      celda.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } };
      celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      celda.border = BORDE;
    });

    const escribir = (filaDatos: Celda[], estilo: 'normal' | 'par' | 'total') => {
      const fila = hoja.addRow([]);
      filaDatos.forEach((c, i) => {
        const columna = s.columnas[i];
        if (!columna) return;
        const { valor, tipo } = valorCelda(c, columna.tipo);
        const celda = fila.getCell(i + 1);
        celda.value = valor;
        const formato = FORMATOS[tipo];
        if (formato) celda.numFmt = formato;
        celda.font = { size: 9, bold: estilo === 'total' };
        celda.alignment = { vertical: 'top', horizontal: valor === '—' ? 'center' : tipo === 'texto' ? 'left' : 'right', wrapText: tipo === 'texto' };
        celda.border = BORDE;
        if (estilo !== 'normal') celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: estilo === 'total' ? VERDE_CLARO : GRIS } };
      });
    };
    if (!s.filas.length) {
      const vacia = hoja.addRow(['Sin registros en el periodo.']);
      vacia.font = { italic: true, size: 9, color: { argb: 'FF6B7280' } };
    }
    s.filas.forEach((f, i) => escribir(f, i % 2 ? 'par' : 'normal'));
    if (s.totales && s.filas.length) escribir(s.totales, 'total');
    if (s.nota) {
      const n = hoja.addRow([s.nota]);
      n.font = { italic: true, size: 8, color: { argb: 'FF6B7280' } };
      hoja.mergeCells(n.number, 1, n.number, Math.max(s.columnas.length, 1));
    }
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}
