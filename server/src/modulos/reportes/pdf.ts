import PDFDocument from 'pdfkit';
import { type Celda, type Columna, type Encabezado, fechaCorta, fechaHoraBogota, type Reporte, type Seccion, type TipoColumna } from './modelo';

const MARCA = '#9b1c23';
const MARCA_OSCURA = '#74141a';
const MARCA_SUAVE = '#fbeaea';
const FILA_PAR = '#f7f5f5';
const TINTA = '#1c2024';
const TINTA_SUAVE = '#4a525a';
const LINEA = '#e1e4e8';
const MARGEN = 28;
const ALTO_ENCABEZADO = 62;
const FUENTE = 7.5;
const RELLENO = 4;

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
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: ALTO_ENCABEZADO + 10, bottom: 36, left: MARGEN, right: MARGEN },
    bufferPages: true,
    info: { Title: r.titulo, Author: 'Colbeef' },
  });
  const partes: Buffer[] = [];
  doc.on('data', (b: Buffer) => partes.push(b));
  const fin = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(partes))));

  const ancho = doc.page.width - MARGEN * 2;
  const limite = () => doc.page.height - 36;

  const encabezadoPagina = () => {
    doc.save();
    doc.rect(0, 0, doc.page.width, ALTO_ENCABEZADO).fill(MARCA);
    doc.rect(0, ALTO_ENCABEZADO, doc.page.width, 4).fill(MARCA_OSCURA);
    doc.fillColor('#ffffff').font('Helvetica').fontSize(8).text('COLBEEF', MARGEN, 12, { width: ancho, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(14).text(seguro(r.titulo), MARGEN, 26, { width: ancho * 0.68, lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor('#f6d5d7').text('Control Operativo de Báscula y Corrales', MARGEN, 44, { width: ancho * 0.55, lineBreak: false });
    doc.fillColor('#ffffff').font('Helvetica').fontSize(8).text(seguro(`Periodo: ${r.periodo}`), MARGEN + ancho * 0.55, 44, { width: ancho * 0.45, align: 'right', lineBreak: false });
    doc.restore();
    doc.x = MARGEN;
    doc.y = ALTO_ENCABEZADO + 14;
  };
  doc.on('pageAdded', encabezadoPagina);
  encabezadoPagina();

  for (const aviso of r.avisos) {
    doc.font('Helvetica').fontSize(8);
    const h = doc.heightOfString(seguro(aviso), { width: ancho - 16 }) + 8;
    const y = doc.y;
    doc.rect(MARGEN, y, ancho, h).fill('#fff4e0');
    doc.rect(MARGEN, y, 3, h).fill('#a35d00');
    doc.fillColor('#a35d00').text(seguro(aviso), MARGEN + 10, y + 4, { width: ancho - 16 });
    doc.y = y + h + 6;
  }

  for (const s of r.secciones) dibujarSeccion(doc, s, ancho, limite);

  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 24;
    doc.moveTo(MARGEN, y - 6).lineTo(MARGEN + ancho, y - 6).lineWidth(0.6).strokeColor(LINEA).stroke();
    doc.font('Helvetica').fontSize(7).fillColor(TINTA_SUAVE);
    doc.text(seguro(`Generado por ${e.generadoPor} el ${fechaHoraBogota(e.generadoEn)}`), MARGEN, y, { width: ancho / 2, lineBreak: false });
    doc.text(`Página ${i + 1} de ${paginas.count}`, MARGEN + ancho / 2, y, { width: ancho / 2, align: 'right', lineBreak: false });
  }
  doc.end();
  return fin;
}

function anchosColumnas(doc: PDFKit.PDFDocument, s: Seccion, disponible: number): { anchos: number[]; pisos: number[] } {
  doc.font('Helvetica').fontSize(FUENTE);
  const medidas = s.columnas.map((c, i) => {
    doc.font('Helvetica-Bold');
    const palabras = c.titulo.split(/\s+/).map((p) => doc.widthOfString(seguro(p)));
    const tituloCompleto = doc.widthOfString(seguro(c.titulo));
    doc.font('Helvetica');
    let contenido = 0;
    for (const f of [...s.filas.slice(0, 400), ...(s.totales ? [s.totales] : [])]) {
      const texto = textoCelda(f[i] ?? null, c.tipo).texto;
      if (s.totales && f === s.totales) doc.font('Helvetica-Bold');
      contenido = Math.max(contenido, doc.widthOfString(texto));
      doc.font('Helvetica');
    }
    const palabra = Math.max(...palabras, 18);
    const maximo = c.tipo === 'texto' ? 210 : Math.max(92, contenido);
    const base = Math.min(Math.max(palabra, contenido), maximo) + RELLENO * 2;
    const amplio = Math.min(Math.max(base, Math.min(tituloCompleto, c.tipo === 'texto' ? 160 : 86) + RELLENO * 2), maximo + RELLENO * 2);
    const piso = Math.min(Math.max(contenido, c.tipo === 'texto' ? 28 : contenido), maximo) + RELLENO * 2;
    return { base, amplio, piso };
  });
  const sumaAmplia = medidas.reduce((a, m) => a + m.amplio, 0);
  const elegidas = sumaAmplia <= disponible ? medidas.map((m) => m.amplio) : medidas.map((m) => m.base);
  return { anchos: elegidas, pisos: medidas.map((m) => m.piso) };
}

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

function ajustar(anchos: number[], columnas: Columna[], disponible: number, pisos: number[]): number[] {
  const total = anchos.reduce((a, b) => a + b, 0);
  if (total <= disponible) {
    const textoLargo = columnas.some((c, i) => c.tipo === 'texto' && anchos[i]! > 140);
    const extra = (disponible - total) / anchos.length;
    return anchos.length >= 4 || total > disponible * 0.42 || textoLargo ? anchos.map((a) => a + extra) : anchos;
  }
  let actuales = [...anchos];
  let exceso = total - disponible;
  const holguraTexto = actuales.reduce((a, w, i) => a + (columnas[i]!.tipo === 'texto' ? Math.max(0, w - pisos[i]!) : 0), 0);
  if (holguraTexto > 0) {
    const recorte = Math.min(exceso, holguraTexto);
    actuales = actuales.map((w, i) => {
      if (columnas[i]!.tipo !== 'texto') return w;
      const libre = Math.max(0, w - pisos[i]!);
      return w - recorte * (libre / holguraTexto);
    });
    exceso = actuales.reduce((a, b) => a + b, 0) - disponible;
  }
  if (exceso <= 0.5) return actuales;
  const holgura = actuales.reduce((a, w, i) => a + Math.max(0, w - pisos[i]!), 0);
  if (holgura >= exceso) {
    return actuales.map((w, i) => w - exceso * (Math.max(0, w - pisos[i]!) / holgura));
  }
  const suma = actuales.reduce((a, b) => a + b, 0);
  return actuales.map((w) => (w * disponible) / suma);
}

function dibujarSeccion(doc: PDFKit.PDFDocument, s: Seccion, ancho: number, limite: () => number) {
  const { anchos: anchosBase, pisos: pisosBase } = anchosColumnas(doc, s, ancho);
  for (const [n, indices] of bloques(anchosBase, s.columnasFijas ?? 0, ancho).entries()) {
    const columnas = indices.map((i) => s.columnas[i]!);
    const anchos = ajustar(
      indices.map((i) => anchosBase[i]!),
      columnas,
      ancho,
      indices.map((i) => pisosBase[i]!),
    );
    const filas = s.filas.map((f) => indices.map((i) => f[i] ?? null));
    const totales = s.totales ? indices.map((i) => s.totales![i] ?? null) : undefined;
    const titulo = n > 0 ? `${s.titulo} (continuación)` : s.titulo;

    const alturaCabecera = () => {
      doc.font('Helvetica-Bold').fontSize(FUENTE);
      return Math.max(...columnas.map((c, i) => doc.heightOfString(seguro(c.titulo), { width: anchos[i]! - RELLENO * 2 }))) + RELLENO * 2;
    };
    const dibujarTitulo = (t: string) => {
      const y = doc.y + 8;
      doc.rect(doc.page.margins.left, y, 3, 12).fill(MARCA);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(MARCA).text(seguro(t), doc.page.margins.left + 8, y, { width: ancho - 8 });
      doc.y = y + 16;
    };
    const dibujarCabecera = () => {
      const h = alturaCabecera();
      let x = doc.page.margins.left;
      const y = doc.y;
      doc.rect(x, y, anchos.reduce((a, b) => a + b, 0), h).fill(MARCA);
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
        dibujarTitulo(titulo.endsWith('(continuación)') ? titulo : `${titulo} (continuación)`);
        dibujarCabecera();
        doc.font(estilo === 'total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(FUENTE);
      }
      const y = doc.y;
      const totalAncho = anchos.reduce((a, b) => a + b, 0);
      if (estilo === 'total') doc.rect(doc.page.margins.left, y, totalAncho, h).fill(MARCA_SUAVE);
      else if (estilo === 'par') doc.rect(doc.page.margins.left, y, totalAncho, h).fill(FILA_PAR);
      if (estilo === 'total') doc.rect(doc.page.margins.left, y, totalAncho, 1.2).fill(MARCA);
      let x = doc.page.margins.left;
      doc.fillColor(estilo === 'total' ? MARCA_OSCURA : TINTA);
      textos.forEach((t, i) => {
        doc.text(t.texto, x + RELLENO, y + RELLENO, { width: anchos[i]! - RELLENO * 2, align: t.texto === '—' ? 'center' : t.numerico ? 'right' : 'left' });
        x += anchos[i]!;
      });
      doc.moveTo(doc.page.margins.left, y + h).lineTo(doc.page.margins.left + totalAncho, y + h).lineWidth(0.4).strokeColor(LINEA).stroke();
      doc.y = y + h;
    };

    if (doc.y + 56 > limite()) doc.addPage();
    dibujarTitulo(titulo);
    dibujarCabecera();
    if (!filas.length) {
      doc.font('Helvetica-Oblique').fontSize(FUENTE).fillColor(TINTA_SUAVE).text('Sin registros en el periodo.', doc.page.margins.left + RELLENO, doc.y + 4);
      doc.y += 8;
    }
    filas.forEach((f, i) => dibujarFila(f, i % 2 ? 'par' : 'normal'));
    if (totales && filas.length) dibujarFila(totales, 'total');
    if (s.nota && n === 0) {
      doc.font('Helvetica-Oblique').fontSize(7).fillColor(TINTA_SUAVE).text(seguro(s.nota), doc.page.margins.left, doc.y + 3, { width: ancho });
    }
    doc.y += 6;
  }
}
