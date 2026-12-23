import { useSearchParams } from 'react-router-dom';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { hoyISO, mesDe, sumarDias } from '../utilidades/formato';
import { leerPeriodo, MODOS_PERIODO, moverMes, type ModoPeriodo, type Periodo } from '../utilidades/periodo';
import { Icono } from './Icono';

/** Periodo seleccionado, leído de la URL (se puede compartir o recargar sin perder el filtro). */
export function usePeriodoSeleccionado(porDefecto: ModoPeriodo = 'mes'): [Periodo, (cambios: Record<string, string>) => void] {
  const [params, setParams] = useSearchParams();
  const { fecha } = useFechaTrabajo();
  const periodo = leerPeriodo(params, fecha, porDefecto);
  const cambiar = (cambios: Record<string, string>) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(cambios)) n.set(k, v);
        return n;
      },
      { replace: true },
    );
  return [periodo, cambiar];
}

export function FiltroPeriodo({ periodo, cambiar, modos = ['dia', 'rango', 'mes', 'anio'] }: { periodo: Periodo; cambiar: (c: Record<string, string>) => void; modos?: ModoPeriodo[] }) {
  const hoy = hoyISO();
  const anio = periodo.desde.slice(0, 4);
  const mover = (delta: number) => {
    if (periodo.modo === 'dia') cambiar({ fecha: sumarDias(periodo.desde, delta) });
    else if (periodo.modo === 'mes') cambiar({ mes: moverMes(mesDe(periodo.desde), delta) });
    else if (periodo.modo === 'anio') cambiar({ anio: String(Number(anio) + delta) });
    else {
      const dias = Math.round((Date.parse(periodo.hasta) - Date.parse(periodo.desde)) / 86_400_000) + 1;
      cambiar({ desde: sumarDias(periodo.desde, delta * dias), hasta: sumarDias(periodo.hasta, delta * dias) });
    }
  };

  return (
    <div className="filtro" role="group" aria-label="Filtro de periodo">
      <div className="segmentado" role="tablist">
        {MODOS_PERIODO.filter((m) => modos.includes(m.id)).map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={periodo.modo === m.id}
            className={`segmentado__opcion ${periodo.modo === m.id ? 'segmentado__opcion--activa' : ''}`}
            onClick={() => {
              const c: Record<string, string> = { modo: m.id };
              if (m.id === 'dia') c.fecha = periodo.hasta > hoy ? hoy : periodo.hasta;
              if (m.id === 'mes') c.mes = mesDe(periodo.hasta > hoy ? hoy : periodo.hasta);
              if (m.id === 'anio') c.anio = anio;
              if (m.id === 'rango') {
                c.hasta = periodo.hasta > hoy ? hoy : periodo.hasta;
                c.desde = periodo.modo === 'dia' ? sumarDias(c.hasta, -6) : periodo.desde;
              }
              cambiar(c);
            }}
          >
            {m.nombre}
          </button>
        ))}
      </div>

      <div className="filtro__valor">
        {periodo.modo !== 'rango' && (
          <button type="button" className="boton boton--icono" onClick={() => mover(-1)} aria-label="Periodo anterior">
            <Icono nombre="izquierda" />
          </button>
        )}
        {periodo.modo === 'dia' && (
          <input type="date" className="entrada filtro__entrada" value={periodo.desde} max={hoy} onChange={(e) => e.target.value && cambiar({ fecha: e.target.value })} aria-label="Fecha" />
        )}
        {periodo.modo === 'mes' && (
          <input type="month" className="entrada filtro__entrada" value={mesDe(periodo.desde)} max={mesDe(hoy)} onChange={(e) => e.target.value && cambiar({ mes: e.target.value })} aria-label="Mes" />
        )}
        {periodo.modo === 'anio' && (
          <select className="entrada filtro__entrada" value={anio} onChange={(e) => cambiar({ anio: e.target.value })} aria-label="Año">
            {Array.from({ length: 6 }, (_, i) => String(Number(hoy.slice(0, 4)) - i)).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        )}
        {periodo.modo === 'rango' && (
          <>
            <input type="date" className="entrada filtro__entrada" value={periodo.desde} max={periodo.hasta} onChange={(e) => e.target.value && cambiar({ desde: e.target.value })} aria-label="Desde" />
            <span className="filtro__separador">a</span>
            <input type="date" className="entrada filtro__entrada" value={periodo.hasta} min={periodo.desde} max={hoy} onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })} aria-label="Hasta" />
          </>
        )}
        {periodo.modo !== 'rango' && (
          <button type="button" className="boton boton--icono" onClick={() => mover(1)} disabled={periodo.hasta >= hoy} aria-label="Periodo siguiente">
            <Icono nombre="derecha" />
          </button>
        )}
      </div>
    </div>
  );
}
