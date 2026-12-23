import { z } from 'zod';

/**
 * Parámetros operativos editables sin modificar el código. Cada valor tiene una fecha de vigencia,
 * de modo que cambiar una meta no altera los indicadores de días anteriores.
 */

export const MODOS_OPERATIVIDAD = ['PESAJE_SOBRE_TOTAL', 'DESCONTANDO_PARADAS'] as const;
export type ModoOperatividad = (typeof MODOS_OPERATIVIDAD)[number];

export const MODOS_CUMPLIMIENTO = ['VELOCIDAD_SOBRE_META', 'PROMEDIO_FRANJAS', 'META_DIARIA'] as const;
export type ModoCumplimiento = (typeof MODOS_CUMPLIMIENTO)[number];

export const COMPARACIONES_PRINCIPALES = ['CAMIONERO', 'REPESAJE'] as const;
export type ComparacionPrincipal = (typeof COMPARACIONES_PRINCIPALES)[number];

export interface ConfiguracionOperativa {
  metaAnimalesHora: number | null;
  metaAnimalesDia: number | null;
  metaOperatividadPct: number | null;
  modoOperatividad: ModoOperatividad;
  modoCumplimiento: ModoCumplimiento;
  comparacionPrincipal: ComparacionPrincipal;
  limiteDiferenciaKgBovino: number | null;
  limiteDiferenciaKgTotal: number | null;
}
export type ClaveParametro = keyof ConfiguracionOperativa;

interface OpcionParametro {
  valor: string;
  etiqueta: string;
}

export interface DefinicionParametro {
  clave: ClaveParametro;
  grupo: 'Metas' | 'Fórmulas' | 'Novedades de báscula';
  etiqueta: string;
  descripcion: string;
  /** De dónde sale el valor por defecto (trazabilidad frente al Excel). */
  origen: string;
  /** El valor por defecto aún debe confirmarlo el área operativa. */
  pendienteConfirmar: boolean;
  tipo: 'numero' | 'opcion';
  unidad?: string;
  opciones?: OpcionParametro[];
  /** null = parámetro desactivado (el indicador o la alerta no se calcula). */
  admiteVacio: boolean;
}

export const PARAMETROS: DefinicionParametro[] = [
  {
    clave: 'metaAnimalesHora',
    grupo: 'Metas',
    etiqueta: 'Meta de pesaje por hora',
    descripcion: 'Animales que se esperan pesar en una hora de operación. Base del porcentaje de cumplimiento.',
    origen: 'Excel 2025 (OP. CORRALES): CUMP % = animales pesados de la franja ÷ 75 × 100.',
    pendienteConfirmar: false,
    tipo: 'numero',
    unidad: 'animales/h',
    admiteVacio: true,
  },
  {
    clave: 'metaAnimalesDia',
    grupo: 'Metas',
    etiqueta: 'Meta diaria de animales pesados',
    descripcion: 'Solo se usa con el modo de cumplimiento «Meta diaria».',
    origen: 'No existe en el Excel. Vacío hasta que se defina.',
    pendienteConfirmar: true,
    tipo: 'numero',
    unidad: 'animales',
    admiteVacio: true,
  },
  {
    clave: 'metaOperatividadPct',
    grupo: 'Metas',
    etiqueta: 'Meta de operatividad',
    descripcion: 'Si se define, los días por debajo de esta meta se señalan en los indicadores.',
    origen: 'No existe en el Excel. Vacío hasta que se defina.',
    pendienteConfirmar: true,
    tipo: 'numero',
    unidad: '%',
    admiteVacio: true,
  },
  {
    clave: 'modoOperatividad',
    grupo: 'Fórmulas',
    etiqueta: 'Fórmula de operatividad',
    descripcion: 'Cómo se calcula el porcentaje de operatividad del día y del mes.',
    origen: 'La fila «OPERATIVIDAD» del Excel 2026 no tiene fórmula. Valor provisional.',
    pendienteConfirmar: true,
    tipo: 'opcion',
    opciones: [
      { valor: 'PESAJE_SOBRE_TOTAL', etiqueta: 'Minutos de pesaje ÷ tiempo total operativo × 100' },
      { valor: 'DESCONTANDO_PARADAS', etiqueta: '(Tiempo operativo − paradas) ÷ tiempo operativo × 100' },
    ],
    admiteVacio: false,
  },
  {
    clave: 'modoCumplimiento',
    grupo: 'Fórmulas',
    etiqueta: 'Fórmula de cumplimiento diario',
    descripcion: 'El cumplimiento por franja siempre es animales pesados ÷ meta de la franja × 100.',
    origen: 'Excel 2025: por franja = pesados ÷ 75 × 100; el total diario figuraba «N/D». Valor provisional.',
    pendienteConfirmar: true,
    tipo: 'opcion',
    opciones: [
      { valor: 'VELOCIDAD_SOBRE_META', etiqueta: 'Velocidad del día ÷ meta por hora × 100' },
      { valor: 'PROMEDIO_FRANJAS', etiqueta: 'Promedio del cumplimiento de las franjas con pesaje' },
      { valor: 'META_DIARIA', etiqueta: 'Total pesados en pie ÷ meta diaria × 100' },
    ],
    admiteVacio: false,
  },
  {
    clave: 'comparacionPrincipal',
    grupo: 'Novedades de báscula',
    etiqueta: 'Diferencia principal cuando hay camionero y repesaje',
    descripcion: 'Ambas diferencias se calculan y se muestran; esta define la «Dif. kg» y el promedio por bovino.',
    origen: 'Última fórmula del Excel: SI(camionero="NO"; repesaje − CBF; CBF − camionero). Valor provisional.',
    pendienteConfirmar: true,
    tipo: 'opcion',
    opciones: [
      { valor: 'CAMIONERO', etiqueta: 'CBF − peso camionero' },
      { valor: 'REPESAJE', etiqueta: 'Repesaje − CBF' },
    ],
    admiteVacio: false,
  },
  {
    clave: 'limiteDiferenciaKgBovino',
    grupo: 'Novedades de báscula',
    etiqueta: 'Límite de diferencia por bovino',
    descripcion: 'Se alerta cuando el promedio de diferencia por bovino (en valor absoluto) supera este límite.',
    origen: 'El Excel no define límites. Vacío = sin alerta.',
    pendienteConfirmar: true,
    tipo: 'numero',
    unidad: 'kg/bovino',
    admiteVacio: true,
  },
  {
    clave: 'limiteDiferenciaKgTotal',
    grupo: 'Novedades de báscula',
    etiqueta: 'Límite de diferencia por pesaje',
    descripcion: 'Se alerta cuando la diferencia total del pesaje (en valor absoluto) supera este límite.',
    origen: 'El Excel no define límites. Vacío = sin alerta.',
    pendienteConfirmar: true,
    tipo: 'numero',
    unidad: 'kg',
    admiteVacio: true,
  },
];

