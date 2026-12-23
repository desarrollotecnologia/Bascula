import type { ComparacionPrincipal, ConfiguracionOperativa } from './configuracion';

/**
 * Estado de un peso en el seguimiento de básculas. En el Excel aparecen números, «ND» (no disponible),
 * «NO» (no se realizó, típico del repesaje) y celdas vacías. Ninguno de los estados sin valor equivale a cero.
 */
export const ESTADOS_PESO = ['VALOR', 'ND', 'NO', 'PENDIENTE'] as const;
export type EstadoPeso = (typeof ESTADOS_PESO)[number];

export const ETIQUETAS_ESTADO_PESO: Record<EstadoPeso, string> = {
  VALOR: 'Pesado',
  ND: 'No disponible',
  NO: 'No se realizó',
  PENDIENTE: 'Pendiente',
};

export interface PesoMedido {
  estado: EstadoPeso;
  /** Kilogramos; solo existe cuando estado = VALOR. */
  valor: number | null;
  /** Pesos parciales tal como se digitaron, p. ej. «4533+2253». */
  detalle: string | null;
}

export const PESO_PENDIENTE: PesoMedido = { estado: 'PENDIENTE', valor: null, detalle: null };

export type ResultadoLecturaPeso = { ok: true; peso: PesoMedido } | { ok: false; error: string };

/**
 * Interpreta lo que el usuario digita en un campo de peso:
 * vacío → pendiente; «ND» / «NO» → estado; «4885» → valor; «4533+2253» → suma de parciales.
 * Los separadores de miles («4.885») se ignoran.
 */
export function leerPeso(texto: string): ResultadoLecturaPeso {
  const limpio = texto.trim().toUpperCase().replace(/\s+/g, '');
  if (!limpio) return { ok: true, peso: PESO_PENDIENTE };
  if (limpio === 'ND' || limpio === 'NO') return { ok: true, peso: { estado: limpio, valor: null, detalle: null } };
  const partes = limpio.split('+');
  if (partes.some((p) => !/^\d{1,3}(\.\d{3})*$|^\d+$/.test(p))) {
    return { ok: false, error: 'Digite kilogramos enteros, una suma de parciales (4533+2253), ND o NO.' };
  }
  const numeros = partes.map((p) => Number(p.replace(/\./g, '')));
  const valor = numeros.reduce((a, b) => a + b, 0);
  if (valor <= 0) return { ok: false, error: 'El peso debe ser mayor que cero.' };
  return { ok: true, peso: { estado: 'VALOR', valor, detalle: numeros.length > 1 ? numeros.join('+') : null } };
}

export function textoPeso(p: PesoMedido): string {
  if (p.estado === 'VALOR') return p.detalle ?? String(p.valor ?? '');
  return p.estado === 'PENDIENTE' ? '' : p.estado;
}

export type TipoComparacion = 'CAMIONERO_CBF' | 'CBF_REPESAJE' | 'AMBAS' | 'NINGUNA';
export type EstadoCalculoNovedad = 'CALCULADA' | 'PENDIENTE' | 'SIN_COMPARACION';

export interface CalculoNovedad {
  /** CBF − peso camionero. */
  difCamioneroKg: number | null;
  /** Repesaje − CBF. */
  difRepesajeKg: number | null;
  tipoComparacion: TipoComparacion;
  /** Diferencia principal (la «DIF KG» del Excel). */
  diferenciaKg: number | null;
  baseDiferencia: ComparacionPrincipal | null;
  promedioPorBovino: number | null;
  estado: EstadoCalculoNovedad;
  fueraDeLimite: boolean;
  /** Explicación legible del cálculo (o de por qué no se pudo calcular). */
  explicacion: string;
}

export interface EntradaCalculoNovedad {
  camionero: PesoMedido;
  cbf: PesoMedido;
  repesaje: PesoMedido;
  numAnimales: number | null;
}

