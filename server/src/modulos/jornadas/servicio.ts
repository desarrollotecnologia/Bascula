import type { PoolConnection } from 'mysql2/promise';
import {
  evaluarJornada,
  MINIMO_JUSTIFICACION,
  PERMISOS,
  sugerirCodInicial,
  type CierreEntrada,
  type DatosSirtDia,
  type DetalleJornada,
  type Incidencia,
  type Jornada,
  type ResultadoApartadosSirt,
  type TiempoFranja,
  type TiempoFranjaEntrada,
} from '@corrales/shared';
import { exigirPermiso } from '../../auth';
import type { UsuarioPeticion } from '../../auth/tipos';
import { enTransaccion, type Ejecutor, pool } from '../../db/pool';
import { HttpError } from '../../http/errores';
import { diferencias, registrarAuditoria } from '../auditoria/repositorio';
import { listarFranjas } from '../catalogos/repositorio';
import { configuracionVigente } from '../configuracion/repositorio';
import { cargarJornadas, evaluarDia } from '../indicadores/servicio';
import { consultarApartadosSirt, consultarDiaSirt } from '../sirt/cliente';
import * as detalleRepo from './detalleRepositorio';
import * as repo from './repositorio';

/** Carga y evalúa una fecha completa con el motor compartido y la configuración vigente ese día. */
async function evaluarFecha(fecha: string, jornada: Jornada | null, ejecutor: Ejecutor = pool) {
  const [franjas, codFinalDiaAnterior] = await Promise.all([listarFranjas(ejecutor), repo.codFinalAnterior(fecha, ejecutor)]);
  if (jornada) {
    const [datos] = await cargarJornadas([jornada], ejecutor);
    return { datos: datos!, codFinalDiaAnterior, ...evaluarDia(datos!, franjas, codFinalDiaAnterior) };
  }
  const configuracion = await configuracionVigente(fecha, ejecutor);
  const datos = { apartados: [], tiempos: [], paradas: [], novedades: [], configuracion };
  const evaluacion = evaluarJornada({ ...datos, cierre: null, estado: null, franjas, codFinalDiaAnterior });
  return { datos, codFinalDiaAnterior, ...evaluacion };
}

export async function detalle(fecha: string): Promise<DetalleJornada> {
  const jornada = await repo.obtenerPorFecha(fecha);
  const { datos, codFinalDiaAnterior, validacion, indicadores } = await evaluarFecha(fecha, jornada);
  return {
    fecha,
    jornada,
    apartados: datos.apartados,
    tiempos: datos.tiempos,
    paradas: datos.paradas,
    novedades: datos.novedades,
    sugerencias: { codInicial: sugerirCodInicial(codFinalDiaAnterior) },
    codFinalDiaAnterior,
    configuracion: datos.configuracion,
    validacion,
    indicadores,
  };
}

async function jornadaEditable(fecha: string, usuario: UsuarioPeticion, conn: PoolConnection, permitirConfirmada = true): Promise<Jornada> {
  const jornada = await repo.asegurar(fecha, usuario.id, conn);
  if (jornada.estado === 'CERRADO' && !(permitirConfirmada && usuario.permisos.includes(PERMISOS.CIERRE_EDITAR_CONFIRMADO))) {
    throw new HttpError(409, 'JORNADA_CERRADA', `El cierre del ${fecha} está confirmado. Debe reabrirse para hacer cambios.`);
  }
  return jornada;
}

const claveIncidencia = (i: Incidencia) => `${i.campo}|${i.mensaje}`;

/**
 * Ejecuta un cambio sobre la jornada dentro de una transacción. Un día confirmado solo se modifica
 * con el permiso de editar confirmados, y el cambio no puede dejarlo con errores que antes no tenía
 * (seguiría figurando como confirmado con datos incompletos).
 */
async function conJornadaEditable<T>(fecha: string, usuario: UsuarioPeticion, cambio: (jornada: Jornada, conn: PoolConnection) => Promise<T>): Promise<T> {
  return enTransaccion(async (conn) => {
    const jornada = await jornadaEditable(fecha, usuario, conn);
    if (jornada.estado !== 'CERRADO') return cambio(jornada, conn);
    const previos = new Set((await evaluarFecha(fecha, jornada, conn)).validacion.errores.map(claveIncidencia));
    const resultado = await cambio(jornada, conn);
    const { validacion } = await evaluarFecha(fecha, (await repo.obtenerPorFecha(fecha, conn))!, conn);
    const nuevos = validacion.errores.filter((e) => !previos.has(claveIncidencia(e)));
    if (nuevos.length) {
      throw new HttpError(422, 'CIERRE_INCOMPLETO', `El cierre del ${fecha} está confirmado: el cambio dejaría campos obligatorios pendientes o datos inválidos.`, nuevos);
    }
    return resultado;
  });
}

