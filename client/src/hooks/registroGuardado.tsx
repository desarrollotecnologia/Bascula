import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';

type Guardar = () => Promise<boolean>;

interface Registro {
  registrar(id: string, fn: Guardar): () => void;
  /** Fuerza el guardado de todos los formularios con autoguardado; devuelve false si alguno falló. */
  guardarTodo(): Promise<boolean>;
}

const Contexto = createContext<Registro | null>(null);

export function ProveedorRegistroGuardado({ children }: { children: ReactNode }) {
  const funciones = useRef(new Map<string, Guardar>());
  const valor = useMemo<Registro>(
    () => ({
      registrar(id, fn) {
        funciones.current.set(id, fn);
        return () => {
          if (funciones.current.get(id) === fn) funciones.current.delete(id);
        };
      },
      async guardarTodo() {
        const resultados = await Promise.all([...funciones.current.values()].map((fn) => fn()));
        return resultados.every(Boolean);
      },
    }),
    [],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useRegistroGuardado(id: string, fn: Guardar) {
  const registro = useContext(Contexto);
  useEffect(() => registro?.registrar(id, fn), [registro, id, fn]);
}

export function useGuardarTodo() {
  const registro = useContext(Contexto);
  return registro?.guardarTodo ?? (async () => true);
}
