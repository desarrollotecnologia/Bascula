import { Link, useNavigate } from 'react-router-dom';
import type { DiaConsolidado, IndicadoresPeriodo, ResumenAnual } from '@corrales/shared';
import { usePeriodo, useResumenAnual } from '../api/jornadas';
import { FiltroPeriodo, usePeriodoSeleccionado } from '../componentes/FiltroPeriodo';
import { Icono } from '../componentes/Icono';
import { Kpi } from '../componentes/Kpi';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { aFecha, duracion, entero, hoyISO, moneda, sumarDias } from '../utilidades/formato';
import { diasEntre, fechaCorta, nombreMes } from '../utilidades/periodo';

const MAXIMO_DIAS_RANGO = 400;

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

type EstadoCelda = 'cerrado' | 'borrador' | 'alerta' | 'sin-registro' | 'futuro';

function estadoDe(fecha: string, d: DiaConsolidado | undefined, hoy: string): EstadoCelda {
  if (!d) return fecha > hoy ? 'futuro' : 'sin-registro';
  if (d.estado === 'CERRADO') return 'cerrado';
  return d.indicadores.inconsistencias.length ? 'alerta' : 'borrador';
}

const TEXTO_ESTADO: Record<EstadoCelda, string> = {
  cerrado: 'Confirmado',
  borrador: 'En proceso',
  alerta: 'En proceso con inconsistencias',
  'sin-registro': 'Pendiente',
  futuro: '',
};