/** Marca en la auditoría los cambios hechos sobre un día confirmado sin reabrirlo. */
const marcaConfirmada = (jornada: Jornada) => (jornada.estado === 'CERRADO' ? { diaConfirmado: true } : {});

/**
 * Registrar = diligenciar datos vacíos; editar = cambiar o borrar datos ya guardados.
 * Cada permiso se exige solo si la operación lo necesita.
 */
function exigirPermisosCambio(usuario: UsuarioPeticion, cambios: { antes: unknown }[], que: string) {
  if (cambios.some((c) => c.antes !== null && c.antes !== undefined)) {
    exigirPermiso(usuario, PERMISOS.OPERACION_EDITAR, `No tiene permiso para modificar ${que} ya registrados.`);
  }
  if (cambios.some((c) => c.antes === null || c.antes === undefined)) {
    exigirPermiso(usuario, PERMISOS.OPERACION_REGISTRAR, `No tiene permiso para registrar ${que}.`);
  }
}

export async function guardarCierre(fecha: string, entrada: CierreEntrada, usuario: UsuarioPeticion) {
  return conJornadaEditable(fecha, usuario, async (jornada, conn) => {
    const { version: _v, ...nuevo } = entrada;
    const antes = repo.cierreDe(jornada);
    exigirPermisosCambio(usuario, diferencias(antes, nuevo), 'datos del cierre');
    const actualizado = await repo.actualizarCierre(jornada.id, entrada, usuario.id, conn, jornada.estado === 'CERRADO');
    if (!actualizado) {
      throw new HttpError(409, 'CONFLICTO', 'Otro usuario modificó este cierre. Recargue para ver los cambios más recientes.');
    }
    const nueva = (await repo.obtenerPorFecha(fecha, conn))!;
    await registrarAuditoria(
      { entidad: 'cierre', entidadId: jornada.id, fecha, accion: 'ACTUALIZAR', actor: usuario, antes, despues: repo.cierreDe(nueva), detalle: marcaConfirmada(jornada) },
      conn,
    );
    const { validacion, indicadores } = await evaluarFecha(fecha, nueva, conn);
    return { jornada: nueva, validacion, indicadores };
  });
}

export async function cerrar(fecha: string, justificacion: string | null, usuario: UsuarioPeticion) {
  return enTransaccion(async (conn) => {
    const jornada = await jornadaEditable(fecha, usuario, conn, false);
    const { validacion } = await evaluarFecha(fecha, jornada, conn);
    if (validacion.errores.length > 0) {
      throw new HttpError(422, 'CIERRE_INCOMPLETO', 'No se puede confirmar el cierre: hay campos obligatorios pendientes o datos inválidos.', validacion.errores);
    }
    const inconsistencias = validacion.advertencias;
    if (inconsistencias.length > 0 && (justificacion ?? '').length < MINIMO_JUSTIFICACION) {
      throw new HttpError(
        422,
        'JUSTIFICACION_REQUERIDA',
        `El día tiene ${inconsistencias.length} inconsistencia(s). Escriba una justificación de al menos ${MINIMO_JUSTIFICACION} caracteres para confirmar.`,
        inconsistencias,
      );
    }
    const justificacionGuardada = inconsistencias.length ? justificacion : null;
    await repo.marcarCerrada(jornada.id, usuario.id, justificacionGuardada, conn);
    await registrarAuditoria(
      {
        entidad: 'jornada',
        entidadId: jornada.id,
        fecha,
        accion: 'CONFIRMAR',
        actor: usuario,
        antes: { estado: 'EN_PROCESO' },
        despues: { estado: 'CONFIRMADO' },
        detalle: { justificacion: justificacionGuardada, inconsistencias: inconsistencias.map((i) => i.mensaje) },
      },
      conn,
    );
  });
}

export type ResultadoCierreAutomatico = 'SIN_REGISTRO' | 'YA_CONFIRMADO' | 'PENDIENTE' | 'CONFIRMADO';

/**
 * Cierre automático del día: completa desde SIRT los campos del cierre que sigan vacíos (sin tocar
 * lo digitado) y confirma el día solo si queda sin errores. Si quedan obligatorios pendientes, el día
 * sigue «En proceso» y queda constancia en la auditoría. El actor es el sistema (usuario nulo).
 */
