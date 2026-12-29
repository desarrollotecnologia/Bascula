import type { Cuarentena, EstadoJornada, Permiso, TipoParada } from './catalogos';
import type { ConfiguracionOperativa } from './configuracion';
import type { IndicadoresDia } from './indicadores';
import type { CalculoNovedad, PesoMedido } from './novedades';

export interface UsuarioSesion {
  id: number;
  usuario: string;
  nombre: string;
  rol: string;
  permisos: Permiso[];
  /** La contraseña fue asignada por un administrador y debe cambiarse antes de continuar. */
  debeCambiarPassword: boolean;
}

export interface CierreDiario {
  codInicial: number | null;
  codFinal: number | null;
  pesadosFicho: number | null;
  pesadosTotal: number | null;
  dineroCaja: number | null;
  animalesMas24h: number | null;
  animalesMas48h: number | null;
  pesadosAutorizados: number | null;
  totalBeneficio: number | null;
  cambiosPesos: number | null;
  minutosCalibracion: number | null;
  observaciones: string | null;
}

export interface OrigenImportacion {
  importacionId: number;
  archivo: string;
  hojas: string[];
  importadoEn: string;
}

/** Datos operativos consultados en solo lectura desde la base externa SIRT (PostgreSQL). */
export interface DatosSirtDia {
  fecha: string;
  cierre: {
    codInicial: number | null;
    codFinal: number | null;
    pesadosFicho: number | null;
    pesadosTotal: number | null;
    animalesMas24h: number | null;
    animalesMas48h: number | null;
    totalBeneficio: number | null;
  };
  /** Animales pesados agrupados por hora de inicio de franja (p. ej. '08:00': 66). */
  tiemposPorHora: Record<string, number>;
  /** Minutos de pesaje por hora de inicio: de la primera a la última pesada de esa hora (máx. 60). */
  minutosPesajePorHora: Record<string, number>;
  /** Lotes de plan de faena del día para precargar Apartado de corrales (en cava; la hora la digita el operador). */
  apartados: { hora: string | null; caliente: number; cava: number; observacion: string }[];
}

/**
 * Resultado de traer los lotes de apartado de SIRT:
 * `agregados` = lotes nuevos insertados; `actualizados` = lotes ya importados cuya
 * cantidad (cava) u hora cambió en SIRT y se refrescó; `omitidos` = sin cambios.
 */
export interface ResultadoApartadosSirt {
  agregados: number;
  actualizados: number;
  omitidos: number;
  total: number;
}

/** Res activa en un corral de SIRT, con los dos nombres que SIRT guarda para esa res. */
export interface AnimalCorralSirt {
  codigo: string;
  /** Número del corral en SIRT (`corral.numeracion`), p. ej. 43, 44, 46. */
  corral: string;
  /** Nombre del corral en SIRT (`corral.identificacion`), p. ej. R-43, C-02. */
  nombreCorral: string;
  tipoCorral: string | null;
  /** Propietario del ingreso (`informacion_ingreso_detalle.id_propietario`). */
  propietarioIngreso: string | null;
  /** Empresa asociada a la res (`producto_empresa`). Puede diferir del propietario del ingreso. */
  empresaRes: string | null;
  fechaIngreso: string;
  horaIngreso: string | null;
}

export interface ConsultaCorralesSirt {
  consultadoEn: string;
  animales: AnimalCorralSirt[];
}

/** Res pesada que aún no está en plan de faena y lleva 24 h o más, con la misma regla del cierre. */
export interface AnimalPermanenciaSirt {
  codigo: string;
  horas: number;
  tramo: '24' | '48';
  /** Número del corral actual. */
  corral: string | null;
  nombreCorral: string | null;
  propietarioIngreso: string | null;
  empresaRes: string | null;
  ingreso: string | null;
}

export interface ConsultaPermanenciaSirt {
  fecha: string;
  consultadoEn: string;
  animales: AnimalPermanenciaSirt[];
}

/** Código reservado en SIRT para una res del lote. `disponible` = todavía no se ha pesado. */
export interface CodigoLotePesajeSirt {
  codigo: string;
  disponible: boolean;
  /** Sexo registrado en SIRT al pesar. Antes del pesaje viene vacío. */
  sexo: string | null;
  peso: number | null;
  /** Puesto de báscula que registró el peso. */
  puesto?: string | null;
}

/** Lote de ingreso de SIRT que todavía tiene reses sin peso en pie. */
export interface LotePesajeSirt {
  lote: number;
  propietario: string | null;
  horaIngreso: string | null;
  animales: number;
  pesados: number;
  machos: number;
  hembras: number;
  machosPorPesar: number;
  hembrasPorPesar: number;
  /** Códigos del lote, en el orden de SIRT. Antes del pesaje no están ligados a macho o hembra. */
  codigos: CodigoLotePesajeSirt[];
}

