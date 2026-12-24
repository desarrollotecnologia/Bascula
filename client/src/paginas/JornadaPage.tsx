import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ETIQUETA_ESTADO_CIERRE, estadoCierre, etiquetaCampo, fechaSchema, MINIMO_JUSTIFICACION, PERMISOS, type DetalleJornada, type Incidencia } from '@corrales/shared';
import { ApiError } from '../api/cliente';
import { cerrarJornada, claves, invalidarAnalisis, reabrirJornada, useAuditoriaDia, useCatalogos, useJornada } from '../api/jornadas';
import { useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { Dialogo } from '../componentes/Dialogo';
import { ListaIndicadores } from '../componentes/Indicadores';
import { TablaAuditoria } from '../componentes/TablaAuditoria';
import { useAccesoJornada } from '../hooks/acceso';
import { ProveedorRegistroGuardado, useGuardarTodo } from '../hooks/registroGuardado';
import { fechaLarga, hoyISO, horaDeFechaHora, sumarDias } from '../utilidades/formato';
import { ApartadoPanel } from './jornada/ApartadoPanel';
import { Icono } from '../componentes/Icono';
import type { SeccionDia } from '../componentes/Layout';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { CierreForm } from './jornada/CierreForm';
import { NovedadesPanel } from './jornada/NovedadesPanel';
import { ParadasPanel } from './jornada/ParadasPanel';
import { filasIndicadoresDia } from './jornada/IndicadoresPanel';
import { TiemposPanel } from './jornada/TiemposPanel';

export const SECCIONES: { id: SeccionDia; titulo: string; descripcion: string }[] = [
  { id: 'cierre', titulo: 'Cierre diario', descripcion: 'Codificación, pesados, permanencia, caja y calibración' },
  { id: 'apartado', titulo: 'Apartado de corrales', descripcion: 'Animales apartados en caliente y en cava' },
  { id: 'tiempos', titulo: 'Control de tiempos', descripcion: 'Animales pesados y minutos por franja horaria' },
  { id: 'paradas', titulo: 'Paradas operativas', descripcion: 'Interrupciones de la operación y su duración' },
  { id: 'novedades', titulo: 'Novedades de báscula', descripcion: 'Comparación de pesos camionero, CBF y repesaje' },
];
type Seccion = SeccionDia;

/** Las secciones del día comparten esta página: `/cierre/2026-12-22`, `/tiempos/2026-12-22`, etc. */
export function JornadaPage({ seccion }: { seccion: SeccionDia }) {
  const { fecha } = useParams();
  const trabajo = useFechaTrabajo();
  const valida = !!fecha && fechaSchema.safeParse(fecha).success;
  useEffect(() => {
    if (valida && fecha !== trabajo.fecha) trabajo.cambiar(fecha);
  }, [valida, fecha, trabajo]);
  if (!valida) return <Navigate to={`/${seccion}/${trabajo.fecha}`} replace />;
  return (
    <ProveedorRegistroGuardado key={fecha}>
      <Jornada fecha={fecha} seccion={seccion} />
    </ProveedorRegistroGuardado>
  );
}

function HistorialCambiosDia({ fecha }: { fecha: string }) {
  const [abierto, setAbierto] = useState(false);
  const auditoria = useAuditoriaDia(fecha, abierto);
  return (
    <details className="tarjeta historial-cambios" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary className="tarjeta__titulo">Historial de cambios del día</summary>
      {auditoria.isPending && abierto && <p className="cargando">Cargando…</p>}
      {auditoria.isError && <div className="banner banner--error">{(auditoria.error as Error).message}</div>}
      {auditoria.data && <TablaAuditoria registros={auditoria.data} />}
    </details>
  );
}

function Jornada({ fecha, seccion }: { fecha: string; seccion: Seccion }) {
  const navegar = useNavigate();
  const { puede } = useSesion();
  const jornada = useJornada(fecha);
  const catalogos = useCatalogos();
  const contenido = useRef<HTMLDivElement>(null);
  const [mostrarObligatorios, setMostrarObligatorios] = useState(false);

  const ir = (f: string, s: Seccion = seccion) => navegar(`/${s}/${f}`);
  const indice = SECCIONES.findIndex((s) => s.id === seccion);
  const siguiente = SECCIONES[indice + 1];
  const info = SECCIONES[indice]!;

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (!e.altKey || e.defaultPrevented) return;
      if (e.key === 'ArrowLeft') ir(sumarDias(fecha, -1));
      else if (e.key === 'ArrowRight') ir(sumarDias(fecha, 1));
      else if (e.key.toLowerCase() === 'h') ir(hoyISO());
      else {
        const n = Number(e.key);
        if (!(n >= 1 && n <= SECCIONES.length)) return;
        ir(fecha, SECCIONES[n - 1]!.id);
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  useEffect(() => {
    const panel = contenido.current?.querySelector<HTMLElement>(`[data-seccion="${seccion}"]`);
    panel?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled])')?.focus();
  }, [seccion, jornada.isSuccess]);

  const detalle = jornada.data;
  const acceso = useAccesoJornada(detalle);
  const cerrada = detalle?.jornada?.estado === 'CERRADO';
  const esHoy = fecha === hoyISO();

  return (
    <div className="jornada">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">
            Paso {indice + 1} de {SECCIONES.length} · {info.descripcion}
          </p>
          <h1 className="pagina__titulo">{info.titulo}</h1>
        </div>
        <div className="jornada__herramientas">
          <div className="selector-fecha">
            <button type="button" className="boton boton--icono" onClick={() => ir(sumarDias(fecha, -1))} title="Día anterior (Alt+←)" aria-label="Día anterior">
              <Icono nombre="izquierda" />
            </button>
            <input type="date" className="entrada selector-fecha__entrada" value={fecha} max={hoyISO()} onChange={(e) => e.target.value && ir(e.target.value)} aria-label="Fecha de operación" />
            <button type="button" className="boton boton--icono" onClick={() => ir(sumarDias(fecha, 1))} disabled={esHoy} title="Día siguiente (Alt+→)" aria-label="Día siguiente">
              <Icono nombre="derecha" />
            </button>
            {!esHoy && (
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => ir(hoyISO())} title="Alt+H">
                Hoy
              </button>
            )}
          </div>
          {detalle && <EstadoJornada detalle={detalle} />}
          {detalle && (
            <AccionesCierre
              detalle={detalle}
              onCierreIncompleto={() => setMostrarObligatorios(true)}
              onCorregir={(campo) => {
                const destino: Seccion = campo.startsWith('tiempos') ? 'tiempos' : campo === 'novedades' ? 'novedades' : campo === 'paradas' ? 'paradas' : 'cierre';
                ir(fecha, destino);
                // Después del foco automático de la sección y de la devolución de foco del <dialog>.
                if (destino === 'cierre') setTimeout(() => document.getElementById(`cierre-${campo}`)?.focus(), 50);
              }}
            />
          )}
        </div>
      </header>
      <p className="jornada__fecha">{fechaLarga(fecha)}</p>

      <nav className="pestanas pestanas--movil" aria-label="Secciones de la jornada">
        {SECCIONES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`pestana ${s.id === seccion ? 'pestana--activa' : ''}`}
            aria-current={s.id === seccion ? 'page' : undefined}
            onClick={() => ir(fecha, s.id)}
            title={`Alt+${i + 1}`}
          >
            {s.titulo}
            {detalle && <ContadorSeccion detalle={detalle} seccion={s.id} />}
          </button>
        ))}
      </nav>

      {jornada.isError && <div className="banner banner--error">{(jornada.error as Error).message}</div>}
      {(jornada.isPending || catalogos.isPending) && <p className="cargando">Cargando jornada…</p>}

      {detalle && catalogos.data && (
        <div ref={contenido} key={`${fecha}-${cerrada ? 'cerrada' : 'abierta'}`}>
          {cerrada && (
            <div className="banner banner--bloqueado">
              <span>
                Cierre confirmado {detalle.jornada?.cerradoPor ? `por ${detalle.jornada.cerradoPor}` : 'automáticamente por el sistema'} el{' '}
                {detalle.jornada?.cerradoEn?.slice(0, 10)} a las {horaDeFechaHora(detalle.jornada?.cerradoEn ?? null)}.{' '}
                {puede(PERMISOS.CIERRE_EDITAR_CONFIRMADO)
                  ? 'Puede editar los datos sin reabrir el día; cada cambio queda registrado en la auditoría.'
                  : `La información es de solo lectura${puede(PERMISOS.CIERRE_REABRIR) ? '; puede reabrirla para corregir.' : '.'}`}
                {detalle.jornada?.justificacionCierre && (
                  <>
                    <br />
                    <strong>Justificación de inconsistencias:</strong> {detalle.jornada.justificacionCierre}
                  </>
                )}
              </span>
            </div>
          )}
          {detalle.jornada?.origen && (
            <div className="banner banner--info">
              <span>
                Día importado del Excel «{detalle.jornada.origen.archivo}» (hojas {detalle.jornada.origen.hojas.join(', ')}) el{' '}
                {detalle.jornada.origen.importadoEn.slice(0, 16)}.
                {detalle.jornada.camposNoDisponibles.length > 0 &&
                  ` Campos que no existían en ese formato: ${detalle.jornada.camposNoDisponibles.map((c) => etiquetaCampo(c).toLowerCase()).join(', ')}.`}
              </span>
            </div>
          )}
          <div data-seccion="cierre" hidden={seccion !== 'cierre'}>
            <CierreForm detalle={detalle} franjas={catalogos.data.franjas} acceso={acceso} mostrarObligatorios={mostrarObligatorios} />
          </div>
          <div data-seccion="apartado" hidden={seccion !== 'apartado'}>
            <ApartadoPanel detalle={detalle} acceso={acceso} />
          </div>
          <div data-seccion="tiempos" hidden={seccion !== 'tiempos'}>
            <TiemposPanel detalle={detalle} franjas={catalogos.data.franjas} acceso={acceso} />
          </div>
          <div data-seccion="paradas" hidden={seccion !== 'paradas'}>
            <ParadasPanel detalle={detalle} acceso={acceso} />
          </div>
          <div data-seccion="novedades" hidden={seccion !== 'novedades'}>
            <NovedadesPanel detalle={detalle} acceso={acceso} />
          </div>
          <HistorialCambiosDia fecha={fecha} />
          <footer className="jornada__pie">
            {siguiente ? (
              <button type="button" className="boton boton--secundario" onClick={() => ir(fecha, siguiente.id)}>
                Continuar con {siguiente.titulo.toLowerCase()} <Icono nombre="derecha" tamano={16} />
              </button>
            ) : (
              <Link to="/" className="boton boton--secundario">
                Ver resumen del día
              </Link>
            )}
          </footer>
        </div>
      )}
    </div>
  );
}

