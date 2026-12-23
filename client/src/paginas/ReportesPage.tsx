import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PERMISOS, TIPOS_PARADA, TIPOS_REPORTE, type FormatoReporte, type IndicadoresPeriodo, type ResumenAnual, type TipoReporte } from '@corrales/shared';
import { descargarArchivo } from '../api/cliente';
import { useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { usePeriodo, useResumenAnual } from '../api/jornadas';
import { FiltroPeriodo, usePeriodoSeleccionado } from '../componentes/FiltroPeriodo';
import { COLOR_PARADA } from '../componentes/graficos';
import { Icono } from '../componentes/Icono';
import { ValorIndicador } from '../componentes/Indicadores';
import { SeguimientoNovedades } from '../componentes/SeguimientoNovedades';
import { descargarCsv } from '../utilidades/csv';
import { conSigno, duracion, entero, moneda } from '../utilidades/formato';
import { fechaCorta, nombreMes } from '../utilidades/periodo';
import { DescripcionFormulas } from './jornada/IndicadoresPanel';

const VISTAS = [
  { id: 'descargas', nombre: 'Descargar Excel / PDF' },
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'detalle', nombre: 'Detalle' },
  { id: 'paradas', nombre: 'Paradas' },
  { id: 'novedades', nombre: 'Diferencias de peso' },
] as const;
type Vista = (typeof VISTAS)[number]['id'];

const nombreParada = (c: string) => TIPOS_PARADA.find((t) => t.codigo === c)?.nombre ?? c;
const redondear = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

