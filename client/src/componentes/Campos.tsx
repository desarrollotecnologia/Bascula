import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { entero } from '../utilidades/formato';

interface PropsCampo {
  etiqueta: string;
  htmlFor: string;
  obligatorio?: boolean;
  /** Texto cuando el campo no es obligatorio (p. ej. obligatorio solo bajo una condición). */
  textoNoObligatorio?: string;
  error?: string | null;
  advertencia?: string | null;
  ayuda?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Campo({ etiqueta, htmlFor, obligatorio, textoNoObligatorio = 'opcional', error, advertencia, ayuda, children, className = '' }: PropsCampo) {
  return (
    <div className={`campo ${error ? 'campo--error' : advertencia ? 'campo--advertencia' : ''} ${className}`}>
      <label htmlFor={htmlFor} className="campo__etiqueta">
        {etiqueta}
        {obligatorio ? (
          <span className="campo__obligatorio" title="Obligatorio" aria-label="obligatorio">
            *
          </span>
        ) : (
          textoNoObligatorio && <span className="campo__opcional">{textoNoObligatorio}</span>
        )}
      </label>
      {children}
      {error ? (
        <p className="campo__mensaje campo__mensaje--error" role="alert">
          {error}
        </p>
      ) : advertencia ? (
        <p className="campo__mensaje campo__mensaje--advertencia">{advertencia}</p>
      ) : ayuda ? (
        <p className="campo__mensaje">{ayuda}</p>
      ) : null}
    </div>
  );
}

type PropsEntradaNumero = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  valor: number | null;
  onCambio(valor: number | null): void;
  prefijo?: string;
  sufijo?: string;
  maximo?: number;
};

/**
 * Entrada numérica entera pensada para digitación rápida: solo acepta dígitos,
 * selecciona el contenido al enfocar y muestra separadores de miles al salir.
 */
export function EntradaNumero({ valor, onCambio, prefijo, sufijo, maximo, className = '', onFocus, onBlur, ...resto }: PropsEntradaNumero) {
  const [enfocado, setEnfocado] = useState(false);
  const [texto, setTexto] = useState(valor === null ? '' : String(valor));

  useEffect(() => {
    if (!enfocado) setTexto(valor === null ? '' : String(valor));
  }, [valor, enfocado]);

  const entrada = (
    <input
      {...resto}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className={`entrada entrada--numero ${className}`}
      value={enfocado ? texto : valor === null ? '' : entero(valor)}
      onFocus={(e) => {
        setEnfocado(true);
        setTexto(valor === null ? '' : String(valor));
        requestAnimationFrame(() => e.target.select());
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setEnfocado(false);
        onBlur?.(e);
      }}
      onChange={(e) => {
        const limpio = e.target.value.replace(/\D/g, '').slice(0, 13);
        setTexto(limpio);
        if (limpio === '') return onCambio(null);
        const n = Number(limpio);
        onCambio(maximo !== undefined ? Math.min(n, maximo) : n);
      }}
    />
  );

  if (!prefijo && !sufijo) return entrada;
  return (
    <div className="entrada-compuesta">
      {prefijo && <span className="entrada-compuesta__adorno">{prefijo}</span>}
      {entrada}
      {sufijo && <span className="entrada-compuesta__adorno">{sufijo}</span>}
    </div>
  );
}

export function ValorCalculado({ etiqueta, valor, detalle }: { etiqueta: string; valor: ReactNode; detalle?: ReactNode }) {
  return (
    <div className="calculado">
      <span className="calculado__etiqueta">
        {etiqueta}
        <span className="calculado__marca">calculado</span>
      </span>
      <span className="calculado__valor">{valor}</span>
      {detalle && <span className="calculado__detalle">{detalle}</span>}
    </div>
  );
}