function Mes({ p }: { p: IndicadoresPeriodo }) {
  const hoy = hoyISO();
  const navegar = useNavigate();
  const { cambiar } = useFechaTrabajo();
  const porFecha = new Map(p.dias.map((d) => [d.fecha, d]));
  const desfase = (aFecha(p.desde).getDay() + 6) % 7;
  const fechas = Array.from({ length: p.diasDelPeriodo }, (_, i) => `${p.desde.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
  const abrir = (fecha: string) => {
    cambiar(fecha);
    navegar(`/cierre/${fecha}`);
  };

  const porAtender = fechas
    .map((f) => ({ fecha: f, d: porFecha.get(f), estado: estadoDe(f, porFecha.get(f), hoy) }))
    .filter((x) => x.estado === 'alerta' || x.estado === 'borrador' || x.estado === 'sin-registro')
    .reverse();

  return (
    <div className="historial">
      <section className="tarjeta historial__calendario">
        <div className="mes" role="grid" aria-label="Calendario del mes">
          {DIAS_SEMANA.map((d) => (
            <div key={d} className="mes__dia-semana" role="columnheader">{d}</div>
          ))}
          {Array.from({ length: desfase }, (_, i) => (
            <div key={`v${i}`} className="mes__celda mes__celda--vacia" />
          ))}
          {fechas.map((f) => {
            const d = porFecha.get(f);
            const estado = estadoDe(f, d, hoy);
            const pesados = d?.indicadores.animalesPesados;
            return (
              <button
                key={f}
                type="button"
                className={`mes__celda mes__celda--${estado} ${f === hoy ? 'mes__celda--hoy' : ''}`}
                onClick={() => abrir(f)}
                disabled={estado === 'futuro'}
                title={TEXTO_ESTADO[estado]}
              >
                <span className="mes__numero">{Number(f.slice(8))}</span>
                {pesados?.estado === 'CALCULADO' && <span className="mes__dato">{entero(pesados.valor)}<small> pesados</small></span>}
                <span className="mes__estado">{TEXTO_ESTADO[estado]}</span>
              </button>
            );
          })}
        </div>
        <ul className="leyenda leyenda--estados">
          <li><span className="punto-estado punto-estado--cerrado" /> Confirmado</li>
          <li><span className="punto-estado punto-estado--borrador" /> En proceso</li>
          <li><span className="punto-estado punto-estado--alerta" /> En proceso con inconsistencias</li>
          <li><span className="punto-estado punto-estado--sin-registro" /> Pendiente (sin registro)</li>
        </ul>
      </section>

      <aside className="tarjeta historial__pendientes">
        <h3 className="tarjeta__titulo">Días por atender</h3>
        {porAtender.length === 0 ? (
          <p className="vacio vacio--ok"><Icono nombre="check" /> Todos los días del mes están confirmados.</p>
        ) : (
          <ul className="lista-dias">
            {porAtender.map(({ fecha, d, estado }) => (
              <li key={fecha}>
                <Link to={`/cierre/${fecha}`} onClick={() => cambiar(fecha)} className="lista-dias__enlace">
                  <span className={`punto-estado punto-estado--${estado}`} />
                  <span className="lista-dias__fecha">{fechaCorta(fecha)}</span>
                  <span className="lista-dias__motivo">
                    {estado === 'sin-registro'
                      ? 'Sin registro'
                      : estado === 'alerta'
                        ? `En proceso: ${d!.indicadores.inconsistencias.length} inconsistencia(s)`
                        : 'En proceso: falta confirmar'}
                  </span>
                  <Icono nombre="derecha" tamano={16} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

/** Días de un día o rango, con su estado de cierre y datos principales. */
function ListaDias({ p }: { p: IndicadoresPeriodo }) {
  const hoy = hoyISO();
  const { cambiar } = useFechaTrabajo();
  const porFecha = new Map(p.dias.map((d) => [d.fecha, d]));
  const fechas: string[] = [];
  for (let f = p.hasta; f >= p.desde; f = sumarDias(f, -1)) fechas.push(f);
  return (
    <section className="tarjeta">
      <div className="tabla-contenedor">
        <table className="tabla tabla--tarjetas">
          <thead>
            <tr>
              <th>Día</th>
              <th>Estado</th>
              <th className="num">Pesados</th>
              <th className="num">Apartados</th>
              <th className="num">Tiempo de pesaje</th>
              <th className="num">Caja</th>
              <th className="num">Novedades</th>
            </tr>
          </thead>
          <tbody>
            {fechas.map((f) => {
              const d = porFecha.get(f);
              const estado = estadoDe(f, d, hoy);
              const i = d?.indicadores;
              return (
                <tr key={f} className={estado === 'alerta' ? 'fila--alerta' : undefined} title={i?.inconsistencias.map((x) => x.mensaje).join('\n') || undefined}>
                  <td data-etiqueta="Día" className="celda-principal">
                    <Link to={`/cierre/${f}`} onClick={() => cambiar(f)}>
                      {aFecha(f).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </Link>
                  </td>
                  <td data-etiqueta="Estado">
                    <span className={`punto-estado punto-estado--${estado}`} /> {TEXTO_ESTADO[estado] || 'Futuro'}
                  </td>
                  <td data-etiqueta="Pesados" className="num">{i ? entero(i.animalesPesados.valor) : '—'}</td>
                  <td data-etiqueta="Apartados" className="num">{i ? entero(i.animalesApartados.valor) : '—'}</td>
                  <td data-etiqueta="Tiempo de pesaje" className="num">{i ? duracion(i.minutosPesaje.valor) : '—'}</td>
                  <td data-etiqueta="Caja" className="num">{i ? moneda(i.dineroCaja.valor) : '—'}</td>
                  <td data-etiqueta="Novedades" className="num">{i ? entero(i.novedades.registros) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Anio({ a }: { a: ResumenAnual }) {
  const hoy = hoyISO();
  return (
    <div className="meses">
      {a.meses.map((m) => {
        const futuro = `${m.mes}-01` > hoy;
        const completo = m.diasConRegistro > 0 && m.diasCerrados === m.diasConRegistro && !m.diasSinRegistro.length;
        return (
          <Link key={m.mes} to={`/historial?modo=mes&mes=${m.mes}`} className={`tarjeta-mes ${futuro ? 'tarjeta-mes--futuro' : ''}`}>
            <span className="tarjeta-mes__titulo">
              {nombreMes(m.mes).split(' ')[0]}
              {!futuro && m.diasConRegistro > 0 && (
                <span className={`insignia ${completo ? 'insignia--ok' : 'insignia--pendiente'}`}>{m.diasCerrados}/{m.diasConRegistro}</span>
              )}
            </span>
            {m.diasConRegistro ? (
              <>
                <span className="tarjeta-mes__valor">{entero(m.totales.animalesPesados)}<small> pesados</small></span>
                <span className="tarjeta-mes__dato">{entero(m.totales.animalesApartados)} apartados · {duracion(m.totales.minutosPesaje)} de pesaje</span>
                <span className="tarjeta-mes__dato">{moneda(m.totales.dineroCaja)} en caja</span>
                <span className="tarjeta-mes__barra" title={`${m.diasCerrados} de ${m.diasDelPeriodo} días cerrados`}>
                  <span style={{ width: `${(m.diasCerrados / m.diasDelPeriodo) * 100}%` }} />
                </span>
              </>
            ) : (
              <span className="tarjeta-mes__dato">{futuro ? 'Próximamente' : 'Sin registros'}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function HistorialPage() {
  const [periodo, cambiar] = usePeriodoSeleccionado('mes');
  const rangoExcedido = periodo.modo === 'rango' && diasEntre(periodo.desde, periodo.hasta) > MAXIMO_DIAS_RANGO;
  const esAnio = periodo.modo === 'anio';
  const mes = usePeriodo(periodo.desde, periodo.hasta, !esAnio && !rangoExcedido);
  const anio = useResumenAnual(periodo.desde.slice(0, 4), esAnio);
  const consulta = esAnio ? anio : mes;
  const total = esAnio ? anio.data?.total : mes.data;

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Historial de jornadas</p>
          <h1 className="pagina__titulo">{periodo.etiqueta}</h1>
        </div>
        <FiltroPeriodo periodo={periodo} cambiar={cambiar} />
      </header>

      {consulta.isError && <div className="banner banner--error">{(consulta.error as Error).message}</div>}
      {consulta.isPending && <p className="cargando">Cargando historial…</p>}

      {total && (
        <section className="kpis kpis--compactos">
          <Kpi icono="cierre" tono={total.diasCerrados === total.diasConRegistro && total.diasConRegistro ? 'ok' : 'alerta'} etiqueta="Días confirmados" valor={`${total.diasCerrados} de ${total.diasConRegistro}`}
            detalle={total.diasSinRegistro.length ? `${total.diasSinRegistro.length} día(s) sin registro` : undefined} />
          <Kpi icono="bovino" tono="marca" etiqueta="Animales pesados" valor={entero(total.totales.animalesPesados)} />
          <Kpi icono="apartado" tono="info" etiqueta="Apartados" valor={entero(total.totales.animalesApartados)} />
          <Kpi icono="dinero" tono="ok" etiqueta="Dinero en caja" valor={moneda(total.totales.dineroCaja)} />
        </section>
      )}

      {rangoExcedido && <div className="banner banner--error">El rango no puede superar {MAXIMO_DIAS_RANGO} días. Use el filtro por año para periodos más largos.</div>}
      {periodo.modo === 'mes' && mes.data && <Mes p={mes.data} />}
      {(periodo.modo === 'dia' || periodo.modo === 'rango') && mes.data && !rangoExcedido && <ListaDias p={mes.data} />}
      {esAnio && anio.data && <Anio a={anio.data} />}
    </div>
  );
}
