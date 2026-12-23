import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/cliente';
import { useRegistroGuardado } from './registroGuardado';

export type EstadoGuardado = 'inactivo' | 'pendiente' | 'guardando' | 'guardado' | 'sin-conexion' | 'error';

interface Opciones<T> {
  /** Datos actuales del formulario. */
  datos: T;
  /** Se incrementa con cada cambio hecho por el usuario; 0 = sin cambios. */
  cambios: number;
  guardar: (datos: T) => Promise<void>;
  claveLocal: string;
  retrasoMs?: number;
}

export interface BorradorLocal<T> {
  datos: T;
  guardadoEn: number;
}

export function leerBorradorLocal<T>(clave: string): BorradorLocal<T> | null {
  try {
    const crudo = localStorage.getItem(clave);
    return crudo ? (JSON.parse(crudo) as BorradorLocal<T>) : null;
  } catch {
    return null;
  }
}

export const descartarBorradorLocal = (clave: string) => localStorage.removeItem(clave);

/**
 * Guarda automáticamente en el servidor tras una pausa en la digitación.
 * Mientras tanto (o si no hay conexión) conserva un borrador en este equipo.
 * Los guardados se encadenan para respetar el orden y el control de versión.
 */
export function useAutoguardado<T>({ datos, cambios, guardar, claveLocal, retrasoMs = 1200 }: Opciones<T>) {
  const [estado, setEstado] = useState<EstadoGuardado>('inactivo');
  const [error, setError] = useState<string | null>(null);
  const [ultimoGuardado, setUltimoGuardado] = useState<Date | null>(null);

  const datosRef = useRef(datos);
  datosRef.current = datos;
  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;
  const sinGuardar = useRef(false);
  const cadena = useRef<Promise<void>>(Promise.resolve());
  const temporizador = useRef<number | undefined>(undefined);
  const reintento = useRef<number | undefined>(undefined);

  const ejecutar = useCallback((): Promise<void> => {
    cadena.current = cadena.current.then(async () => {
      if (!sinGuardar.current) return;
      const instantanea = datosRef.current;
      sinGuardar.current = false;
      setEstado('guardando');
      try {
        await guardarRef.current(instantanea);
        setError(null);
        if (!sinGuardar.current) {
          descartarBorradorLocal(claveLocal);
          setEstado('guardado');
          setUltimoGuardado(new Date());
        }
      } catch (e) {
        sinGuardar.current = true;
        const sinConexion = e instanceof ApiError && e.sinConexion;
        setEstado(sinConexion ? 'sin-conexion' : 'error');
        setError(e instanceof Error ? e.message : 'No se pudo guardar.');
        if (sinConexion) {
          window.clearTimeout(reintento.current);
          reintento.current = window.setTimeout(() => void ejecutar(), 10_000);
        }
      }
    });
    return cadena.current;
  }, [claveLocal]);

  useEffect(() => {
    if (cambios === 0) return;
    sinGuardar.current = true;
    localStorage.setItem(claveLocal, JSON.stringify({ datos: datosRef.current, guardadoEn: Date.now() } satisfies BorradorLocal<T>));
    setEstado('pendiente');
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => void ejecutar(), retrasoMs);
  }, [cambios, claveLocal, ejecutar, retrasoMs]);

  const guardarAhora = useCallback(async () => {
    window.clearTimeout(temporizador.current);
    await ejecutar();
    return !sinGuardar.current;
  }, [ejecutar]);

  useRegistroGuardado(claveLocal, guardarAhora);

  useEffect(() => {
    const alSalir = (e: BeforeUnloadEvent) => {
      if (sinGuardar.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', alSalir);
    return () => {
      window.removeEventListener('beforeunload', alSalir);
      window.clearTimeout(temporizador.current);
      window.clearTimeout(reintento.current);
      if (sinGuardar.current) void ejecutar();
    };
  }, [ejecutar]);

  return { estado, error, ultimoGuardado, guardarAhora };
}