/** Pesaje en pie de la fecha, con el puesto de báscula. */
export interface PesajePuestoSirt {
  codigo: string;
  lote: number | null;
  peso: number | null;
  hora: string | null;
  puesto: string | null;
}

export interface ConsultaLotesPesajeSirt {
  fecha: string;
  consultadoEn: string;
  lotes: LotePesajeSirt[];
  pesajes?: PesajePuestoSirt[];
  /** Nombres de los puestos de pesaje en pie. */
  puestosBascula?: string[];
}

export interface Jornada extends CierreDiario {
  id: number;
  fecha: string;
  estado: EstadoJornada;
  version: number;
  cerradoPor: string | null;
  cerradoEn: string | null;
  /** Justificación escrita al confirmar un día con inconsistencias. */
  justificacionCierre: string | null;
  /** Campos del cierre que no existían en el formato del Excel importado. */
  camposNoDisponibles: (keyof CierreDiario)[];
  origen: OrigenImportacion | null;
  actualizadoEn: string;
}

export interface RolResumen {
  id: number;
  codigo: string;
  nombre: string;
  permisos: Permiso[];
  usuarios: number;
}

export interface UsuarioAdmin {
  id: number;
  usuario: string;
  nombre: string;
  rolId: number;
  rol: string;
  activo: boolean;
  debeCambiarPassword: boolean;
  ultimoAcceso: string | null;
  creadoEn: string;
}

export interface CambioCampo {
  campo: string;
  antes: unknown;
  despues: unknown;
}

export interface RegistroAuditoria {
  id: number;
  creadoEn: string;
  usuario: string | null;
  entidad: string;
  entidadId: number | null;
  fechaJornada: string | null;
  accion: string;
  ip: string | null;
  cambios: CambioCampo[];
  detalle: Record<string, unknown> | null;
}

export interface PaginaAuditoria {
  registros: RegistroAuditoria[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface Apartado {
  id: number;
  hora: string | null;
  caliente: number;
  cava: number;
  total: number;
  observacion: string | null;
}

export interface FranjaHoraria {
  id: number;
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  orden: number;
}

export interface TiempoFranja {
  franjaId: number;
  animalesDia: number | null;
  animalesPesados: number | null;
  minutosPesaje: number | null;
  minutosNoPesaje: number | null;
  observaciones: string | null;
}

export interface Parada {
  id: number;
  tipo: TipoParada;
  motivo: string;
  horaInicio: string | null;
  duracionMin: number;
  observaciones: string | null;
}

export interface NovedadBascula {
  id: number;
  fecha: string;
  propietario: string;
  /** null = pendiente de registrar (distinto de «ND»). */
  cuarentena: Cuarentena | null;
  camionero: PesoMedido;
  cbf: PesoMedido;
  repesaje: PesoMedido;
  numAnimales: number;
  observaciones: string | null;
  calculo: CalculoNovedad;
}

export interface Incidencia {
  campo: string;
  mensaje: string;
  /** Campo obligatorio sin diligenciar (a diferencia de una regla incumplida). */
  obligatorio?: boolean;
}

export interface ResultadoValidacion {
  errores: Incidencia[];
  advertencias: Incidencia[];
}

export interface DetalleJornada {
  fecha: string;
  jornada: Jornada | null;
  apartados: Apartado[];
  tiempos: TiempoFranja[];
  paradas: Parada[];
  novedades: NovedadBascula[];
  sugerencias: { codInicial: number | null };
  /** Final de codificación del día anterior (para revalidar en el cliente). */
  codFinalDiaAnterior: number | null;
  configuracion: ConfiguracionOperativa;
  validacion: ResultadoValidacion;
  indicadores: IndicadoresDia;
}

export interface ResumenDiaMes {
  fecha: string;
  estado: EstadoJornada | null;
  pesadosTotal: number | null;
  totalBeneficio: number | null;
  dineroCaja: number | null;
}

export interface ValorParametro {
  clave: string;
  valor: unknown;
  vigenteDesde: string;
  actualizadoPor: string | null;
  actualizadoEn: string;
}

export interface EstadoConfiguracion {
  fecha: string;
  vigente: ConfiguracionOperativa;
  historial: ValorParametro[];
}

export interface FiltroNovedades {
  desde: string;
  hasta: string;
  propietario?: string;
  cuarentena?: Cuarentena | 'PENDIENTE';
  estado?: 'CALCULADA' | 'PENDIENTE' | 'SIN_COMPARACION' | 'FUERA_LIMITE';
}

export interface SeguimientoNovedades {
  filtro: FiltroNovedades;
  registros: NovedadBascula[];
  resumen: {
    registros: number;
    animales: number;
    calculadas: number;
    pendientes: number;
    sinComparacion: number;
    fueraDeLimite: number;
    diferenciaKgTotal: number | null;
    promedioPorBovino: number | null;
  };
  configuracion: ConfiguracionOperativa;
}

export interface Catalogos {
  franjas: FranjaHoraria[];
  tiposParada: { codigo: TipoParada; nombre: string }[];
}
