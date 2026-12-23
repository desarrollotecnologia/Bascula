import PDFDocument from 'pdfkit';
import { type Celda, type Columna, type Encabezado, fechaCorta, fechaHoraBogota, type Reporte, type Seccion, type TipoColumna } from './modelo';

const VERDE = '#1f5f3f';
const MARGEN = 28;
const FUENTE = 7;
const RELLENO = 3;

const numero = (n: number, decimales: number) =>
  new Intl.NumberFormat('es-CO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(n);

/** Las fuentes estándar de PDF solo cubren Latin-1/WinAnsi. */
const seguro = (t: string) => t.replace(/\u2212/g, '-').replace(/\u2264/g, '<=').replace(/\u2265/g, '>=').replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\n]/g, '');

export function textoCelda(c: Celda, tipoColumna: TipoColumna): { texto: string; numerico: boolean } {
  const { valor, tipo } = typeof c === 'object' && c !== null ? c : { valor: c, tipo: tipoColumna };
  if (valor === null || valor === undefined || valor === '') return { texto: '—', numerico: false };
  if (typeof valor === 'string') {
    return { texto: seguro(tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? fechaCorta(valor) : valor), numerico: false };
  }
  switch (tipo) {
    case 'codigo':
      return { texto: String(valor), numerico: true };
    case 'decimal':
      return { texto: numero(valor, 2), numerico: true };
    case 'moneda':
      return { texto: `$ ${numero(valor, 0)}`, numerico: true };
    case 'porcentaje':
      return { texto: `${numero(valor, 1)} %`, numerico: true };
    default:
      return { texto: numero(valor, Number.isInteger(valor) ? 0 : 2), numerico: true };
  }
}

export function reporteAPdf(r: Reporte, e: Encabezado): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: MARGEN, bufferPages: true, info: { Title: r.titulo, Author: 'Colbeef' } });
  const partes: Buffer[] = [];
  doc.on('data', (b: Buffer) => partes.push(b));
  const fin = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(partes))));

  const ancho = doc.page.width - MARGEN * 2;
  const limite = () => doc.page.height - MARGEN - 18;

  const encabezadoPagina = () => {
    doc.font('Helvetica').fontSize(7).fillColor('#6b7280').text('COLBEEF · CONTROL OPERATIVO DE BÁSCULA Y CORRALES', MARGEN, MARGEN, { width: ancho });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(VERDE).text(seguro(r.titulo.toUpperCase()), MARGEN, doc.y + 1, { width: ancho });
    doc.font('Helvetica').fontSize(8).fillColor('#374151').text(`Periodo: ${r.periodo}`, MARGEN, doc.y + 1, { width: ancho });
    const y = doc.y + 4;
    doc.moveTo(MARGEN, y).lineTo(MARGEN + ancho, y).lineWidth(0.8).strokeColor(VERDE).stroke();
    doc.y = y + 6;
  };
  doc.on('pageAdded', encabezadoPagina);
  encabezadoPagina();

  for (const aviso of r.avisos) {
    doc.font('Helvetica').fontSize(7.5);
    const h = doc.heightOfString(seguro(aviso), { width: ancho - 10 }) + 6;
    doc.rect(MARGEN, doc.y, ancho, h).fill('#fef3c7');
    doc.fillColor('#92400e').text(`Aviso: ${seguro(aviso)}`, MARGEN + 5, doc.y + 3, { width: ancho - 10 });
    doc.y += 4;
  }

  for (const s of r.secciones) dibujarSeccion(doc, s, ancho, limite);

  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i);
    // Sin margen inferior temporal: escribir en el pie no debe crear páginas nuevas.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - MARGEN - 8;
    doc.font('Helvetica').fontSize(6.5).fillColor('#6b7280');
    doc.text(seguro(`Generado por ${e.generadoPor} el ${fechaHoraBogota(e.generadoEn)}`), MARGEN, y, { width: ancho / 2, lineBreak: false });
    doc.text(`Página ${i + 1} de ${paginas.count}`, MARGEN + ancho / 2, y, { width: ancho / 2, align: 'right', lineBreak: false });
  }
  doc.end();
  return fin;
}

function anchosColumnas(doc: PDFKit.PDFDocument, s: Seccion): number[] {
  doc.font('Helvetica').fontSize(FUENTE);
  return s.columnas.map((c, i) => {
    const palabras = c.titulo.split(/\s+/).map((p) => doc.font('Helvetica-Bold').widthOfString(seguro(p)));
    doc.font('Helvetica');
    let contenido = 0;
    for (const f of [...s.filas.slice(0, 400), ...(s.totales ? [s.totales] : [])]) {
      contenido = Math.max(contenido, doc.widthOfString(textoCelda(f[i] ?? null, c.tipo).texto));
    }
    const minimo = Math.max(...palabras, 18);
    const maximo = c.tipo === 'texto' ? 190 : 80;
    return Math.min(Math.max(minimo, contenido), maximo) + RELLENO * 2;
  });
}

