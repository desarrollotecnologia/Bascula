import { z } from 'zod';
import { CODIGOS_TIPO_PARADA, LISTA_PERMISOS, OPCIONES_CUARENTENA, type Permiso, validarPoliticaPassword } from './catalogos';
import { ESTADOS_PESO } from './novedades';

export const fechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD).');
export const mesSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Mes inválido (AAAA-MM).');
export const horaSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (HH:MM, 24 horas).');

const entero = (max = 1_000_000) => z.number().int('Debe ser un número entero.').min(0, 'No puede ser negativo.').max(max);
const enteroOpcional = (max?: number) => entero(max).nullable();
const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v ? v : null));

export const cierreSchema = z.object({
  version: z.number().int().min(0),
  codInicial: enteroOpcional(99_999_999),
  codFinal: enteroOpcional(99_999_999),
  pesadosFicho: enteroOpcional(),
  pesadosTotal: enteroOpcional(),
  dineroCaja: z.number().min(0, 'No puede ser negativo.').max(1_000_000_000_000).nullable(),
  animalesMas24h: enteroOpcional(),
  animalesMas48h: enteroOpcional(),
  pesadosAutorizados: enteroOpcional(),
  totalBeneficio: enteroOpcional(),
  cambiosPesos: enteroOpcional(),
  minutosCalibracion: enteroOpcional(1440),
  observaciones: textoOpcional(2000),
});
export type CierreEntrada = z.infer<typeof cierreSchema>;

export const apartadoSchema = z.object({
  hora: z.preprocess((v) => (v === '' || v === undefined ? null : v), horaSchema.nullable()),
  caliente: entero(10_000),
  cava: entero(10_000),
  observacion: textoOpcional(300).optional().default(null),
});
export type ApartadoEntrada = z.infer<typeof apartadoSchema>;

export const tiempoFranjaSchema = z.object({
  franjaId: z.number().int().positive(),
  animalesDia: enteroOpcional(10_000),
  animalesPesados: enteroOpcional(10_000),
  minutosPesaje: enteroOpcional(240),
  minutosNoPesaje: enteroOpcional(240),
  observaciones: textoOpcional(300),
});
export const tiemposSchema = z.object({ filas: z.array(tiempoFranjaSchema).max(48) });
export type TiempoFranjaEntrada = z.infer<typeof tiempoFranjaSchema>;

export const paradaSchema = z.object({
  tipo: z.enum(CODIGOS_TIPO_PARADA),
  motivo: z.string().trim().min(1, 'El motivo es obligatorio.').max(200),
  horaInicio: horaSchema.nullable().optional().default(null),
  duracionMin: entero(1440).min(1, 'La duración debe ser mayor que cero.'),
  observaciones: textoOpcional(500).optional().default(null),
});
export type ParadaEntrada = z.infer<typeof paradaSchema>;

export const pesoMedidoSchema = z
  .object({
    estado: z.enum(ESTADOS_PESO),
    valor: z.number().int('El peso debe ser un número entero de kg.').positive('El peso debe ser mayor que cero.').max(200_000).nullable(),
    detalle: z
      .string()
      .regex(/^\d+(\+\d+)+$/, 'Parciales inválidos.')
      .max(200)
      .nullable()
      .optional()
      .default(null),
  })
  .refine((p) => (p.estado === 'VALOR') === (p.valor !== null), {
    message: 'Un peso registrado necesita valor; ND, NO y pendiente no llevan valor.',
    path: ['valor'],
  })
  .refine((p) => !p.detalle || p.detalle.split('+').reduce((a, x) => a + Number(x), 0) === p.valor, {
    message: 'La suma de los parciales no coincide con el peso.',
    path: ['detalle'],
  });

export const novedadSchema = z.object({
  propietario: z
    .string()
    .trim()
    .min(1, 'El propietario es obligatorio.')
    .max(120)
    .transform((v) => v.toUpperCase()),
  cuarentena: z.enum(OPCIONES_CUARENTENA).nullable(),
  camionero: pesoMedidoSchema,
  cbf: pesoMedidoSchema.refine((p) => p.estado === 'VALOR', { message: 'El peso CBF es obligatorio.', path: ['valor'] }),
  repesaje: pesoMedidoSchema,
  numAnimales: entero(1_000).min(1, 'Debe haber al menos un animal.'),
  observaciones: textoOpcional(500).optional().default(null),
});
export type NovedadEntrada = z.infer<typeof novedadSchema>;

