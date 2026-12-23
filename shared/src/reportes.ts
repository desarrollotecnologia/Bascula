import { z } from 'zod';
import { fechaSchema } from './esquemas';

export const TIPOS_REPORTE = [
  {
    codigo: 'cierre-diario',
    nombre: 'Cierre diario de operaciones',
    descripcion: 'Actividades del cierre por día (codificación, pesados, dinero en caja, beneficio, paradas). Con un solo día incluye todo el detalle registrado.',
  },
  {
    codigo: 'consolidado-mensual',
    nombre: 'Consolidado mensual',
    descripcion: 'Totales e indicadores de cada mes del periodo, con la columna TOTAL.',
  },
  {
    codigo: 'tiempos-operativos',
    nombre: 'Control de tiempos operativos',
    descripcion: 'Pesaje corrales por día (animales, tiempos, velocidad, operatividad) y comportamiento por franja horaria.',
  },
  {
    codigo: 'apartado-corrales',
    nombre: 'Comportamiento de apartado de corrales',
    descripcion: 'Registros de apartado (hora, caliente, cava) y su resumen por día.',
  },
  {
    codigo: 'indicadores',
    nombre: 'Indicadores operativos',
    descripcion: 'Indicadores diarios y del periodo frente a las metas configuradas.',
  },
  {
    codigo: 'novedades-bascula',
    nombre: 'Novedades de báscula',
    descripcion: 'Seguimiento a pesaje de básculas corrales: pesos camionero, CBF y repesaje, diferencias y promedio por bovino.',
  },
  {
    codigo: 'paradas',
    nombre: 'Control de paradas',
    descripcion: 'Paradas registradas con tipo, motivo y duración, y su resumen por tipo y motivo.',
  },
  {
    codigo: 'informe-general',
    nombre: 'Informe general de operaciones',
    descripcion: 'Resumen ejecutivo del periodo: pesaje, tiempos, indicadores, paradas, novedades y días por atender.',
  },
] as const;

export type TipoReporte = (typeof TIPOS_REPORTE)[number]['codigo'];
export const CODIGOS_REPORTE = TIPOS_REPORTE.map((t) => t.codigo) as [TipoReporte, ...TipoReporte[]];
export const FORMATOS_REPORTE = ['xlsx', 'pdf'] as const;
export type FormatoReporte = (typeof FORMATOS_REPORTE)[number];

export const solicitudReporteSchema = z
  .object({
    tipo: z.enum(CODIGOS_REPORTE, { error: 'Reporte desconocido.' }),
    desde: fechaSchema,
    hasta: fechaSchema,
    formato: z.enum(FORMATOS_REPORTE, { error: 'Formato inválido (xlsx o pdf).' }),
  })
  .refine((f) => f.desde <= f.hasta, { message: 'La fecha inicial debe ser anterior a la final.', path: ['hasta'] })
  .refine((f) => Date.parse(f.hasta) - Date.parse(f.desde) <= 400 * 86_400_000, {
    message: 'El rango máximo de un reporte es de 400 días.',
    path: ['hasta'],
  });
export type SolicitudReporte = z.infer<typeof solicitudReporteSchema>;
