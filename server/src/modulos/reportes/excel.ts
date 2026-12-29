import ExcelJS from 'exceljs';
import { type Celda, type Encabezado, fechaHoraBogota, type Reporte, type Seccion, type TipoColumna } from './modelo';

const MARCA = 'FF9B1C23';
const MARCA_OSCURA = 'FF74141A';
const MARCA_SUAVE = 'FFFBEAEA';
const FILA_PAR = 'FFF7F5F5';
const TINTA = 'FF1C2024';
const TINTA_SUAVE = 'FF4A525A';
const BLANCO = 'FFFFFFFF';
const AVISO_FONDO = 'FFFFF4E0';
const AVISO_TEXTO = 'FFA35D00';
const LINEA = 'FFE1E4E8';

const BORDE: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: LINEA } },
  left: { style: 'thin', color: { argb: LINEA } },
  bottom: { style: 'thin', color: { argb: LINEA } },
  right: { style: 'thin', color: { argb: LINEA } },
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

function pintar(fila: ExcelJS.Row, hasta: number, color: string) {
  for (let i = 1; i <= hasta; i++) {
    fila.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
  }
}

function textoCelda(c: Celda): string {
  if (c === null || c === undefined) return '';
  if (typeof c === 'object') return c.valor === null ? '' : String(c.valor);
  if (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c)) return `${c.slice(8, 10)}/${c.slice(5, 7)}/${c.slice(0, 4)}`;
  return String(c);
}

function nombreHoja(titulo: string, usados: Set<string>): string {
  const limpio = titulo.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim() || 'Reporte';
  const base = limpio.length <= 31 ? limpio : (limpio.slice(0, 31).replace(/\s+\S*$/, '').trim() || limpio.slice(0, 31));
  let nombre = base;
  let n = 2;
  while (usados.has(nombre.toLowerCase())) {
    const sufijo = ` ${n++}`;
    nombre = `${base.slice(0, 31 - sufijo.length)}${sufijo}`;
  }
  usados.add(nombre.toLowerCase());
  return nombre;
}

function anchosSeccion(s: Seccion): number[] {
  return s.columnas.map((c, i) => {
    let largo = c.titulo.length;
    for (const fila of s.filas) largo = Math.max(largo, textoCelda(fila[i] ?? null).length);
    if (s.totales) largo = Math.max(largo, textoCelda(s.totales[i] ?? null).length);
    if (c.tipo === 'fecha') largo = Math.max(largo, 10);
    if (c.tipo === 'moneda') largo = Math.max(largo, 12);
    const tope = c.tipo === 'texto' ? 62 : 18;
    return c.ancho ?? Math.min(Math.max(largo + 2, 11), tope);
  });
}

function altoTexto(textos: string[], anchos: number[]): number {
  let lineas = 1;
  textos.forEach((texto, i) => {
    const ancho = Math.max((anchos[i] ?? 12) - 1, 8);
    lineas = Math.max(lineas, Math.ceil(Math.max(texto.length, 1) / ancho));
  });
  return Math.min(Math.max(18, lineas * 15), 78);
}

export async function reporteAExcel(r: Reporte, e: Encabezado): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Control Operativo de Báscula y Corrales - Colbeef';
  libro.created = e.generadoEn;
  libro.company = 'Colbeef';

  const usados = new Set<string>();
  const secciones = r.secciones.length ? r.secciones : [{ titulo: r.titulo, columnas: [], filas: [] }];
  for (const s of secciones) escribirHoja(libro, r, e, s, nombreHoja(secciones.length === 1 ? r.titulo : s.titulo, usados));

  return Buffer.from(await libro.xlsx.writeBuffer());
}