/** Divide las columnas en bloques que caben en el ancho de página, repitiendo las columnas fijas. */
function bloques(anchos: number[], fijas: number, disponible: number): number[][] {
  const total = anchos.reduce((a, b) => a + b, 0);
  if (total <= disponible || fijas === 0) return [anchos.map((_, i) => i)];
  const base = anchos.slice(0, fijas).reduce((a, b) => a + b, 0);
  const resultado: number[][] = [];
  let actual: number[] = [];
  let usado = base;
  for (let i = fijas; i < anchos.length; i++) {
    if (actual.length && usado + anchos[i]! > disponible) {
      resultado.push([...Array(fijas).keys(), ...actual]);
      actual = [];
      usado = base;
    }
    actual.push(i);
    usado += anchos[i]!;
  }
  if (actual.length) resultado.push([...Array(fijas).keys(), ...actual]);
  return resultado;
}

/** Ajusta los anchos al espacio disponible: primero se estrechan las columnas de texto (que ajustan línea). */
function ajustar(anchos: number[], columnas: Columna[], disponible: number): number[] {
  const total = anchos.reduce((a, b) => a + b, 0);
  if (total <= disponible) {
    const extra = (disponible - total) / anchos.length;
    return total > disponible * 0.6 ? anchos.map((a) => a + extra) : anchos;
  }
  const texto = anchos.reduce((a, w, i) => a + (columnas[i]!.tipo === 'texto' ? w : 0), 0);
  const exceso = total - disponible;
  if (texto > exceso + 40) {
    const factor = (texto - exceso) / texto;
    return anchos.map((w, i) => (columnas[i]!.tipo === 'texto' ? w * factor : w));
  }
  return anchos.map((w) => (w * disponible) / total);
}

function dibujarSeccion(doc: PDFKit.PDFDocument, s: Seccion, ancho: number, limite: () => number) {
  const anchosBase = anchosColumnas(doc, s);
  for (const [n, indices] of bloques(anchosBase, s.columnasFijas ?? 0, ancho).entries()) {
    const columnas = indices.map((i) => s.columnas[i]!);
    const anchos = ajustar(
      indices.map((i) => anchosBase[i]!),
      columnas,
      ancho,
    );
    const filas = s.filas.map((f) => indices.map((i) => f[i] ?? null));
    const totales = s.totales ? indices.map((i) => s.totales![i] ?? null) : undefined;
    const titulo = n > 0 ? `${s.titulo} (continuación)` : s.titulo;

    const alturaCabecera = () => {
      doc.font('Helvetica-Bold').fontSize(FUENTE);
      return Math.max(...columnas.map((c, i) => doc.heightOfString(seguro(c.titulo), { width: anchos[i]! - RELLENO * 2 }))) + RELLENO * 2;
    };
    const dibujarTitulo = (t: string) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(VERDE).text(seguro(t), doc.page.margins.left, doc.y + 6, { width: ancho });
      doc.y += 2;
    };
    const dibujarCabecera = () => {
      const h = alturaCabecera();
      let x = doc.page.margins.left;
      const y = doc.y;
      doc.rect(x, y, anchos.reduce((a, b) => a + b, 0), h).fill(VERDE);
      doc.font('Helvetica-Bold').fontSize(FUENTE).fillColor('#ffffff');
      columnas.forEach((c, i) => {
        doc.text(seguro(c.titulo), x + RELLENO, y + RELLENO, { width: anchos[i]! - RELLENO * 2, align: 'center' });
        x += anchos[i]!;
      });
      doc.y = y + h;
    };
    const dibujarFila = (fila: Celda[], estilo: 'normal' | 'par' | 'total') => {
      doc.font(estilo === 'total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(FUENTE);
      const textos = fila.map((c, i) => textoCelda(c, columnas[i]!.tipo));
      const h = Math.max(...textos.map((t, i) => doc.heightOfString(t.texto, { width: anchos[i]! - RELLENO * 2 }))) + RELLENO * 2;
      if (doc.y + h > limite()) {
        doc.addPage();
        dibujarTitulo(`${titulo} (continuación)`);
        dibujarCabecera();
        doc.font(estilo === 'total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(FUENTE);
      }
      const y = doc.y;
      const totalAncho = anchos.reduce((a, b) => a + b, 0);
      if (estilo !== 'normal') doc.rect(doc.page.margins.left, y, totalAncho, h).fill(estilo === 'total' ? '#e8f1ec' : '#f5f6f7');
      let x = doc.page.margins.left;
      doc.fillColor('#111827');
      textos.forEach((t, i) => {
        doc.text(t.texto, x + RELLENO, y + RELLENO, { width: anchos[i]! - RELLENO * 2, align: t.texto === '—' ? 'center' : t.numerico ? 'right' : 'left' });
        x += anchos[i]!;
      });
      doc.moveTo(doc.page.margins.left, y + h).lineTo(doc.page.margins.left + totalAncho, y + h).lineWidth(0.3).strokeColor('#d1d5db').stroke();
      doc.y = y + h;
    };

    if (doc.y + 50 > limite()) doc.addPage();
    dibujarTitulo(titulo);
    dibujarCabecera();
    if (!filas.length) {
      doc.font('Helvetica-Oblique').fontSize(FUENTE).fillColor('#6b7280').text('Sin registros en el periodo.', doc.page.margins.left + RELLENO, doc.y + RELLENO);
      doc.y += 4;
    }
    filas.forEach((f, i) => dibujarFila(f, i % 2 ? 'par' : 'normal'));
    if (totales && filas.length) dibujarFila(totales, 'total');
    if (s.nota && n === 0) {
      doc.font('Helvetica-Oblique').fontSize(6.5).fillColor('#6b7280').text(seguro(s.nota), doc.page.margins.left, doc.y + 2, { width: ancho });
    }
    doc.y += 4;
  }
}