export async function cerrarAutomaticamente(fecha: string): Promise<ResultadoCierreAutomatico> {
  if (!(await repo.obtenerPorFecha(fecha))) return 'SIN_REGISTRO';
  let sirt: DatosSirtDia['cierre'] | null = null;
  let errorSirt: string | null = null;
  try {
    sirt = (await consultarDiaSirt(fecha)).cierre;
  } catch (err) {
    errorSirt = err instanceof Error ? err.message : String(err);
  }
  const actor = { id: null };
  return enTransaccion(async (conn) => {
    let jornada = await repo.obtenerPorFecha(fecha, conn, true);
    if (!jornada) return 'SIN_REGISTRO';
    if (jornada.estado === 'CERRADO') return 'YA_CONFIRMADO';

    const antes = repo.cierreDe(jornada);
    const completado = { ...antes };
    for (const campo of Object.keys(sirt ?? {}) as (keyof DatosSirtDia['cierre'])[]) {
      if (completado[campo] === null && sirt![campo] !== null) completado[campo] = sirt![campo];
    }
    if (completado.pesadosTotal !== null && completado.pesadosFicho !== null && completado.pesadosTotal < completado.pesadosFicho) {
      completado.pesadosTotal = antes.pesadosTotal;
      completado.pesadosFicho = antes.pesadosFicho;
    }
    if (diferencias(antes, completado).length) {
      await repo.actualizarCierre(jornada.id, { ...completado, version: jornada.version }, null, conn);
      jornada = (await repo.obtenerPorFecha(fecha, conn))!;
      await registrarAuditoria(
        { entidad: 'cierre', entidadId: jornada.id, fecha, accion: 'ACTUALIZAR', actor, antes, despues: repo.cierreDe(jornada), detalle: { automatico: true, fuente: 'SIRT' } },
        conn,
      );
    }

    const { validacion } = await evaluarFecha(fecha, jornada, conn);
    if (validacion.errores.length) {
      await registrarAuditoria(
        {
          entidad: 'jornada',
          entidadId: jornada.id,
          fecha,
          accion: 'CIERRE_AUTOMATICO_PENDIENTE',
          actor,
          detalle: { pendientes: validacion.errores.map((e) => e.mensaje), ...(errorSirt ? { errorSirt } : {}) },
        },
        conn,
      );
      return 'PENDIENTE';
    }
    const inconsistencias = validacion.advertencias;
    const justificacion = inconsistencias.length
      ? `Confirmado automáticamente por el sistema al final del día con ${inconsistencias.length} inconsistencia(s) sin justificación del operador.`
      : null;
    await repo.marcarCerrada(jornada.id, null, justificacion, conn);
    await registrarAuditoria(
      {
        entidad: 'jornada',
        entidadId: jornada.id,
        fecha,
        accion: 'CONFIRMAR',
        actor,
        antes: { estado: 'EN_PROCESO' },
        despues: { estado: 'CONFIRMADO' },
        detalle: { automatico: true, justificacion, inconsistencias: inconsistencias.map((i) => i.mensaje) },
      },
      conn,
    );
    return 'CONFIRMADO';
  });
}

export async function reabrir(fecha: string, motivo: string, usuario: UsuarioPeticion) {
  return enTransaccion(async (conn) => {
    const jornada = await repo.obtenerPorFecha(fecha, conn, true);
    if (!jornada) throw new HttpError(404, 'NO_ENCONTRADO', `No existe registro para el ${fecha}.`);
    if (jornada.estado !== 'CERRADO') throw new HttpError(409, 'CONFLICTO', 'El cierre de este día no está confirmado.');
    await repo.marcarBorrador(jornada.id, usuario.id, conn);
    await registrarAuditoria(
      {
        entidad: 'jornada',
        entidadId: jornada.id,
        fecha,
        accion: 'REABRIR',
        actor: usuario,
        antes: { estado: 'CONFIRMADO' },
        despues: { estado: 'EN_PROCESO' },
        detalle: { motivo, confirmadoPor: jornada.cerradoPor, confirmadoEn: jornada.cerradoEn },
      },
      conn,
    );
  });
}

const tiemposPorCampo = (tiempos: TiempoFranja[]) =>
  Object.fromEntries(
    tiempos.flatMap((t) =>
      (['animalesDia', 'animalesPesados', 'minutosPesaje', 'minutosNoPesaje', 'observaciones'] as const).map((c) => [`franja${t.franjaId}.${c}`, t[c]]),
    ),
  );

