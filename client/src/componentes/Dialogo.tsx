import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  abierto: boolean;
  titulo: string;
  onCerrar(): void;
  children: ReactNode;
  acciones: ReactNode;
}

export function Dialogo({ abierto, titulo, onCerrar, children, acciones }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  return (
    <dialog ref={ref} className="dialogo" onClose={onCerrar} onCancel={onCerrar}>
      <h2 className="dialogo__titulo">{titulo}</h2>
      <div className="dialogo__cuerpo">{children}</div>
      <div className="dialogo__acciones">{acciones}</div>
    </dialog>
  );
}

interface OpcionesConfirmar {
  titulo: string;
  mensaje: ReactNode;
  textoConfirmar?: string;
  peligro?: boolean;
}

const Contexto = createContext<(o: OpcionesConfirmar) => Promise<boolean>>(async () => false);

export function ProveedorConfirmar({ children }: { children: ReactNode }) {
  const [opciones, setOpciones] = useState<OpcionesConfirmar | null>(null);
  const resolver = useRef<(v: boolean) => void>(() => {});

  const confirmar = useCallback(
    (o: OpcionesConfirmar) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOpciones(o);
      }),
    [],
  );
  const responder = (v: boolean) => {
    resolver.current(v);
    setOpciones(null);
  };

  return (
    <Contexto.Provider value={confirmar}>
      {children}
      <Dialogo
        abierto={!!opciones}
        titulo={opciones?.titulo ?? ''}
        onCerrar={() => opciones && responder(false)}
        acciones={
          <>
            <button type="button" className="boton boton--secundario" onClick={() => responder(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className={`boton ${opciones?.peligro ? 'boton--peligro' : 'boton--primario'}`}
              onClick={() => responder(true)}
              autoFocus
            >
              {opciones?.textoConfirmar ?? 'Confirmar'}
            </button>
          </>
        }
      >
        {opciones?.mensaje}
      </Dialogo>
    </Contexto.Provider>
  );
}

export const useConfirmar = () => useContext(Contexto);
