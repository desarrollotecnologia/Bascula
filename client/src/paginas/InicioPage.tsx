import { Link, useNavigate } from 'react-router-dom';
import { PERMISOS, PERMISOS_VER_JORNADA, type DetalleJornada, type MotivoParada } from '@corrales/shared';
import { useCatalogos, useJornada, usePeriodo } from '../api/jornadas';
import { useSesion } from '../auth/Sesion';
import {
  GraficoParadas,
  GraficoPesajePorHora,
  GraficoSerie,
  GraficoTiempo,
  LeyendaParadas,
  Medidor,
  TarjetaGrafico,
} from '../componentes/graficos';
import { Icono, type NombreIcono } from '../componentes/Icono';
import { Kpi } from '../componentes/Kpi';
import { useAccesoJornada } from '../hooks/acceso';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { duracion, entero, fechaLarga, hoyISO, sumarDias } from '../utilidades/formato';
import { fechaCorta } from '../utilidades/periodo';
import { AccionesCierre, EstadoJornada, SECCIONES } from './JornadaPage';

function saludo() {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

function motivosDelDia(d: DetalleJornada): MotivoParada[] {
  const m = new Map<string, MotivoParada>();
  for (const p of d.paradas) {
    const k = `${p.tipo}|${p.motivo.trim().toUpperCase()}`;
    const x = m.get(k) ?? { tipo: p.tipo, motivo: p.motivo.trim(), minutos: 0, veces: 0 };
    x.minutos += p.duracionMin;
    x.veces += 1;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.minutos - a.minutos);
}

/** Estado de cada sección del día, para guiar el registro con un clic. */
function avance(d: DetalleJornada, totalFranjas: number): Record<(typeof SECCIONES)[number]['id'], { texto: string; listo: boolean; alerta?: boolean }> {
  const errores = d.validacion.errores.length;
  const n = d.indicadores.novedades;
  return {
    cierre: d.jornada?.estado === 'CERRADO' ? { texto: 'Confirmado', listo: true } : errores ? { texto: `${errores} dato(s) pendiente(s)`, listo: false, alerta: true } : { texto: 'Completo', listo: true },
    apartado: d.apartados.length ? { texto: `${d.apartados.length} registro(s)`, listo: true } : { texto: 'Sin registros', listo: false },
    tiempos: { texto: `${d.tiempos.length} de ${totalFranjas} franjas`, listo: totalFranjas > 0 && d.tiempos.length >= totalFranjas },
    paradas: d.paradas.length ? { texto: `${d.paradas.length} · ${duracion(d.indicadores.minutosParadas.valor)}`, listo: true } : { texto: 'Sin paradas', listo: true },
    novedades: n.pendientes
      ? { texto: `${n.pendientes} pendiente(s) de peso`, listo: false, alerta: true }
      : d.novedades.length
        ? { texto: `${d.novedades.length} pesaje(s)`, listo: true }
        : { texto: 'Sin registros', listo: false },
  };
}

const ICONOS: Record<string, NombreIcono> = { cierre: 'cierre', apartado: 'apartado', tiempos: 'tiempos', paradas: 'paradas', novedades: 'novedades' };

export function InicioPage() {
  const { puede } = useSesion();
  return PERMISOS_VER_JORNADA.some(puede) ? <InicioOperacion /> : <InicioSinOperacion />;
}

/** Usuarios sin acceso a la operación diaria (p. ej. solo reportes o administración). */
function InicioSinOperacion() {
  const { usuario, puede } = useSesion();
  const accesos: { ruta: string; titulo: string; icono: NombreIcono; permiso: boolean }[] = [
    { ruta: '/indicadores', titulo: 'Indicadores', icono: 'indicadores', permiso: puede(PERMISOS.INDICADORES_VER) },
    { ruta: '/reportes', titulo: 'Reportes', icono: 'reportes', permiso: puede(PERMISOS.REPORTES_DESCARGAR) },
    { ruta: '/configuracion', titulo: 'Configuración', icono: 'configuracion', permiso: puede(PERMISOS.CONFIGURACION_ADMIN) },
  ];
  const disponibles = accesos.filter((a) => a.permiso);
  return (
    <div className="inicio">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">
            {saludo()}, {usuario?.nombre.split(' ')[0]}
          </p>
          <h1 className="pagina__titulo">Control Operativo de Báscula y Corrales</h1>
        </div>
      </header>
      {disponibles.length ? (
        <ol className="pasos">
          {disponibles.map((a) => (
            <li key={a.ruta}>
              <Link to={a.ruta} className="paso paso--listo">
                <span className="paso__icono">
                  <Icono nombre={a.icono} />
                </span>
                <span className="paso__titulo">{a.titulo}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="banner banner--info">Su rol no tiene permisos asignados. Solicite acceso a un administrador.</div>
      )}
    </div>
  );
}

function InicioOperacion() {
  const { usuario, puede } = useSesion();
  const { fecha, cambiar } = useFechaTrabajo();
  const navegar = useNavigate();
  const jornada = useJornada(fecha);
  const catalogos = useCatalogos();
  const tendencia = usePeriodo(sumarDias(fecha, -13), fecha, puede(PERMISOS.INDICADORES_VER) || puede(PERMISOS.HISTORIAL_VER));
  const d = jornada.data;
  const i = d?.indicadores;
  const hoy = hoyISO();
  const editable = useAccesoJornada(d).alguno;

  return (
    <div className="inicio">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">
            {saludo()}, {usuario?.nombre.split(' ')[0]}
          </p>
          <h1 className="pagina__titulo">Operación del {fecha === hoy ? 'día' : fechaCorta(fecha)}</h1>
        </div>
        <div className="selector-fecha">
          <button type="button" className="boton boton--icono" onClick={() => cambiar(sumarDias(fecha, -1))} aria-label="Día anterior">
            <Icono nombre="izquierda" />
          </button>
          <input type="date" className="entrada selector-fecha__entrada" value={fecha} max={hoy} onChange={(e) => e.target.value && cambiar(e.target.value)} aria-label="Fecha" />
          <button type="button" className="boton boton--icono" onClick={() => cambiar(sumarDias(fecha, 1))} disabled={fecha >= hoy} aria-label="Día siguiente">
            <Icono nombre="derecha" />
          </button>
          {fecha !== hoy && (
            <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => cambiar(hoy)}>
              Hoy
            </button>
          )}
        </div>
      </header>

      {jornada.isError && <div className="banner banner--error">{(jornada.error as Error).message}</div>}
      {jornada.isPending && <p className="cargando">Cargando la operación…</p>}

      {d && i && (
        <>
          <section className="estado-dia">
            <div className="estado-dia__resumen">
              <div className="estado-dia__titulo">
                <span className="pagina__antetitulo">{fechaLarga(fecha)}</span>
                <EstadoJornada detalle={d} />
              </div>
              <p className="estado-dia__texto">
                {d.jornada?.estado === 'CERRADO'
                  ? `Cierre confirmado por ${d.jornada.cerradoPor ?? '—'}. La información es de solo lectura.`
                  : d.validacion.errores.length
                    ? `Faltan ${d.validacion.errores.length} dato(s) obligatorio(s) para confirmar el cierre.`
                    : d.jornada
                      ? 'Toda la información obligatoria está registrada. Ya puede confirmar el cierre.'
                      : 'Aún no hay registros para esta fecha. Empiece por el cierre diario o el control de tiempos.'}
              </p>
            </div>
            <div className="estado-dia__acciones">
              {editable && d.validacion.errores.length > 0 && (
                <Link to={`/cierre/${fecha}`} className="boton boton--primario">
                  <Icono nombre="mas" tamano={16} /> Registrar
                </Link>
              )}
              <AccionesCierre
                detalle={d}
                onCierreIncompleto={() => {}}
                onCorregir={(campo) =>
                  navegar(`/${campo.startsWith('tiempos') ? 'tiempos' : campo === 'novedades' ? 'novedades' : campo === 'paradas' ? 'paradas' : 'cierre'}/${fecha}`)
                }
              />
            </div>
            <ol className="pasos">
              {SECCIONES.map((s) => {
                const a = avance(d, catalogos.data?.franjas.length ?? 0)[s.id];
                return (
                  <li key={s.id}>
                    <Link to={`/${s.id}/${fecha}`} className={`paso ${a.listo ? 'paso--listo' : ''} ${a.alerta ? 'paso--alerta' : ''}`}>
                      <span className="paso__icono">
                        <Icono nombre={a.listo ? 'check' : a.alerta ? 'alerta' : ICONOS[s.id]!} tamano={16} />
                      </span>
                      <span className="paso__texto">
                        <strong>{s.titulo}</strong>
                        <small>{a.texto}</small>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="kpis" aria-label="Indicadores del día">
            <Kpi icono="bovino" tono="marca" etiqueta="Animales pesados" indicador={i.animalesPesados} a={`/cierre/${fecha}`}
              detalle={i.pesadosLlegados.estado === 'CALCULADO' ? `${entero(i.pesadosLlegados.valor)} llegados en el día` : undefined} />
            <Kpi icono="apartado" etiqueta="Animales apartados" indicador={i.animalesApartados} a={`/apartado/${fecha}`}
              detalle={i.animalesApartados.estado === 'CALCULADO' ? `${entero(i.animalesCaliente.valor)} caliente · ${entero(i.animalesCava.valor)} cava` : undefined} />
            <Kpi icono="velocidad" tono="info" etiqueta="Velocidad de pesaje" indicador={i.velocidadHora} formato="hora" a={`/tiempos/${fecha}`}
              detalle={d.configuracion.metaAnimalesHora !== null ? `Meta ${d.configuracion.metaAnimalesHora}/h` : undefined} />
            <Kpi icono="indicadores" tono="ok" etiqueta="Operatividad" indicador={i.operatividadPct} formato="pct" a="/indicadores?modo=dia" />
            <Kpi icono="tiempos" etiqueta="Tiempo operativo" indicador={i.minutosOperativos} formato="duracion" a={`/tiempos/${fecha}`}
              detalle={i.minutosPesaje.estado === 'CALCULADO' ? `${duracion(i.minutosPesaje.valor)} pesando` : undefined} />
            <Kpi icono="paradas" tono="alerta" etiqueta="Tiempo de inactividad" indicador={i.minutosNoPesaje} formato="duracion" a={`/paradas/${fecha}`}
              detalle={`${duracion(i.minutosParadas.valor)} en paradas registradas`} />
            <Kpi icono="dinero" tono="ok" etiqueta="Dinero en caja" indicador={i.dineroCaja} formato="moneda" a={`/cierre/${fecha}`} />
            <Kpi icono="novedades" tono={i.novedades.fueraDeLimite || i.novedades.pendientes ? 'error' : 'neutro'} etiqueta="Novedades de báscula" valor={entero(i.novedades.registros)} a={`/novedades/${fecha}`}
              detalle={i.novedades.pendientes || i.novedades.fueraDeLimite ? `${i.novedades.pendientes} pendiente(s) · ${i.novedades.fueraDeLimite} fuera de límite` : 'Sin alertas'} />
          </section>

          <div className="rejilla-graficos">
            <TarjetaGrafico
              titulo="Pesaje por hora"
              subtitulo="Animales pesados y velocidad por franja"
              vacio={!i.franjas.some((f) => f.estado !== 'PENDIENTE') && 'Aún no hay franjas registradas en el control de tiempos.'}
              acciones={<Link to={`/tiempos/${fecha}`} className="boton boton--texto">Registrar</Link>}
            >
              <GraficoPesajePorHora datos={i.franjas} meta={d.configuracion.metaAnimalesHora} />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Pesaje frente a inactividad" subtitulo="Distribución del tiempo operativo" vacio={i.minutosOperativos.estado !== 'CALCULADO' && 'Sin control de tiempos.'}>
              <GraficoTiempo pesaje={i.minutosPesaje.valor ?? 0} noPesaje={i.minutosNoPesaje.valor ?? 0} paradas={i.minutosParadas.valor ?? 0} />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Cumplimiento de metas" subtitulo="Frente a la meta configurada" alto={200}>
              <div className="medidores">
                <Medidor valor={i.cumplimientoPct.valor} etiqueta="Cumplimiento" />
                <Medidor valor={i.operatividadPct.valor} meta={d.configuracion.metaOperatividadPct ?? 100} etiqueta="Operatividad" />
              </div>
            </TarjetaGrafico>
            <TarjetaGrafico
              titulo="Últimos 14 días"
              subtitulo="Toque una barra para ver ese día"
              vacio={!tendencia.data?.dias.length && (tendencia.isPending ? 'Cargando…' : 'Sin jornadas registradas en los últimos 14 días.')}
            >
              <GraficoSerie
                meta={d.configuracion.metaAnimalesHora}
                alClic={(p) => p.detalle && cambiar(p.detalle)}
                datos={(tendencia.data?.dias ?? []).map((x) => ({
                  etiqueta: fechaCorta(x.fecha),
                  detalle: x.fecha,
                  pesados: x.indicadores.animalesPesados.valor,
                  velocidad: x.indicadores.velocidadHora.valor,
                  cumplimiento: x.indicadores.cumplimientoPct.valor,
                }))}
              />
            </TarjetaGrafico>
            <TarjetaGrafico titulo="Motivos de paradas" subtitulo={<LeyendaParadas />} vacio={!d.paradas.length && 'No hay paradas registradas en el día.'}>
              <GraficoParadas motivos={motivosDelDia(d)} />
            </TarjetaGrafico>
          </div>

          {i.inconsistencias.length > 0 && (
            <div className="incidencias incidencias--advertencia">
              <h3>Para revisar</h3>
              <ul>
                {i.inconsistencias.map((x) => (
                  <li key={`${x.campo}-${x.mensaje}`}>{x.mensaje}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
