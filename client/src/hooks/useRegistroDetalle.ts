import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ZodType } from 'zod';
import { ApiError } from '../api/cliente';
import { eliminarDetalle, invalidarJornada, guardarDetalle, type RutaDetalle } from '../api/jornadas';
import { useAvisos } from '../componentes/Avisos';
import { useConfirmar } from '../componentes/Dialogo';

export type ErroresCampos = Partial<Record<string, string>>;

interface Opciones<F, E> {
  fecha: string;
  ruta: RutaDetalle;
  esquema: ZodType<E>;
  /** Valores iniciales de un registro nuevo (se recalculan al limpiar, p. ej. la hora actual). */
  nuevo: () => F;
  /** Convierte el formulario a la entrada que valida el esquema. */
  aEntrada: (f: F) => unknown;
  /** Errores de interpretación del formulario que el esquema no puede expresar (p. ej. texto de un peso). */
  validarFormulario?: (f: F) => ErroresCampos;
  etiqueta: string;
}

/**
 * Formulario de captura rápida para registros de la jornada (apartados, paradas, novedades):
 * conserva lo digitado como borrador local, valida antes de enviar, confirma duplicados
 * y permite editar o eliminar registros mientras la jornada está en borrador.
 */
export function useRegistroDetalle<F, E>({ fecha, ruta, esquema, nuevo, aEntrada, validarFormulario, etiqueta }: Opciones<F, E>) {
  const claveBorrador = `borrador.${ruta}.${fecha}`;
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const confirmar = useConfirmar();

  const [formulario, setFormulario] = useState<F>(() => {
    try {
      const guardado = localStorage.getItem(claveBorrador);
      if (guardado) return { ...nuevo(), ...JSON.parse(guardado) } as F;
    } catch {
      /* borrador ilegible: se ignora */
    }
    return nuevo();
  });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [errores, setErrores] = useState<ErroresCampos>({});
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (editandoId === null) localStorage.setItem(claveBorrador, JSON.stringify(formulario));
  }, [formulario, editandoId, claveBorrador]);

  const cambiar = useCallback(<K extends keyof F>(campo: K, valor: F[K]) => {
    setFormulario((f) => ({ ...f, [campo]: valor }));
    setErrores((e) => (e[campo as string] ? { ...e, [campo as string]: undefined } : e));
  }, []);

  const limpiar = useCallback(() => {
    setFormulario(nuevo());
    setEditandoId(null);
    setErrores({});
    localStorage.removeItem(claveBorrador);
  }, [nuevo, claveBorrador]);

  const editar = useCallback((id: number, valores: F) => {
    setEditandoId(id);
    setFormulario(valores);
    setErrores({});
  }, []);

  const refrescar = () => invalidarJornada(cliente, fecha);

  const enviar = async (): Promise<boolean> => {
    const previos = Object.fromEntries(Object.entries(validarFormulario?.(formulario) ?? {}).filter(([, m]) => m));
    const r = esquema.safeParse(aEntrada(formulario));
    if (!r.success || Object.keys(previos).length) {
      const e: ErroresCampos = { ...previos };
      if (!r.success) for (const i of r.error.issues) e[String(i.path[0])] ??= i.message;
      setErrores(e);
      avisos.error('Revise los campos marcados en rojo.');
      return false;
    }
    setEnviando(true);
    try {
      const datos = r.data;
      const intentar = (forzar: boolean) => guardarDetalle(fecha, ruta, editandoId, datos as never, forzar);
      try {
        await intentar(false);
      } catch (err) {
        if (!(err instanceof ApiError && err.codigo === 'DUPLICADO')) throw err;
        const ok = await confirmar({ titulo: 'Posible registro duplicado', mensaje: err.message, textoConfirmar: 'Registrar de todas formas' });
        if (!ok) return false;
        await intentar(true);
      }
      avisos.exito(editandoId ? `${etiqueta} actualizado.` : `${etiqueta} registrado.`);
      limpiar();
      await refrescar();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.detalles.length) {
        setErrores(Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje])));
      }
      avisos.error(err instanceof Error ? err.message : 'No se pudo guardar.');
      return false;
    } finally {
      setEnviando(false);
    }
  };

  const eliminar = async (id: number, descripcion: string) => {
    const ok = await confirmar({
      titulo: `Eliminar ${etiqueta.toLowerCase()}`,
      mensaje: `¿Eliminar ${descripcion}? Esta acción queda registrada en la auditoría.`,
      textoConfirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    try {
      await eliminarDetalle(fecha, ruta, id);
      if (editandoId === id) limpiar();
      avisos.exito(`${etiqueta} eliminado.`);
      await refrescar();
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  return { formulario, cambiar, errores, enviando, editandoId, enviar, editar, limpiar, eliminar };
}
