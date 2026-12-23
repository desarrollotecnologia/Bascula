type Celda = string | number | null | undefined;

const celda = (v: Celda) => {
  if (v === null || v === undefined) return '';
  const texto = typeof v === 'number' ? String(v).replace('.', ',') : v;
  return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

/** Descarga un CSV separado por «;» con BOM, que Excel en español abre directamente con tildes y decimales. */
export function descargarCsv(nombre: string, encabezados: string[], filas: Celda[][]) {
  const contenido = [encabezados, ...filas].map((f) => f.map(celda).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${contenido}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombre}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