export async function guardarTiempos(fecha: string, filas: TiempoFranjaEntrada[], usuario: UsuarioPeticion) {
  return conJornadaEditable(fecha, usuario, async (jornada, conn) => {
    const franjas = await listarFranjas(conn);
    const { validacion: previa } = evaluarJornada({
      cierre: null,
      estado: null,
      apartados: [],
      paradas: [],
      novedades: [],
      tiempos: filas.map((t) => ({ ...t, observaciones: t.observaciones ?? null })),
      franjas,
      codFinalDiaAnterior: null,
      configuracion: await configuracionVigente(fecha, conn),
    });
    const errores = previa.errores.filter((e) => e.campo.startsWith('tiempos'));
    if (errores.length) throw new HttpError(400, 'VALIDACION', 'Hay franjas con minutos inválidos.', errores);

    const anteriores = await detalleRepo.listarTiempos(jornada.id, conn);
    const enviadas = new Set(filas.map((f) => f.franjaId));
    const antes = tiemposPorCampo(anteriores.filter((t) => enviadas.has(t.franjaId)));
    const despues = tiemposPorCampo(filas.map((t) => ({ ...t, observaciones: t.observaciones ?? null })));
    exigirPermisosCambio(usuario, diferencias(antes, despues), 'tiempos operativos');

    await detalleRepo.guardarTiempos(jornada.id, filas, conn);
    await registrarAuditoria({ entidad: 'tiempos', entidadId: jornada.id, fecha, accion: 'ACTUALIZAR', actor: usuario, antes, despues, detalle: marcaConfirmada(jornada) }, conn);
    const { datos, validacion, indicadores } = await evaluarFecha(fecha, jornada, conn);
    return { tiempos: datos.tiempos, validacion, indicadores };
  });
}

// ---------------------------------------------------------------- Registros de detalle (apartado, parada, novedad)
export type TipoDetalle = 'apartado' | 'parada' | 'novedad';

export interface OperacionesDetalle<E> {
  existeIgual(jornadaId: number, e: E, excluirId: number | null, c: Ejecutor): Promise<boolean>;
  insertar(jornadaId: number, e: E, usuarioId: number, c: Ejecutor): Promise<number>;
  actualizar(jornadaId: number, id: number, e: E, c: Ejecutor): Promise<boolean>;
  listar(jornadaId: number, c: Ejecutor): Promise<{ id: number }[]>;
  mensajeDuplicado: string;
}

export const operaciones = {
  apartado: {
    existeIgual: detalleRepo.existeApartadoIgual,
    insertar: detalleRepo.insertarApartado,
    actualizar: detalleRepo.actualizarApartado,
    listar: detalleRepo.listarApartados,
    mensajeDuplicado: 'Ya existe un apartado con la misma hora y cantidades.',
  },
  parada: {
    existeIgual: detalleRepo.existeParadaIgual,
    insertar: detalleRepo.insertarParada,
    actualizar: detalleRepo.actualizarParada,
    listar: detalleRepo.listarParadas,
    mensajeDuplicado: 'Ya existe una parada idéntica en esta jornada.',
  },
  novedad: {
    existeIgual: detalleRepo.existeNovedadIgual,
    insertar: detalleRepo.insertarNovedad,
    actualizar: detalleRepo.actualizarNovedad,
    listar: detalleRepo.listarNovedades,
    mensajeDuplicado: 'Ya existe un pesaje del mismo propietario con el mismo peso CBF y número de animales.',
  },
} satisfies Record<TipoDetalle, OperacionesDetalle<never>>;

const sinMetadatos = ({ id: _id, fecha: _f, ...resto }: { id: number; fecha?: string }) => resto;