const esValor = (p: PesoMedido): p is PesoMedido & { valor: number } =>
  p.estado === 'VALOR' && typeof p.valor === 'number' && Number.isFinite(p.valor);

export function calcularNovedad(
  n: EntradaCalculoNovedad,
  config: Pick<ConfiguracionOperativa, 'comparacionPrincipal' | 'limiteDiferenciaKgBovino' | 'limiteDiferenciaKgTotal'>,
): CalculoNovedad {
  const cbf = esValor(n.cbf) ? n.cbf.valor : null;
  const difCamioneroKg = cbf !== null && esValor(n.camionero) ? cbf - n.camionero.valor : null;
  const difRepesajeKg = cbf !== null && esValor(n.repesaje) ? n.repesaje.valor - cbf : null;

  const tipoComparacion: TipoComparacion =
    difCamioneroKg !== null && difRepesajeKg !== null
      ? 'AMBAS'
      : difCamioneroKg !== null
        ? 'CAMIONERO_CBF'
        : difRepesajeKg !== null
          ? 'CBF_REPESAJE'
          : 'NINGUNA';

  let baseDiferencia: ComparacionPrincipal | null = null;
  if (tipoComparacion === 'AMBAS') baseDiferencia = config.comparacionPrincipal;
  else if (tipoComparacion === 'CAMIONERO_CBF') baseDiferencia = 'CAMIONERO';
  else if (tipoComparacion === 'CBF_REPESAJE') baseDiferencia = 'REPESAJE';

  const diferenciaKg = baseDiferencia === 'CAMIONERO' ? difCamioneroKg : baseDiferencia === 'REPESAJE' ? difRepesajeKg : null;
  const animalesValidos = typeof n.numAnimales === 'number' && n.numAnimales > 0;
  const promedioPorBovino = diferenciaKg !== null && animalesValidos ? diferenciaKg / n.numAnimales! : null;

  let estado: EstadoCalculoNovedad;
  let explicacion: string;
  if (diferenciaKg !== null) {
    estado = 'CALCULADA';
    explicacion = baseDiferencia === 'CAMIONERO' ? 'CBF − peso camionero' : 'Repesaje − CBF';
    if (tipoComparacion === 'AMBAS') explicacion += ' (hay camionero y repesaje: se muestran ambas diferencias)';
    if (!animalesValidos) explicacion += '; sin número de animales no se calcula el promedio';
  } else if (cbf === null) {
    estado = n.cbf.estado === 'PENDIENTE' ? 'PENDIENTE' : 'SIN_COMPARACION';
    explicacion = 'Falta el peso CBF.';
  } else if (n.camionero.estado === 'PENDIENTE' || n.repesaje.estado === 'PENDIENTE') {
    estado = 'PENDIENTE';
    explicacion = 'Falta registrar el peso camionero o el repesaje (o marcarlos como ND / NO).';
  } else {
    estado = 'SIN_COMPARACION';
    explicacion = `Sin peso de comparación: camionero ${n.camionero.estado}, repesaje ${n.repesaje.estado}.`;
  }

  const fueraDeLimite =
    (config.limiteDiferenciaKgTotal !== null && diferenciaKg !== null && Math.abs(diferenciaKg) > config.limiteDiferenciaKgTotal) ||
    (config.limiteDiferenciaKgBovino !== null &&
      promedioPorBovino !== null &&
      Math.abs(promedioPorBovino) > config.limiteDiferenciaKgBovino);

  return { difCamioneroKg, difRepesajeKg, tipoComparacion, diferenciaKg, baseDiferencia, promedioPorBovino, estado, fueraDeLimite, explicacion };
}

export const ETIQUETAS_COMPARACION: Record<TipoComparacion, string> = {
  CAMIONERO_CBF: 'Camionero vs CBF',
  CBF_REPESAJE: 'CBF vs repesaje',
  AMBAS: 'Camionero, CBF y repesaje',
  NINGUNA: 'Sin comparación',
};
