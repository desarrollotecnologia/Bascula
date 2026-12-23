const fmtEntero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const fmtDecimal = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const fmtMoneda = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const entero = (n: number | null | undefined) => (n === null || n === undefined ? '—' : fmtEntero.format(n));
export const decimal = (n: number | null | undefined) => (n === null || n === undefined ? '—' : fmtDecimal.format(n));
export const moneda = (n: number | null | undefined) => (n === null || n === undefined ? '—' : fmtMoneda.format(n));
export const conSigno = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${fmtDecimal.format(n)}`);
/** 200 → «3 h 20 min»; null → «—». */
export const duracion = (minutos: number | null | undefined) => {
  if (minutos === null || minutos === undefined) return '—';
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  return h ? `${fmtEntero.format(h)} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
export const porcentaje = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${fmtDecimal.format(n)} %`);

const pad = (n: number) => String(n).padStart(2, '0');

export const fechaISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hoyISO = () => fechaISO(new Date());
export const horaActual = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const aFecha = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a!, m! - 1, d!);
};
export const sumarDias = (iso: string, dias: number) => {
  const d = aFecha(iso);
  d.setDate(d.getDate() + dias);
  return fechaISO(d);
};
export const fechaLarga = (iso: string) =>
  aFecha(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const mesDe = (iso: string) => iso.slice(0, 7);
export const horaDeFechaHora = (valor: string | null) => (valor ? valor.slice(11, 16) : '');
