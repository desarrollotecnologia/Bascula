import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Indicador } from '@corrales/shared';
import { decimal, duracion, entero, moneda, porcentaje } from '../utilidades/formato';
import { Icono, type NombreIcono } from './Icono';

export type FormatoKpi = 'entero' | 'decimal' | 'moneda' | 'pct' | 'duracion' | 'hora';

export const formatearKpi = (v: number | null, f: FormatoKpi) => {
  if (v === null) return '—';
  switch (f) {
    case 'entero':
      return entero(v);
    case 'decimal':
      return decimal(v);
    case 'moneda':
      return moneda(v);
    case 'pct':
      return porcentaje(v);
    case 'duracion':
      return duracion(v);
    case 'hora':
      return `${decimal(v)}/h`;
  }
};

interface Props {
  icono: NombreIcono;
  etiqueta: string;
  /** Un indicador del motor (distingue pendiente / no aplica) o un número ya calculado. */
  indicador?: Indicador;
  valor?: ReactNode;
  formato?: FormatoKpi;
  detalle?: ReactNode;
  /** Variación frente al periodo anterior, en %. */
  variacion?: number | null;
  tono?: 'marca' | 'ok' | 'alerta' | 'error' | 'info' | 'neutro';
  a?: string;
}

export function Kpi({ icono, etiqueta, indicador, valor, formato = 'entero', detalle, variacion, tono = 'neutro', a }: Props) {
  let principal: ReactNode = valor;
  let nota: string | undefined;
  if (indicador) {
    nota = indicador.nota;
    principal =
      indicador.estado === 'CALCULADO' ? (
        formatearKpi(indicador.valor, formato)
      ) : (
        <span className="kpi__pendiente">{indicador.estado === 'PENDIENTE' ? 'Pendiente' : 'No aplica'}</span>
      );
  }
  const cuerpo = (
    <>
      <span className={`kpi__icono kpi__icono--${tono}`}>
        <Icono nombre={icono} tamano={18} />
      </span>
      <span className="kpi__etiqueta">{etiqueta}</span>
      <span className="kpi__valor" title={nota}>
        {principal}
      </span>
      {(detalle || (variacion !== undefined && variacion !== null)) && (
        <span className="kpi__detalle">
          {variacion !== undefined && variacion !== null && (
            <span className={`kpi__variacion ${variacion >= 0 ? 'kpi__variacion--sube' : 'kpi__variacion--baja'}`}>
              {variacion >= 0 ? '▲' : '▼'} {decimal(Math.abs(variacion))} %
            </span>
          )}
          {detalle}
        </span>
      )}
    </>
  );
  return a ? (
    <Link to={a} className="kpi kpi--enlace">
      {cuerpo}
    </Link>
  ) : (
    <div className="kpi">{cuerpo}</div>
  );
}

/** Variación porcentual entre dos valores; null si no es comparable. */
export const variacion = (actual: number | null | undefined, anterior: number | null | undefined) =>
  actual === null || actual === undefined || !anterior ? null : ((actual - anterior) / anterior) * 100;
