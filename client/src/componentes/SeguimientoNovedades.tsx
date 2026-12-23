import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ETIQUETAS_COMPARACION, ETIQUETAS_ESTADO_PESO, OPCIONES_CUARENTENA, textoPeso, type FiltroNovedades, type PesoMedido } from '@corrales/shared';
import { useSeguimientoNovedades } from '../api/jornadas';
import { descargarCsv } from '../utilidades/csv';
import { conSigno, entero } from '../utilidades/formato';
import { fechaCorta } from '../utilidades/periodo';
import { Campo } from './Campos';
import { GraficoDiferencias, TarjetaGrafico } from './graficos';
import { Icono } from './Icono';
import { Kpi } from './Kpi';

const POR_PAGINA = 25;

function Peso({ p }: { p: PesoMedido }) {
  if (p.estado === 'VALOR') return <span title={p.detalle ?? undefined}>{entero(p.valor)}</span>;
  return <span className="nota-celda" title={ETIQUETAS_ESTADO_PESO[p.estado]}>{p.estado === 'PENDIENTE' ? 'Pend.' : p.estado}</span>;
}

/** Seguimiento a pesaje de básculas entre dos fechas, con filtros, gráfico, resumen y exportación. */
export function SeguimientoNovedades({ desde, hasta }: { desde: string; hasta: string }) {
  const [filtros, setFiltros] = useState<Omit<FiltroNovedades, 'desde' | 'hasta'>>({});
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const consulta = useSeguimientoNovedades({ desde, hasta, ...filtros });
  const s = consulta.data;
  const cambiar = <K extends keyof typeof filtros>(k: K, v: (typeof filtros)[K]) => {
    setFiltros((f) => ({ ...f, [k]: v || undefined }));
    setVisibles(POR_PAGINA);
  };

  const exportar = () =>
    s &&
    descargarCsv(
      `novedades-bascula-${desde}-a-${hasta}`,
      ['Fecha', 'Propietario', 'Cuarentena', 'Peso camionero', 'Peso CBF', 'Repesaje', 'Comparación', 'Diferencia kg', '# Animales', 'Promedio por bovino', 'Estado', 'Observaciones'],
      s.registros.map((n) => [
        n.fecha,
        n.propietario,
        n.cuarentena ?? 'PENDIENTE',
        textoPeso(n.camionero) || 'PENDIENTE',
        textoPeso(n.cbf),
        textoPeso(n.repesaje) || 'PENDIENTE',
        ETIQUETAS_COMPARACION[n.calculo.tipoComparacion],
        n.calculo.diferenciaKg,
        n.numAnimales,
        n.calculo.promedioPorBovino === null ? null : Math.round(n.calculo.promedioPorBovino * 100) / 100,
        n.calculo.fueraDeLimite ? 'FUERA DE LÍMITE' : n.calculo.estado,
        n.observaciones,
      ]),
    );

  return (
    <div className="pila">
      <div className="barra-filtros">
        <Campo textoNoObligatorio="" etiqueta="Propietario" htmlFor="f-propietario">
          <input id="f-propietario" className="entrada entrada--mayusculas" placeholder="Todos" value={filtros.propietario ?? ''} onChange={(e) => cambiar('propietario', e.target.value)} />
        </Campo>
        <Campo textoNoObligatorio="" etiqueta="Cuarentena" htmlFor="f-cuarentena">
          <select id="f-cuarentena" className="entrada" value={filtros.cuarentena ?? ''} onChange={(e) => cambiar('cuarentena', e.target.value as FiltroNovedades['cuarentena'])}>
            <option value="">Todas</option>
            {OPCIONES_CUARENTENA.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
            <option value="PENDIENTE">Pendiente</option>
          </select>
        </Campo>
        <Campo textoNoObligatorio="" etiqueta="Estado" htmlFor="f-estado">
          <select id="f-estado" className="entrada" value={filtros.estado ?? ''} onChange={(e) => cambiar('estado', e.target.value as FiltroNovedades['estado'])}>
            <option value="">Todos</option>
            <option value="CALCULADA">Con diferencia</option>
            <option value="PENDIENTE">Pendiente de peso</option>
            <option value="SIN_COMPARACION">Sin comparación (ND / NO)</option>
            <option value="FUERA_LIMITE">Fuera de límite</option>
          </select>
        </Campo>
        <button type="button" className="boton boton--secundario" onClick={exportar} disabled={!s?.registros.length}>
          <Icono nombre="descargar" tamano={16} /> Exportar
        </button>
      </div>

      {consulta.isError && <div className="banner banner--error">{(consulta.error as Error).message}</div>}
      {consulta.isPending && <p className="cargando">Consultando…</p>}

      {s && (
        <>
          <section className="kpis kpis--compactos">
            <Kpi icono="novedades" etiqueta="Pesajes" valor={entero(s.resumen.registros)} detalle={`${entero(s.resumen.animales)} animales`} />
            <Kpi icono="indicadores" etiqueta="Diferencia total" valor={`${conSigno(s.resumen.diferenciaKgTotal)} kg`} detalle={`${s.resumen.calculadas} con diferencia`} />
            <Kpi icono="bovino" etiqueta="Promedio por bovino" valor={`${conSigno(s.resumen.promedioPorBovino)} kg`} />
            <Kpi icono="alerta" tono={s.resumen.fueraDeLimite || s.resumen.pendientes ? 'error' : 'neutro'} etiqueta="Por revisar" valor={entero(s.resumen.fueraDeLimite + s.resumen.pendientes)}
              detalle={`${s.resumen.pendientes} pendiente(s) · ${s.resumen.fueraDeLimite} fuera de límite · ${s.resumen.sinComparacion} ND/NO`} />
          </section>

          <TarjetaGrafico titulo="Diferencias de peso" subtitulo="Pesajes según la diferencia promedio por bovino (kg). Los pesos ND, NO o pendientes no se toman como cero." vacio={!s.resumen.calculadas && 'No hay pesajes con diferencia calculada.'} alto={220}>
            <GraficoDiferencias novedades={s.registros} limite={s.configuracion.limiteDiferenciaKgBovino} />
          </TarjetaGrafico>

          <section className="tarjeta">
            {s.registros.length === 0 ? (
              <p className="vacio">No hay pesajes con este filtro.</p>
            ) : (
              <>
                <div className="tabla-contenedor">
                  <table className="tabla tabla--tarjetas">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Propietario</th>
                        <th className="num">Camionero</th>
                        <th className="num">CBF</th>
                        <th className="num">Repesaje</th>
                        <th className="num">Dif. kg</th>
                        <th className="num">Animales</th>
                        <th className="num">Prom./bovino</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.registros.slice(0, visibles).map((n) => (
                        <tr key={n.id} className={n.calculo.fueraDeLimite ? 'fila--error' : undefined} title={`${ETIQUETAS_COMPARACION[n.calculo.tipoComparacion]} · ${n.calculo.explicacion}${n.observaciones ? ` · ${n.observaciones}` : ''}`}>
                          <td data-etiqueta="Fecha"><Link to={`/novedades/${n.fecha}`}>{fechaCorta(n.fecha)}</Link></td>
                          <td data-etiqueta="Propietario" className="celda-principal">
                            {n.propietario}
                            {n.cuarentena === null && <span className="nota-celda"> · cuarentena pend.</span>}
                          </td>
                          <td data-etiqueta="Camionero" className="num"><Peso p={n.camionero} /></td>
                          <td data-etiqueta="CBF" className="num"><Peso p={n.cbf} /></td>
                          <td data-etiqueta="Repesaje" className="num"><Peso p={n.repesaje} /></td>
                          <td data-etiqueta="Dif. kg" className="num fuerte">
                            {n.calculo.diferenciaKg === null ? <span className="nota-celda">{n.calculo.estado === 'PENDIENTE' ? 'Pendiente' : 'Sin comparación'}</span> : conSigno(n.calculo.diferenciaKg)}
                          </td>
                          <td data-etiqueta="Animales" className="num">{n.numAnimales}</td>
                          <td data-etiqueta="Prom./bovino" className="num">{conSigno(n.calculo.promedioPorBovino)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {visibles < s.registros.length && (
                  <div className="pie-lista">
                    <span className="nota-celda">Mostrando {visibles} de {s.registros.length}</span>
                    <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => setVisibles((v) => v + POR_PAGINA * 2)}>
                      Mostrar más
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
