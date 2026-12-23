import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type TipoAviso = 'exito' | 'error' | 'info';
interface Aviso {
  id: number;
  tipo: TipoAviso;
  mensaje: string;
}

const Contexto = createContext<(tipo: TipoAviso, mensaje: string) => void>(() => {});

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);

  const cerrar = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), []);
  const mostrar = useCallback(
    (tipo: TipoAviso, mensaje: string) => {
      const id = siguiente.current++;
      setAvisos((a) => [...a.slice(-3), { id, tipo, mensaje }]);
      window.setTimeout(() => cerrar(id), tipo === 'error' ? 8000 : 3500);
    },
    [cerrar],
  );

  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className={`aviso aviso--${a.tipo}`}>
            <span className="aviso__icono" aria-hidden>
              {a.tipo === 'exito' ? '✓' : a.tipo === 'error' ? '!' : 'i'}
            </span>
            <span>{a.mensaje}</span>
            <button type="button" className="aviso__cerrar" onClick={() => cerrar(a.id)} aria-label="Cerrar aviso">
              ×
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export function useAvisos() {
  const mostrar = useContext(Contexto);
  return useMemo(
    () => ({
      exito: (m: string) => mostrar('exito', m),
      error: (m: string) => mostrar('error', m),
      info: (m: string) => mostrar('info', m),
    }),
    [mostrar],
  );
}
