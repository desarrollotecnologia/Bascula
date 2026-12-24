import { PERMISOS, type DetalleJornada } from '@corrales/shared';
import { useSesion } from '../auth/Sesion';

/**
 * Qué puede hacer el usuario en una jornada. Igual que en el servidor: registrar es llenar datos
 * vacíos o agregar registros; editar es cambiar o borrar lo que ya está guardado.
 */
export interface AccesoJornada {
  registrar: boolean;
  editar: boolean;
  novedades: boolean;
  /** Puede modificar algo de la jornada. */
  alguno: boolean;
}

export function useAccesoJornada(detalle: DetalleJornada | undefined): AccesoJornada {
  const { puede } = useSesion();
  const abierta = !!detalle && (detalle.jornada?.estado !== 'CERRADO' || puede(PERMISOS.CIERRE_EDITAR_CONFIRMADO));
  const registrar = abierta && puede(PERMISOS.OPERACION_REGISTRAR);
  const editar = abierta && puede(PERMISOS.OPERACION_EDITAR);
  const novedades = abierta && puede(PERMISOS.NOVEDADES_REGISTRAR);
  return { registrar, editar, novedades, alguno: registrar || editar || novedades };
}

const vacio = (v: unknown) => v === null || v === undefined || v === '';

/** Un campo guardado se puede llenar con «registrar» si está vacío; si ya tiene valor, requiere «editar». */
export const puedeCambiarValor = (acceso: AccesoJornada, valorGuardado: unknown) =>
  vacio(valorGuardado) ? acceso.registrar : acceso.editar;
