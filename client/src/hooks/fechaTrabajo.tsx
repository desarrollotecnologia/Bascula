import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { hoyISO } from '../utilidades/formato';

const CLAVE = 'corrales.fechaTrabajo';

interface Contexto {
  fecha: string;
  cambiar(fecha: string): void;
}

const Ctx = createContext<Contexto>({ fecha: hoyISO(), cambiar: () => {} });

/**
 * Fecha de la jornada con la que se está trabajando. Se comparte entre el menú, el inicio y las secciones
 * del día, para que cambiar de sección no obligue a volver a elegir la fecha.
 */
export function ProveedorFechaTrabajo({ children }: { children: ReactNode }) {
  const [fecha, setFecha] = useState(() => sessionStorage.getItem(CLAVE) ?? hoyISO());
  const cambiar = useCallback((f: string) => {
    sessionStorage.setItem(CLAVE, f);
    setFecha(f);
  }, []);
  return <Ctx.Provider value={{ fecha, cambiar }}>{children}</Ctx.Provider>;
}

export const useFechaTrabajo = () => useContext(Ctx);