function escribirHoja(libro: ExcelJS.Workbook, r: Reporte, e: Encabezado, s: Seccion, nombre: string) {
  const hoja = libro.addWorksheet(nombre, {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.55, bottom: 0.5, header: 0.22, footer: 0.22 },
    },
    headerFooter: {
      oddFooter: `&L${r.titulo}&C${r.periodo}&RPágina &P de &N`,
    },
    properties: { tabColor: { argb: MARCA } },
    views: [{ showGridLines: false }],
  });

  const anchos = anchosSeccion(s);
  const anchoMax = Math.max(anchos.length, 2);
  while (anchos.length < anchoMax) anchos.push(18);
  hoja.columns = anchos.map((w) => ({ width: w }));

  const filaMarca = hoja.addRow(['COLBEEF']);
  filaMarca.height = 18;
  pintar(filaMarca, anchoMax, MARCA);
  filaMarca.getCell(1).font = { bold: true, size: 10, color: { argb: BLANCO }, name: 'Calibri' };
  filaMarca.getCell(1).alignment = { vertical: 'middle' };
  hoja.mergeCells(filaMarca.number, 1, filaMarca.number, anchoMax);

  const filaTitulo = hoja.addRow([r.titulo]);
  filaTitulo.height = 26;
  pintar(filaTitulo, anchoMax, MARCA_OSCURA);
  filaTitulo.getCell(1).font = { bold: true, size: 16, color: { argb: BLANCO }, name: 'Calibri' };
  filaTitulo.getCell(1).alignment = { vertical: 'middle' };
  hoja.mergeCells(filaTitulo.number, 1, filaTitulo.number, anchoMax);

  const filaSeccion = hoja.addRow([s.titulo]);
  filaSeccion.height = 18;
  pintar(filaSeccion, anchoMax, MARCA);
  filaSeccion.getCell(1).font = { bold: true, size: 10, color: { argb: BLANCO }, name: 'Calibri' };
  filaSeccion.getCell(1).alignment = { vertical: 'middle' };
  hoja.mergeCells(filaSeccion.number, 1, filaSeccion.number, anchoMax);

  const filaInfo = hoja.addRow([`Periodo: ${r.periodo}      Generado por ${e.generadoPor} el ${fechaHoraBogota(e.generadoEn)}`]);
  filaInfo.height = 18;
  pintar(filaInfo, anchoMax, MARCA_SUAVE);
  filaInfo.getCell(1).font = { size: 9, color: { argb: TINTA_SUAVE }, name: 'Calibri' };
  filaInfo.getCell(1).alignment = { vertical: 'middle' };
  hoja.mergeCells(filaInfo.number, 1, filaInfo.number, anchoMax);

  for (const aviso of r.avisos) {
    const f = hoja.addRow([aviso]);
    f.height = altoTexto([aviso], [anchos.reduce((a, b) => a + b, 0)]);
    pintar(f, anchoMax, AVISO_FONDO);
    f.getCell(1).font = { size: 9, color: { argb: AVISO_TEXTO }, name: 'Calibri' };
    f.getCell(1).alignment = { vertical: 'middle', wrapText: true };
    hoja.mergeCells(f.number, 1, f.number, anchoMax);
  }

  const filasEncabezado = hoja.rowCount;
  hoja.views = [{ state: 'frozen', ySplit: filasEncabezado, showGridLines: false }];
  hoja.pageSetup.printTitlesRow = `1:${filasEncabezado}`;

  hoja.addRow([]);
  const cab = hoja.addRow(s.columnas.map((c) => c.titulo));
  cab.height = 32;
  cab.eachCell((celda) => {
    celda.font = { bold: true, size: 9, color: { argb: BLANCO }, name: 'Calibri' };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MARCA } };
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    celda.border = BORDE;
  });

  const escribir = (filaDatos: Celda[], estilo: 'normal' | 'par' | 'total') => {
    const fila = hoja.addRow([]);
    const textos: string[] = [];
    filaDatos.forEach((c, i) => {
      const columna = s.columnas[i];
      if (!columna) return;
      const { valor, tipo } = valorCelda(c, columna.tipo);
      const celda = fila.getCell(i + 1);
      celda.value = valor;
      const formato = FORMATOS[tipo];
      if (formato) celda.numFmt = formato;
      celda.font = { size: 9, bold: estilo === 'total', color: { argb: estilo === 'total' ? MARCA_OSCURA : TINTA }, name: 'Calibri' };
      celda.alignment = {
        vertical: 'middle',
        horizontal: valor === '—' ? 'center' : tipo === 'texto' ? 'left' : 'right',
        wrapText: tipo === 'texto',
      };
      celda.border = estilo === 'total' ? { ...BORDE, top: { style: 'medium', color: { argb: MARCA } } } : BORDE;
      if (estilo !== 'normal') {
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: estilo === 'total' ? MARCA_SUAVE : FILA_PAR } };
      }
      textos[i] = tipo === 'texto' || valor === '—' ? String(valor === '—' ? '—' : textoCelda(c)) : '';
    });
    fila.height = altoTexto(textos, anchos);
  };

  if (!s.filas.length) {
    const vacia = hoja.addRow(['Sin registros en el periodo.']);
    vacia.font = { italic: true, size: 9, color: { argb: TINTA_SUAVE }, name: 'Calibri' };
  }
  s.filas.forEach((f, i) => escribir(f, i % 2 ? 'par' : 'normal'));
  if (s.totales && s.filas.length) escribir(s.totales, 'total');
  if (s.nota) {
    const n = hoja.addRow([s.nota]);
    n.height = altoTexto([s.nota], [anchos.reduce((a, b) => a + b, 0)]);
    n.font = { italic: true, size: 8, color: { argb: TINTA_SUAVE }, name: 'Calibri' };
    n.getCell(1).alignment = { wrapText: true, vertical: 'middle' };
    hoja.mergeCells(n.number, 1, n.number, Math.max(s.columnas.length, 1));
  }
}