function ContadorSeccion({ detalle, seccion }: { detalle: DetalleJornada; seccion: Seccion }) {
  const n = {
    cierre: detalle.validacion.errores.length,
    apartado: detalle.apartados.length,
    tiempos: detalle.tiempos.length,
    paradas: detalle.paradas.length,
    novedades: detalle.novedades.length,
  }[seccion];
  if (seccion === 'cierre') {
    if (detalle.jornada?.estado === 'CERRADO') return null;
    return n > 0 ? <span className="pestana__contador pestana__contador--pendiente" title="Campos pendientes">{n}</span> : <span className="pestana__contador pestana__contador--ok">✓</span>;
  }
  return n > 0 ? <span className="pestana__contador">{n}</span> : null;
}

const CLASE_ESTADO = { PENDIENTE: 'nueva', EN_PROCESO: 'borrador', CONFIRMADO: 'cerrado' } as const;

export function EstadoJornada({ detalle }: { detalle: DetalleJornada }) {
  const e = estadoCierre(detalle.jornada?.estado);
  return <span className={`estado estado--${CLASE_ESTADO[e]}`}>{ETIQUETA_ESTADO_CIERRE[e]}</span>;
}

function ResumenCierre({ detalle }: { detalle: DetalleJornada }) {
  const grupos = filasIndicadoresDia(detalle.indicadores);
  const minutosParadas = detalle.paradas.reduce((a, p) => a + p.duracionMin, 0);
  const apartados = detalle.apartados.reduce((a, x) => a + x.total, 0);
  return (
    <div className="resumen-cierre">
      <ListaIndicadores filas={[...grupos.pesaje, ...grupos.resultado]} />
      <ul className="resumen-cierre__conteos">
        <li>
          <strong>{detalle.tiempos.length}</strong> franjas de tiempos registradas
        </li>
        <li>
          <strong>{detalle.apartados.length}</strong> apartados ({apartados} animales)
        </li>
        <li>
          <strong>{detalle.paradas.length}</strong> paradas ({minutosParadas} min)
        </li>
        <li>
          <strong>{detalle.novedades.length}</strong> novedades de báscula
          {detalle.indicadores.novedades.pendientes > 0 && ` (${detalle.indicadores.novedades.pendientes} sin peso de comparación)`}
        </li>
      </ul>
    </div>
  );
}