export const filtroNovedadesSchema = z
  .object({
    desde: fechaSchema,
    hasta: fechaSchema,
    propietario: z.string().trim().max(120).optional(),
    cuarentena: z.enum([...OPCIONES_CUARENTENA, 'PENDIENTE']).optional(),
    estado: z.enum(['CALCULADA', 'PENDIENTE', 'SIN_COMPARACION', 'FUERA_LIMITE']).optional(),
  })
  .refine((f) => f.desde <= f.hasta, { message: 'La fecha inicial debe ser anterior a la final.', path: ['hasta'] })
  .refine((f) => Date.parse(f.hasta) - Date.parse(f.desde) <= 400 * 86_400_000, {
    message: 'El rango máximo de consulta es de 400 días.',
    path: ['hasta'],
  });

export const anioSchema = z.string().regex(/^\d{4}$/, 'Año inválido (AAAA).');

export const periodoSchema = z
  .object({ desde: fechaSchema, hasta: fechaSchema })
  .refine((f) => f.desde <= f.hasta, { message: 'La fecha inicial debe ser anterior a la final.', path: ['hasta'] })
  .refine((f) => Date.parse(f.hasta) - Date.parse(f.desde) <= 400 * 86_400_000, {
    message: 'El rango máximo de consulta es de 400 días.',
    path: ['hasta'],
  });

export const parametroEntradaSchema = z.object({
  valor: z.unknown(),
  vigenteDesde: fechaSchema,
});

export const reaperturaSchema = z.object({
  motivo: z.string().trim().min(5, 'Indique el motivo de la reapertura (mínimo 5 caracteres).').max(500),
});

export const loginSchema = z.object({
  usuario: z.string().trim().min(1, 'Ingrese el usuario.').max(60),
  password: z.string().min(1, 'Ingrese la contraseña.').max(200),
});

export const confirmarCierreSchema = z.object({
  justificacion: z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
});
export const MINIMO_JUSTIFICACION = 10;

const passwordSchema = z.string().superRefine((p, ctx) => {
  const error = validarPoliticaPassword(p);
  if (error) ctx.addIssue({ code: 'custom', message: error });
});

export const usuarioCrearSchema = z.object({
  usuario: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,60}$/, 'Use de 3 a 60 caracteres: letras, números, punto, guion o guion bajo.'),
  nombre: z.string().trim().min(3, 'Ingrese el nombre completo.').max(150),
  rolId: z.number().int().positive('Seleccione un rol.'),
  password: passwordSchema,
});
export type UsuarioCrear = z.infer<typeof usuarioCrearSchema>;

export const usuarioActualizarSchema = z.object({
  nombre: z.string().trim().min(3, 'Ingrese el nombre completo.').max(150),
  rolId: z.number().int().positive('Seleccione un rol.'),
  activo: z.boolean(),
});
export type UsuarioActualizar = z.infer<typeof usuarioActualizarSchema>;

export const restablecerPasswordSchema = z.object({ password: passwordSchema });
export const cambiarPasswordSchema = z
  .object({ actual: z.string().min(1, 'Ingrese la contraseña actual.').max(200), nueva: passwordSchema })
  .refine((d) => d.actual !== d.nueva, { message: 'La nueva contraseña debe ser distinta de la actual.', path: ['nueva'] });

export const rolSchema = z.object({
  codigo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{3,40}$/, 'Use de 3 a 40 caracteres: letras, números o guion bajo.'),
  nombre: z.string().trim().min(3).max(100),
});
export const rolPermisosSchema = z.object({ permisos: z.array(z.enum(LISTA_PERMISOS as [Permiso, ...Permiso[]])).max(50) });

export const filtroAuditoriaSchema = z.object({
  desde: fechaSchema,
  hasta: fechaSchema,
  usuarioId: z.coerce.number().int().positive().optional(),
  entidad: z.string().trim().max(40).optional(),
  fechaJornada: fechaSchema.optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type FiltroAuditoria = z.infer<typeof filtroAuditoriaSchema>;
