import { Link, useLocation } from 'react-router-dom';
import type { ResumenAnual, IndicadoresPeriodo } from '@corrales/shared';
import { usePeriodo, useResumenAnual, useSeguimientoNovedades } from '../api/jornadas';
import { FiltroPeriodo, usePeriodoSeleccionado } from '../componentes/FiltroPeriodo';
import {
  GraficoCumplimiento,
  GraficoDiferencias,
  GraficoParadas,
  GraficoPesajePorHora,
  GraficoSerie,
  GraficoTiempo,
  LeyendaParadas,
  Medidor,
  TarjetaGrafico,
  type PuntoSerie,
} from '../componentes/graficos';
import { Kpi, variacion } from '../componentes/Kpi';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { duracion, entero, hoyISO, moneda, sumarDias } from '../utilidades/formato';
import { fechaCorta, mesCorto, nombreMes, periodoAnterior } from '../utilidades/periodo';
import { DescripcionFormulas } from './jornada/IndicadoresPanel';

type PuntoCompleto = PuntoSerie & { operatividad: number | null };

function serieDias(p: IndicadoresPeriodo | undefined): PuntoCompleto[] {
  return (p?.dias ?? []).map((d) => ({
    etiqueta: fechaCorta(d.fecha),
    detalle: d.fecha,
    pesados: d.indicadores.animalesPesados.valor,
    velocidad: d.indicadores.velocidadHora.valor,
    cumplimiento: d.indicadores.cumplimientoPct.valor,
    operatividad: d.indicadores.operatividadPct.valor,
  }));
}

function serieMeses(a: ResumenAnual | undefined): PuntoCompleto[] {
  return (a?.meses ?? []).map((m) => ({
    etiqueta: mesCorto(m.mes),
    detalle: nombreMes(m.mes),
    pesados: m.diasConRegistro ? m.totales.animalesPesados : null,
    velocidad: m.velocidadHora.valor,
    cumplimiento: m.cumplimientoPct.valor,
    operatividad: m.operatividadPct.valor,
  }));
}