function ListaIncidencias({ titulo, items, tipo }: { titulo: string; items: Incidencia[]; tipo: 'error' | 'advertencia' }) {
  if (!items.length) return null;
  return (
    <div className={`incidencias incidencias--${tipo}`}>
      <h3>{titulo}</h3>
      <ul>
        {items.map((i) => (
          <li key={`${i.campo}-${i.mensaje}`}>{i.mensaje}</li>
        ))}
      </ul>
    </div>
  );
}

interface PropsAccionesCierre {
  detalle: DetalleJornada;
  onCierreIncompleto(): void;
  onCorregir(campo: string): void;
}

export function AccionesCierre({ detalle, onCierreIncompleto, onCorregir }: PropsAccionesCierre) {
  const { fecha } = detalle;
  const { puede } = useSesion();
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const guardarTodo = useGuardarTodo();
  const [dialogo, setDialogo] = useState<'cerrar' | 'reabrir' | null>(null);
  const [revision, setRevision] = useState<DetalleJornada | null>(null);
  const [motivo, setMotivo] = useState('');
  const [justificacion, setJustificacion] = useState('');
  const [procesando, setProcesando] = useState(false);
  const cerrada = detalle.jornada?.estado === 'CERRADO';

  const prepararCierre = async () => {
    setProcesando(true);
    try {
      if (!(await guardarTodo())) {
        avisos.error('Hay cambios que no se pudieron guardar. Revise la conexión antes de cerrar.');
        return;
      }
      await cliente.invalidateQueries({ queryKey: claves.jornada(fecha) });
      const actual = cliente.getQueryData<DetalleJornada>(claves.jornada(fecha)) ?? detalle;
      if (actual.validacion.errores.length) onCierreIncompleto();
      setRevision(actual);
      setDialogo('cerrar');
    } finally {
      setProcesando(false);
    }
  };

  const ejecutar = async (accion: () => Promise<DetalleJornada>, exito: string) => {
    setProcesando(true);
    try {
      const nuevo = await accion();
      cliente.setQueryData(claves.jornada(fecha), nuevo);
      await invalidarAnalisis(cliente, fecha);
      setDialogo(null);
      setMotivo('');
      setJustificacion('');
      avisos.exito(exito);
    } catch (err) {
      if (err instanceof ApiError && err.codigo === 'CIERRE_INCOMPLETO' && revision) {
        onCierreIncompleto();
        setRevision({ ...revision, validacion: { ...revision.validacion, errores: err.detalles } });
      }
      avisos.error(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    } finally {
      setProcesando(false);
    }
  };

  const errores = revision?.validacion.errores ?? [];
  const advertencias = revision?.validacion.advertencias ?? [];
  const faltaJustificacion = advertencias.length > 0 && justificacion.trim().length < MINIMO_JUSTIFICACION;

  return (
    <div className="jornada__acciones">
      {!cerrada && puede(PERMISOS.CIERRE_CONFIRMAR) && (
        <button type="button" className="boton boton--primario" onClick={prepararCierre} disabled={procesando}>
          Confirmar cierre
        </button>
      )}
      {cerrada && puede(PERMISOS.CIERRE_REABRIR) && (
        <button type="button" className="boton boton--secundario" onClick={() => setDialogo('reabrir')}>
          Reabrir jornada
        </button>
      )}

      <Dialogo
        abierto={dialogo === 'cerrar'}
        titulo={`Confirmar cierre del ${fechaLarga(fecha)}`}
        onCerrar={() => setDialogo(null)}
        acciones={
          <>
            <button
              type="button"
              className="boton boton--secundario"
              onClick={() => {
                setDialogo(null);
                const primero = errores[0];
                if (primero) onCorregir(primero.campo);
              }}
            >
              {errores.length ? 'Volver a corregir' : 'Cancelar'}
            </button>
            <button
              type="button"
              className="boton boton--primario"
              disabled={procesando || errores.length > 0 || faltaJustificacion}
              onClick={() => ejecutar(() => cerrarJornada(fecha, justificacion.trim()), 'Cierre diario confirmado.')}
            >
              Confirmar cierre
            </button>
          </>
        }
      >
        {revision && <ResumenCierre detalle={revision} />}
        {errores.length === 0 && advertencias.length === 0 && <p>Toda la información está completa y consistente.</p>}
        <ListaIncidencias titulo="Campos pendientes o errores: debe corregirlos antes de confirmar" items={errores} tipo="error" />
        <ListaIncidencias titulo="Inconsistencias detectadas" items={advertencias} tipo="advertencia" />
        {errores.length === 0 && advertencias.length > 0 && (
          <>
            <label className="campo__etiqueta" htmlFor="justificacion-cierre">
              Justificación de las inconsistencias<span className="campo__obligatorio">*</span>
            </label>
            <textarea
              id="justificacion-cierre"
              className="entrada"
              rows={3}
              maxLength={1000}
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
            />
            <p className="nota">
              Explique por qué se confirma con estas diferencias (mínimo {MINIMO_JUSTIFICACION} caracteres). Queda registrada en la auditoría.
            </p>
          </>
        )}
        {errores.length === 0 && <p className="nota">Al confirmar, el día queda bloqueado. Solo un usuario autorizado podrá reabrirlo.</p>}
      </Dialogo>

      <Dialogo
        abierto={dialogo === 'reabrir'}
        titulo="Reabrir jornada"
        onCerrar={() => setDialogo(null)}
        acciones={
          <>
            <button type="button" className="boton boton--secundario" onClick={() => setDialogo(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="boton boton--peligro"
              disabled={procesando || motivo.trim().length < 5}
              onClick={() => ejecutar(() => reabrirJornada(fecha, motivo), 'Jornada reabierta para corrección.')}
            >
              Reabrir
            </button>
          </>
        }
      >
        <label className="campo__etiqueta" htmlFor="motivo-reapertura">
          Motivo de la reapertura<span className="campo__obligatorio">*</span>
        </label>
        <textarea id="motivo-reapertura" className="entrada" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
        <p className="nota">El motivo queda registrado en la auditoría.</p>
      </Dialogo>
    </div>
  );
}