export const CONFIGURACION_POR_DEFECTO: ConfiguracionOperativa = {
  metaAnimalesHora: 75,
  metaAnimalesDia: null,
  metaOperatividadPct: null,
  modoOperatividad: 'PESAJE_SOBRE_TOTAL',
  modoCumplimiento: 'VELOCIDAD_SOBRE_META',
  comparacionPrincipal: 'CAMIONERO',
  limiteDiferenciaKgBovino: null,
  limiteDiferenciaKgTotal: null,
};

/** Texto legible de la opción elegida en un parámetro de tipo «opción». */
export function etiquetaOpcion(clave: ClaveParametro, valor: unknown): string {
  return PARAMETROS.find((p) => p.clave === clave)?.opciones?.find((o) => o.valor === valor)?.etiqueta ?? String(valor);
}

const numeroParametro = (max: number) => z.number().positive('Debe ser mayor que cero.').max(max).nullable();

export const ESQUEMAS_PARAMETRO: Record<ClaveParametro, z.ZodType> = {
  metaAnimalesHora: numeroParametro(10_000),
  metaAnimalesDia: numeroParametro(100_000),
  metaOperatividadPct: numeroParametro(100),
  modoOperatividad: z.enum(MODOS_OPERATIVIDAD),
  modoCumplimiento: z.enum(MODOS_CUMPLIMIENTO),
  comparacionPrincipal: z.enum(COMPARACIONES_PRINCIPALES),
  limiteDiferenciaKgBovino: numeroParametro(10_000),
  limiteDiferenciaKgTotal: numeroParametro(1_000_000),
};

export const CLAVES_PARAMETRO = PARAMETROS.map((p) => p.clave) as [ClaveParametro, ...ClaveParametro[]];

/** Combina los valores guardados con los valores por defecto, descartando claves desconocidas o inválidas. */
export function resolverConfiguracion(valores: Partial<Record<string, unknown>>): ConfiguracionOperativa {
  const config: Record<string, unknown> = { ...CONFIGURACION_POR_DEFECTO };
  for (const clave of CLAVES_PARAMETRO) {
    if (!(clave in valores)) continue;
    const r = ESQUEMAS_PARAMETRO[clave].safeParse(valores[clave]);
    if (r.success) config[clave] = r.data;
  }
  return config as unknown as ConfiguracionOperativa;
}