function Resumen({ p }: { p: IndicadoresPeriodo }) {
  const t = p.totales;
  const grupo = (titulo: string, filas: [string, React.ReactNode][]) => (
    <section className="tarjeta">
      <h3 className="tarjeta__titulo">{titulo}</h3>
      <dl className="resumen__lista">
        {filas.map(([e, v]) => (
          <div key={e}>
            <dt>{e}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <div className="pila">
      <div className="rejilla-reporte">
        {grupo('Pesaje y apartado', [
          ['Animales pesados en pie', entero(t.animalesPesados)],
          ['Pesados de ficho', entero(t.pesadosFicho)],
          ['Llegados durante el día', entero(t.pesadosLlegados)],
          ['Pesados autorizados', entero(t.pesadosAutorizados)],
          ['Apartado caliente', entero(t.animalesCaliente)],
          ['Apartado cava', entero(t.animalesCava)],
          ['Total apartados', entero(t.animalesApartados)],
          ['Total beneficio', entero(t.totalBeneficio)],
        ])}
        {grupo('Tiempos y rendimiento', [
          ['Tiempo de pesaje', duracion(t.minutosPesaje)],
          ['Tiempo de inactividad', duracion(t.minutosNoPesaje)],
          ['Tiempo operativo', duracion(t.minutosOperativos)],
          ['Tiempo perdido por paradas', duracion(t.minutosParadas)],
          ['Animales por minuto', <ValorIndicador i={p.animalesPorMinuto} formato="decimal" />],
          ['Velocidad de pesaje', <ValorIndicador i={p.velocidadHora} formato="hora" />],
          ['% operatividad', <ValorIndicador i={p.operatividadPct} formato="pct" />],
          ['% cumplimiento', <ValorIndicador i={p.cumplimientoPct} formato="pct" />],
        ])}
        {grupo('Caja, permanencia y báscula', [
          ['Dinero en caja', moneda(t.dineroCaja)],
          ['Animales con más de 24 h', entero(t.animalesMas24h)],
          ['Animales con más de 48 h', entero(t.animalesMas48h)],
          ['Cambios de pesos', entero(t.cambiosPesos)],
          ['Calibración', duracion(t.minutosCalibracion)],
          ['Novedades de báscula', entero(t.novedades)],
          ['Fuera de límite', entero(t.novedadesFueraDeLimite)],
          ['Diferencia acumulada', `${conSigno(t.diferenciaKgNovedades)} kg`],
        ])}
      </div>
      <DescripcionFormulas config={p.configuracion} />
      <p className="nota">Los porcentajes del periodo se recalculan con los totales; no son el promedio de los porcentajes diarios.</p>
      {p.inconsistencias.length > 0 && (
        <div className="incidencias incidencias--advertencia">
          <h3>Inconsistencias entre los registros diarios y el consolidado</h3>
          <ul>
            {p.inconsistencias.map((x) => (
              <li key={`${x.campo}-${x.mensaje}`}>{x.mensaje}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DetalleDias({ p }: { p: IndicadoresPeriodo }) {
  const exportar = () =>
    descargarCsv(
      `consolidado-${p.desde}-a-${p.hasta}`,
      ['Fecha', 'Estado', 'Pesados', 'Caliente', 'Cava', 'Min. pesaje', 'Min. no pesaje', 'Min. paradas', 'Animales/min', 'Velocidad/h', '% operatividad', '% cumplimiento', 'Dinero en caja', 'Novedades', 'Inconsistencias'],
      p.dias.map((d) => {
        const i = d.indicadores;
        return [
          d.fecha, d.estado ?? '', i.animalesPesados.valor, i.animalesCaliente.valor, i.animalesCava.valor, i.minutosPesaje.valor, i.minutosNoPesaje.valor,
          i.minutosParadas.valor, redondear(i.animalesPorMinuto.valor), redondear(i.velocidadHora.valor), redondear(i.operatividadPct.valor),
          redondear(i.cumplimientoPct.valor), i.dineroCaja.valor, i.novedades.registros, i.inconsistencias.map((x) => x.mensaje).join(' | '),
        ];
      }),
    );
  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">Detalle por día</h3>
        <button type="button" className="boton boton--secundario boton--pequeno" onClick={exportar} disabled={!p.dias.length}>
          <Icono nombre="descargar" tamano={16} /> Exportar
        </button>
      </header>
      {!p.dias.length ? (
        <p className="vacio">No hay jornadas registradas en el periodo.</p>
      ) : (
        <div className="tabla-contenedor">
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Día</th>
                <th className="num">Pesados</th>
                <th className="num">Apartados</th>
                <th className="num">Tiempo operativo</th>
                <th className="num">Velocidad</th>
                <th className="num">Operatividad</th>
                <th className="num">Caja</th>
              </tr>
            </thead>
            <tbody>
              {p.dias.map((d) => {
                const i = d.indicadores;
                return (
                  <tr key={d.fecha} className={i.inconsistencias.length ? 'fila--alerta' : undefined} title={i.inconsistencias.map((x) => x.mensaje).join('\n') || undefined}>
                    <td data-etiqueta="Día" className="celda-principal">
                      <Link to={`/cierre/${d.fecha}`}>{fechaCorta(d.fecha)}</Link>{' '}
                      <span className={`punto-estado punto-estado--${(d.estado ?? 'nueva').toLowerCase()}`} title={d.estado === 'CERRADO' ? 'Confirmado' : 'En proceso'} />
                      {i.inconsistencias.length > 0 && <span className="insignia insignia--pendiente">{i.inconsistencias.length}</span>}
                    </td>
                    <td data-etiqueta="Pesados" className="num"><ValorIndicador i={i.animalesPesados} /></td>
                    <td data-etiqueta="Apartados" className="num"><ValorIndicador i={i.animalesApartados} /></td>
                    <td data-etiqueta="Tiempo operativo" className="num">{i.minutosOperativos.estado === 'CALCULADO' ? duracion(i.minutosOperativos.valor) : <ValorIndicador i={i.minutosOperativos} />}</td>
                    <td data-etiqueta="Velocidad" className="num"><ValorIndicador i={i.velocidadHora} formato="hora" /></td>
                    <td data-etiqueta="Operatividad" className="num"><ValorIndicador i={i.operatividadPct} formato="pct" /></td>
                    <td data-etiqueta="Caja" className="num"><ValorIndicador i={i.dineroCaja} formato="moneda" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DetalleMeses({ a }: { a: ResumenAnual }) {
  const meses = a.meses.filter((m) => m.diasConRegistro > 0);
  const exportar = () =>
    descargarCsv(
      `consolidado-anual-${a.anio}`,
      ['Mes', 'Días con registro', 'Días cerrados', 'Pesados', 'Apartados', 'Min. pesaje', 'Min. no pesaje', 'Min. paradas', 'Velocidad/h', '% operatividad', '% cumplimiento', 'Dinero en caja', 'Novedades'],
      meses.map((m) => [
        m.mes, m.diasConRegistro, m.diasCerrados, m.totales.animalesPesados, m.totales.animalesApartados, m.totales.minutosPesaje, m.totales.minutosNoPesaje,
        m.totales.minutosParadas, redondear(m.velocidadHora.valor), redondear(m.operatividadPct.valor), redondear(m.cumplimientoPct.valor), m.totales.dineroCaja, m.totales.novedades,
      ]),
    );
  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">Detalle por mes</h3>
        <button type="button" className="boton boton--secundario boton--pequeno" onClick={exportar} disabled={!meses.length}>
          <Icono nombre="descargar" tamano={16} /> Exportar
        </button>
      </header>
      {!meses.length ? (
        <p className="vacio">No hay jornadas registradas en el año.</p>
      ) : (
        <div className="tabla-contenedor">
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Mes</th>
                <th className="num">Días</th>
                <th className="num">Pesados</th>
                <th className="num">Apartados</th>
                <th className="num">Velocidad</th>
                <th className="num">Operatividad</th>
                <th className="num">Caja</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.mes}>
                  <td data-etiqueta="Mes" className="celda-principal"><Link to={`/reportes?modo=mes&mes=${m.mes}&vista=detalle`}>{nombreMes(m.mes)}</Link></td>
                  <td data-etiqueta="Días" className="num">{m.diasCerrados}/{m.diasConRegistro}</td>
                  <td data-etiqueta="Pesados" className="num">{entero(m.totales.animalesPesados)}</td>
                  <td data-etiqueta="Apartados" className="num">{entero(m.totales.animalesApartados)}</td>
                  <td data-etiqueta="Velocidad" className="num"><ValorIndicador i={m.velocidadHora} formato="hora" /></td>
                  <td data-etiqueta="Operatividad" className="num"><ValorIndicador i={m.operatividadPct} formato="pct" /></td>
                  <td data-etiqueta="Caja" className="num">{moneda(m.totales.dineroCaja)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Paradas({ p }: { p: IndicadoresPeriodo }) {
  const total = p.totales.minutosParadas;
  const exportar = () =>
    descargarCsv(`paradas-${p.desde}-a-${p.hasta}`, ['Tipo', 'Motivo', 'Veces', 'Minutos'], p.paradasPorMotivo.map((m) => [nombreParada(m.tipo), m.motivo, m.veces, m.minutos]));
  return (
    <div className="pila">
      <section className="tarjeta">
        <h3 className="tarjeta__titulo">Tiempo por tipo de parada</h3>
        <ul className="barras-tipo">
          {TIPOS_PARADA.map((t) => {
            const min = p.totales.paradasPorTipo[t.codigo];
            return (
              <li key={t.codigo}>
                <span>{t.nombre}</span>
                <span className="barras-tipo__barra">
                  <span style={{ width: `${total ? (min / total) * 100 : 0}%`, background: COLOR_PARADA[t.codigo] }} />
                </span>
                <strong>{duracion(min)}</strong>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="tarjeta">
        <header className="tarjeta__barra">
          <h3 className="tarjeta__titulo">Motivos</h3>
          <button type="button" className="boton boton--secundario boton--pequeno" onClick={exportar} disabled={!p.paradasPorMotivo.length}>
            <Icono nombre="descargar" tamano={16} /> Exportar
          </button>
        </header>
        {!p.paradasPorMotivo.length ? (
          <p className="vacio">No hay paradas en el periodo.</p>
        ) : (
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Motivo</th>
                <th>Tipo</th>
                <th className="num">Veces</th>
                <th className="num">Tiempo</th>
              </tr>
            </thead>
            <tbody>
              {p.paradasPorMotivo.map((m) => (
                <tr key={`${m.tipo}-${m.motivo}`}>
                  <td data-etiqueta="Motivo" className="celda-principal">{m.motivo}</td>
                  <td data-etiqueta="Tipo"><span className={`etiqueta etiqueta--${m.tipo.toLowerCase()}`}>{nombreParada(m.tipo)}</span></td>
                  <td data-etiqueta="Veces" className="num">{m.veces}</td>
                  <td data-etiqueta="Tiempo" className="num fuerte">{duracion(m.minutos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

/** Los 8 reportes del Excel, generados por el servidor en Excel o PDF para el periodo elegido. */
function DescargaReportes({ desde, hasta }: { desde: string; hasta: string }) {
  const avisos = useAvisos();
  const [generando, setGenerando] = useState<string | null>(null);
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
  const descargar = async (tipo: TipoReporte, formato: FormatoReporte) => {
    setGenerando(`${tipo}.${formato}`);
    try {
      await descargarArchivo(`/reportes/${tipo}?desde=${desde}&hasta=${hasta}&formato=${formato}`, `${tipo}-${desde}-${hasta}.${formato}`);
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo generar el reporte.');
    } finally {
      setGenerando(null);
    }
  };
  if (dias > 400) return <div className="banner banner--error">El rango máximo de un reporte es de 400 días.</div>;
  return (
    <div className="rejilla-descargas">
      {TIPOS_REPORTE.map((r) => (
        <section key={r.codigo} className="tarjeta descarga">
          <h3 className="tarjeta__titulo">{r.nombre}</h3>
          <p className="descarga__texto">{r.descripcion}</p>
          <div className="descarga__acciones">
            {(['xlsx', 'pdf'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`boton ${f === 'xlsx' ? 'boton--primario' : 'boton--secundario'} boton--pequeno`}
                disabled={generando !== null}
                onClick={() => descargar(r.codigo, f)}
              >
                <Icono nombre="descargar" tamano={16} /> {generando === `${r.codigo}.${f}` ? 'Generando…' : f === 'xlsx' ? 'Excel' : 'PDF'}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function ReportesPage() {
  const { puede } = useSesion();
  const analisis = puede(PERMISOS.INDICADORES_VER) || puede(PERMISOS.HISTORIAL_VER);
  const vistas = VISTAS.filter((v) => v.id === 'descargas' || analisis);
  const [periodo, cambiar] = usePeriodoSeleccionado('mes');
  const [params] = useSearchParams();
  const [vista, setVista] = useState<Vista>(() => vistas.find((v) => v.id === params.get('vista'))?.id ?? 'descargas');
  const datos = usePeriodo(periodo.desde, periodo.hasta, analisis && vista !== 'descargas');
  const anual = useResumenAnual(periodo.desde.slice(0, 4), periodo.modo === 'anio' && vista === 'detalle');
  const p = datos.data;

  return (
    <div className="analisis reporte">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Reporte consolidado</p>
          <h1 className="pagina__titulo">{periodo.etiqueta}</h1>
        </div>
        <div className="pagina__acciones">
          <FiltroPeriodo periodo={periodo} cambiar={cambiar} />
          <button type="button" className="boton boton--secundario no-imprimir" onClick={() => window.print()} title="Imprimir o guardar como PDF">
            <Icono nombre="imprimir" tamano={16} /> Imprimir
          </button>
        </div>
      </header>

      <nav className="segmentado segmentado--pestanas no-imprimir" aria-label="Vistas del reporte">
        {vistas.map((v) => (
          <button key={v.id} type="button" className={`segmentado__opcion ${vista === v.id ? 'segmentado__opcion--activa' : ''}`} onClick={() => setVista(v.id)}>
            {v.nombre}
          </button>
        ))}
      </nav>

      {vista === 'descargas' && <DescargaReportes desde={periodo.desde} hasta={periodo.hasta} />}

      {vista !== 'descargas' && datos.isError && <div className="banner banner--error">{(datos.error as Error).message}</div>}
      {vista !== 'descargas' && datos.isPending && <p className="cargando">Generando reporte…</p>}

      {vista !== 'descargas' && p && (
        <>
          <p className="nota nota--periodo">
            {p.diasConRegistro} de {p.diasDelPeriodo} día(s) con registro · {p.diasCerrados} confirmado(s)
            {p.diasAbiertos.length > 0 && ` · ${p.diasAbiertos.length} en proceso (cifras provisionales)`}
          </p>
          {vista === 'resumen' && <Resumen p={p} />}
          {vista === 'detalle' && (periodo.modo === 'anio' ? anual.data ? <DetalleMeses a={anual.data} /> : <p className="cargando">Cargando meses…</p> : <DetalleDias p={p} />)}
          {vista === 'paradas' && <Paradas p={p} />}
          {vista === 'novedades' && <SeguimientoNovedades key={`${periodo.desde}-${periodo.hasta}`} desde={periodo.desde} hasta={periodo.hasta} />}
        </>
      )}
    </div>
  );
}
