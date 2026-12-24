export const ESTADOS_JORNADA = ['BORRADOR', 'CERRADO'] as const;
export type EstadoJornada = (typeof ESTADOS_JORNADA)[number];

export const TIPOS_PARADA = [
  { codigo: 'MANTENIMIENTO', nombre: 'Mantenimiento' },
  { codigo: 'CORRALES', nombre: 'Corrales' },
  { codigo: 'EMERGENCIA', nombre: 'Animales de emergencia' },
  { codigo: 'BENEFICIO', nombre: 'Beneficio' },
  { codigo: 'OTROS', nombre: 'Otros motivos' },
] as const;
export type TipoParada = (typeof TIPOS_PARADA)[number]['codigo'];
export const CODIGOS_TIPO_PARADA = TIPOS_PARADA.map((t) => t.codigo) as [TipoParada, ...TipoParada[]];

export const OPCIONES_CUARENTENA = ['SI', 'NO', 'ND'] as const;
export type Cuarentena = (typeof OPCIONES_CUARENTENA)[number];

export const OBSERVACION_NOVEDAD_POR_DEFECTO = 'SIN NOVEDAD';

/** Estado visible del cierre de un día. «Pendiente» = el día aún no tiene ningún registro. */
export type EstadoCierre = 'PENDIENTE' | 'EN_PROCESO' | 'CONFIRMADO';
export const ETIQUETA_ESTADO_CIERRE: Record<EstadoCierre, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En proceso',
  CONFIRMADO: 'Confirmado',
};
export const estadoCierre = (estado: EstadoJornada | null | undefined): EstadoCierre =>
  estado === 'CERRADO' ? 'CONFIRMADO' : estado === 'BORRADOR' ? 'EN_PROCESO' : 'PENDIENTE';

export const PERMISOS = {
  OPERACION_REGISTRAR: 'operacion.registrar',
  OPERACION_EDITAR: 'operacion.editar',
  NOVEDADES_REGISTRAR: 'novedades.registrar',
  CIERRE_CONFIRMAR: 'cierre.confirmar',
  CIERRE_REABRIR: 'cierre.reabrir',
  CIERRE_EDITAR_CONFIRMADO: 'cierre.editar_confirmado',
  INDICADORES_VER: 'indicadores.ver',
  HISTORIAL_VER: 'historial.ver',
  REPORTES_DESCARGAR: 'reportes.descargar',
  CONFIGURACION_ADMIN: 'configuracion.admin',
} as const;
export type Permiso = (typeof PERMISOS)[keyof typeof PERMISOS];

export const DESCRIPCION_PERMISOS: Record<Permiso, string> = {
  'operacion.registrar': 'Registrar operaciones (cierre, tiempos, apartados y paradas)',
  'operacion.editar': 'Editar o eliminar registros ya guardados',
  'novedades.registrar': 'Registrar novedades de báscula',
  'cierre.confirmar': 'Confirmar el cierre diario',
  'cierre.reabrir': 'Reabrir cierres confirmados',
  'cierre.editar_confirmado': 'Editar los datos de días con cierre confirmado sin reabrirlos',
  'indicadores.ver': 'Consultar indicadores',
  'historial.ver': 'Visualizar información histórica',
  'reportes.descargar': 'Descargar reportes',
  'configuracion.admin': 'Administrar configuración, usuarios, importación y auditoría',
};
export const LISTA_PERMISOS = Object.values(PERMISOS) as Permiso[];

/** Permisos que dan acceso a ver la información de un día. */
export const PERMISOS_VER_JORNADA: Permiso[] = [
  PERMISOS.OPERACION_REGISTRAR,
  PERMISOS.OPERACION_EDITAR,
  PERMISOS.NOVEDADES_REGISTRAR,
  PERMISOS.CIERRE_CONFIRMAR,
  PERMISOS.CIERRE_REABRIR,
  PERMISOS.CIERRE_EDITAR_CONFIRMADO,
  PERMISOS.HISTORIAL_VER,
];

/** Nombres legibles de los campos que aparecen en la auditoría y en los mensajes de importación. */
const ETIQUETAS_CAMPO: Record<string, string> = {
  codInicial: 'Codificación inicial',
  codFinal: 'Codificación final',
  pesadosFicho: 'Pesados de ficho',
  pesadosTotal: 'Pesados en pie total',
  dineroCaja: 'Dinero en caja',
  animalesMas24h: 'Animales con más de 24 h',
  animalesMas48h: 'Animales con más de 48 h',
  pesadosAutorizados: 'Pesados autorizados',
  totalBeneficio: 'Total beneficio',
  cambiosPesos: 'Cambios de pesos',
  minutosCalibracion: 'Tiempo de calibración',
  observaciones: 'Observaciones',
  observacion: 'Observación',
  estado: 'Estado',
  hora: 'Hora',
  caliente: 'Caliente',
  cava: 'Cava',
  tipo: 'Tipo',
  motivo: 'Motivo',
  horaInicio: 'Hora de inicio',
  duracionMin: 'Duración (min)',
  propietario: 'Propietario',
  cuarentena: 'Cuarentena',
  camionero: 'Peso camionero',
  cbf: 'Peso CBF',
  repesaje: 'Repesaje',
  numAnimales: '# animales',
  animalesDia: 'Animales del día',
  animalesPesados: 'Animales pesados',
  minutosPesaje: 'Minutos de pesaje',
  minutosNoPesaje: 'Minutos de no pesaje',
  valor: 'Valor',
  vigenteDesde: 'Vigente desde',
  nombre: 'Nombre',
  usuario: 'Usuario',
  rol: 'Rol',
  rolId: 'Rol',
  activo: 'Activo',
  permisos: 'Permisos',
  dias: 'Días',
  hash: 'Huella del archivo (SHA-256)',
  archivo: 'Archivo',
  hojas: 'Hojas de origen',
  importacionId: 'Importación',
  confirmados: 'Confirmados',
  enProceso: 'En proceso',
  novedades: 'Novedades',
  inconsistencias: 'Inconsistencias',
  errores: 'Errores',
  justificacion: 'Justificación',
  formato: 'Formato',
  desde: 'Desde',
  hasta: 'Hasta',
  antes: 'Antes',
  despues: 'Después',
  clave: 'Parámetro',
  diaConfirmado: 'Hecho sobre día confirmado',
  automatico: 'Automático',
  pendientes: 'Pendientes',
  fuente: 'Fuente',
  lote: 'Lote',
  errorSirt: 'Error al consultar SIRT',
};

export function etiquetaCampo(campo: string): string {
  const franja = /^franja(\d+)\.(.+)$/.exec(campo);
  if (franja) return `Franja ${franja[1]} · ${etiquetaCampo(franja[2]!)}`;
  return ETIQUETAS_CAMPO[campo] ?? campo;
}

/** Política de contraseñas para usuarios locales. */
export const POLITICA_PASSWORD = { minimo: 8, descripcion: 'Mínimo 8 caracteres, con al menos una letra y un número.' };
export function validarPoliticaPassword(p: string): string | null {
  if (p.length < POLITICA_PASSWORD.minimo || !/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(p) || !/\d/.test(p)) return POLITICA_PASSWORD.descripcion;
  if (p.length > 72) return 'Máximo 72 caracteres.';
  return null;
}
