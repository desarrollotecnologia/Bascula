import type { Indicador } from '@corrales/shared';
import { decimal, entero, moneda } from '../utilidades/formato';

export type FormatoIndicador = 'entero' | 'decimal' | 'moneda' | 'pct' | 'min' | 'hora';

const formatear = (v: number, f: FormatoIndicador) => {
  switch (f) {
    case 'entero':
      return entero(v);
    case 'decimal':
      return decimal(v);
    case 'moneda':
      return moneda(v);
    case 'pct':
      return `${decimal(v)} %`;
    case 'min':
      return `${entero(v)} min`;
    case 'hora':
      return `${decimal(v)} /h`;
  }
};

/** Muestra un indicador: «Pendiente» y «No aplica» se distinguen siempre de un cero calculado. */
export function ValorIndicador({ i, formato = 'entero' }: { i: Indicador; formato?: FormatoIndicador }) {
  if (i.estado === 'CALCULADO' && i.valor !== null) return <span title={i.nota}>{formatear(i.valor, formato)}</span>;
  return (
    <span className="nota" title={i.nota}>
      {i.estado === 'PENDIENTE' ? 'Pendiente' : 'No aplica'}
    </span>
  );
}

export interface FilaIndicador {
  etiqueta: string;
  i: Indicador;
  formato?: FormatoIndicador;
  ayuda?: string;
}

export function ListaIndicadores({ filas }: { filas: FilaIndicador[] }) {
  return (
    <dl className="resumen__lista">
      {filas.map((f) => (
        <div key={f.etiqueta} title={f.ayuda}>
          <dt>{f.etiqueta}</dt>
          <dd>
            <ValorIndicador i={f.i} formato={f.formato} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