export function IndicadoresPage() {
  const [periodo, cambiar] = usePeriodoSeleccionado('mes');
  const { search } = useLocation();
  const trabajo = useFechaTrabajo();
  const anterior = periodoAnterior(periodo, hoyISO());
  const actual = usePeriodo(periodo.desde, periodo.hasta);
  const previo = usePeriodo(anterior.desde, anterior.hasta);
  const esAnio = periodo.modo === 'anio';
  const esDia = periodo.modo === 'dia';
  const anual = useResumenAnual(periodo.desde.slice(0, 4), esAnio);
  const serie = usePeriodo(sumarDias(periodo.hasta, -13), periodo.hasta, esDia);
  const novedades = useSeguimientoNovedades({ desde: periodo.desde, hasta: periodo.hasta });

  const p = actual.data;
  const a = previo.data;
  const t = p?.totales;
  const ta = a?.totales;
  const puntos = esAnio ? serieMeses(anual.data) : serieDias(esDia ? serie.data : p);
  const comparar = `frente a ${anterior.etiqueta}`;

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Indicadores operativos</p>
          <h1 className="pagina__titulo">{periodo.etiqueta}</h1>
        </div>
        <FiltroPeriodo periodo={periodo} cambiar={cambiar} />
      </header>

      {actual.isError && <div className="banner banner--error">{(actual.error as Error).message}</div>}
      {actual.isPending && <p className="cargando">Calculando indicadores…</p>}

      {p && t && (
        <>
          <p className="nota nota--periodo">
            {p.diasConRegistro} de {p.diasDelPeriodo} día(s) con registro · {p.diasCerrados} confirmado(s)
            {p.diasAbiertos.length > 0 && ` · ${p.diasAbiertos.length} en proceso (cifras provisionales)`} · Variaciones {comparar}.
          </p>
          <section className="kpis" aria-label="Indicadores del periodo">
            <Kpi icono="bovino" tono="marca" etiqueta="Animales pesados" valor={entero(t.animalesPesados)} variacion={variacion(t.animalesPesados, ta?.animalesPesados)} />
            <Kpi icono="apartado" etiqueta="Animales apartados" valor={entero(t.animalesApartados)} variacion={variacion(t.animalesApartados, ta?.animalesApartados)}
              detalle={`${entero(t.animalesCaliente)} caliente · ${entero(t.animalesCava)} cava`} />
            <Kpi icono="velocidad" tono="info" etiqueta="Velocidad de pesaje" indicador={p.velocidadHora} formato="hora" variacion={variacion(p.velocidadHora.valor, a?.velocidadHora.valor)} />
            <Kpi icono="indicadores" tono="ok" etiqueta="Operatividad" indicador={p.operatividadPct} formato="pct" variacion={variacion(p.operatividadPct.valor, a?.operatividadPct.valor)} />
            <Kpi icono="tiempos" etiqueta="Tiempo operativo" valor={duracion(t.minutosOperativos)} variacion={variacion(t.minutosOperativos, ta?.minutosOperativos)}
              detalle={`${duracion(t.minutosPesaje)} pesando`} />
            <Kpi icono="paradas" tono="alerta" etiqueta="Tiempo de inactividad" valor={duracion(t.minutosNoPesaje)} variacion={variacion(t.minutosNoPesaje, ta?.minutosNoPesaje)}
              detalle={`${duracion(t.minutosParadas)} en paradas`} />
            <Kpi icono="dinero" tono="ok" etiqueta="Dinero en caja" valor={moneda(t.dineroCaja)} variacion={variacion(t.dineroCaja, ta?.dineroCaja)} />
            <Kpi icono="novedades" tono={t.novedadesFueraDeLimite ? 'error' : 'neutro'} etiqueta="Novedades de báscula" valor={entero(t.novedades)}
              detalle={t.novedadesFueraDeLimite ? `${t.novedadesFueraDeLimite} fuera de límite` : undefined} />
          </section>

          <div className="rejilla-graficos">
            <TarjetaGrafico
              titulo={esAnio ? 'Comparación entre meses' : 'Comparación entre días'}
              subtitulo={esAnio ? 'Animales pesados y velocidad por mes' : esDia ? 'Últimos 14 días · toque una barra para ver ese día' : 'Toque una barra para ver ese día'}
              vacio={!puntos.some((x) => x.pesados !== null) && 'Sin datos en el periodo.'}
              alto={280}
            >
              <GraficoSerie
                datos={puntos}
                meta={p.configuracion.metaAnimalesHora}
                alClic={esAnio ? (x) => cambiar({ modo: 'mes', mes: anual.data!.meses[puntos.indexOf(x as PuntoCompleto)]!.mes }) : (x) => x.detalle && (trabajo.cambiar(x.detalle), cambiar({ modo: 'dia', fecha: x.detalle }))}
              />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Pesaje por hora" subtitulo={esDia ? 'Animales pesados y velocidad por franja' : 'Promedio diario de animales pesados y velocidad por franja'} vacio={!p.porFranja.some((f) => f.dias > 0) && 'Sin control de tiempos en el periodo.'} alto={280}>
              <GraficoPesajePorHora
                datos={p.porFranja.map((f) => ({ ...f, animalesPesados: f.dias ? Math.round(f.animalesPesados / f.dias) : null }))}
                meta={p.configuracion.metaAnimalesHora}
              />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Pesaje frente a inactividad" subtitulo={`${duracion(t.minutosOperativos)} de tiempo operativo`} vacio={!t.minutosOperativos && 'Sin control de tiempos en el periodo.'}>
              <GraficoTiempo pesaje={t.minutosPesaje} noPesaje={t.minutosNoPesaje} paradas={t.minutosParadas} />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Motivos de paradas" subtitulo={<LeyendaParadas />} vacio={!p.paradasPorMotivo.length && 'No hay paradas en el periodo.'}>
              <GraficoParadas motivos={p.paradasPorMotivo} />
            </TarjetaGrafico>
            <TarjetaGrafico
              titulo="Cumplimiento de metas"
              subtitulo={esAnio ? 'Por mes' : 'Por día'}
              vacio={!puntos.some((x) => x.cumplimiento !== null || x.operatividad !== null) && 'Sin datos para calcular el cumplimiento.'}
            >
              <GraficoCumplimiento datos={puntos} metaOperatividad={p.configuracion.metaOperatividadPct} />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Resultado del periodo" subtitulo={<DescripcionFormulas config={p.configuracion} />} alto={190}>
              <div className="medidores">
                <Medidor valor={p.cumplimientoPct.valor} etiqueta="Cumplimiento" />
                <Medidor valor={p.operatividadPct.valor} meta={p.configuracion.metaOperatividadPct ?? 100} etiqueta="Operatividad" />
              </div>
            </TarjetaGrafico>
            <TarjetaGrafico
              titulo="Diferencias de peso"
              subtitulo="Pesajes según la diferencia promedio por bovino (kg)"
              vacio={!novedades.data?.resumen.calculadas && (novedades.isPending ? 'Cargando…' : 'No hay pesajes con diferencia calculada en el periodo.')}
              acciones={<Link to={`/reportes${search ? `${search}&` : '?'}vista=novedades`} className="boton boton--texto">Ver detalle</Link>}
            >
              <GraficoDiferencias novedades={novedades.data?.registros ?? []} limite={p.configuracion.limiteDiferenciaKgBovino} />
            </TarjetaGrafico>
          </div>

          {p.inconsistencias.length > 0 && (
            <div className="incidencias incidencias--advertencia">
              <h3>Inconsistencias del periodo</h3>
              <ul>
                {p.inconsistencias.slice(0, 12).map((x) => (
                  <li key={`${x.campo}-${x.mensaje}`}>{x.mensaje}</li>
                ))}
                {p.inconsistencias.length > 12 && <li>Y {p.inconsistencias.length - 12} más: vea el detalle en Reportes.</li>}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