export async function guardarDetalle<E extends object>(
  tipo: TipoDetalle,
  ops: OperacionesDetalle<E>,
  fecha: string,
  id: number | null,
  entrada: E,
  forzar: boolean,
  usuario: UsuarioPeticion,
): Promise<number> {
  return conJornadaEditable(fecha, usuario, async (jornada, conn) => {
    if (!forzar && (await ops.existeIgual(jornada.id, entrada, id, conn))) {
      throw new HttpError(409, 'DUPLICADO', `${ops.mensajeDuplicado} ¿Desea registrarlo de todas formas?`);
    }
    let entidadId: number;
    let antes: object | null = null;
    if (id === null) {
      entidadId = await ops.insertar(jornada.id, entrada, usuario.id, conn);
    } else {
      const previo = (await ops.listar(jornada.id, conn)).find((r) => r.id === id);
      if (!previo || !(await ops.actualizar(jornada.id, id, entrada, conn))) throw new HttpError(404, 'NO_ENCONTRADO', 'El registro no existe.');
      antes = sinMetadatos(previo);
      entidadId = id;
    }
    const guardado = (await ops.listar(jornada.id, conn)).find((r) => r.id === entidadId)!;
    await registrarAuditoria(
      { entidad: tipo, entidadId, fecha, accion: id === null ? 'CREAR' : 'ACTUALIZAR', actor: usuario, antes, despues: sinMetadatos(guardado), detalle: marcaConfirmada(jornada) },
      conn,
    );
    return entidadId;
  });
}

/**
 * Trae los lotes de apartado de SIRT a la jornada, en una sola transacción:
 * inserta los que falten y refresca cantidad (cava) y hora de los ya importados
 * cuando cambiaron en SIRT, conservando siempre el «caliente» digitado a mano.
 * La identificación se hace en el servidor contra la base (marca «Lote SIRT #id» en la
 * observación), así que pulsar «Traer de SIRT» dos veces, o desde dos pestañas, nunca
 * duplica un lote. Todo cambio queda en auditoría (CREAR / ACTUALIZAR).
 */
export async function importarApartadosSirt(fecha: string, usuario: UsuarioPeticion): Promise<ResultadoApartadosSirt> {
  const lotes = await consultarApartadosSirt(fecha);
  if (!lotes.length) return { agregados: 0, actualizados: 0, omitidos: 0, total: 0 };
  return conJornadaEditable(fecha, usuario, async (jornada, conn) => {
    const existentes = await detalleRepo.listarApartados(jornada.id, conn);
    let agregados = 0;
    let actualizados = 0;
    for (const lote of lotes) {
      const previo = existentes.find((a) => a.observacion === lote.observacion);
      if (!previo) {
        const id = await detalleRepo.insertarApartado(jornada.id, lote, usuario.id, conn);
        const guardado = (await detalleRepo.listarApartados(jornada.id, conn)).find((r) => r.id === id)!;
        await registrarAuditoria({
          entidad: 'apartado',
          entidadId: id,
          fecha,
          accion: 'CREAR',
          actor: usuario,
          antes: null,
          despues: sinMetadatos(guardado),
          detalle: { fuente: 'SIRT', lote: lote.observacion, ...marcaConfirmada(jornada) },
        }, conn);
        existentes.push(guardado);
        agregados++;
      } else if (previo.cava !== lote.cava) {
        // El plan cambió en SIRT después de importado: refrescar solo cava; conservar la hora y el caliente manuales.
        const entrada = { hora: previo.hora, caliente: previo.caliente, cava: lote.cava, observacion: lote.observacion };
        if (!(await detalleRepo.actualizarApartado(jornada.id, previo.id, entrada, conn))) continue;
        const guardado = (await detalleRepo.listarApartados(jornada.id, conn)).find((r) => r.id === previo.id)!;
        await registrarAuditoria({
          entidad: 'apartado',
          entidadId: previo.id,
          fecha,
          accion: 'ACTUALIZAR',
          actor: usuario,
          antes: sinMetadatos(previo),
          despues: sinMetadatos(guardado),
          detalle: { fuente: 'SIRT', lote: lote.observacion, ...marcaConfirmada(jornada) },
        }, conn);
        existentes[existentes.indexOf(previo)] = guardado;
        actualizados++;
      }
    }
    return { agregados, actualizados, omitidos: lotes.length - agregados - actualizados, total: lotes.length };
  });
}

export async function eliminarDetalle(tipo: TipoDetalle, fecha: string, id: number, usuario: UsuarioPeticion) {
  return conJornadaEditable(fecha, usuario, async (jornada, conn) => {
    const previo = (await (operaciones[tipo] as OperacionesDetalle<never>).listar(jornada.id, conn)).find((r) => r.id === id);
    if (!previo || !(await detalleRepo.eliminarDetalle(tipo, jornada.id, id, conn))) throw new HttpError(404, 'NO_ENCONTRADO', 'El registro no existe.');
    await registrarAuditoria(
      { entidad: tipo, entidadId: id, fecha, accion: 'ELIMINAR', actor: usuario, antes: sinMetadatos(previo), despues: null, detalle: marcaConfirmada(jornada) },
      conn,
    );
  });
}
