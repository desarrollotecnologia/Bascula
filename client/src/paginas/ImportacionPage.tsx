import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ETIQUETA_TIPO_HOJA,
  etiquetaCampo,
  type AnalisisImportacion,
  type DiaAnalizado,
  type NivelProblema,
  type OpcionesAnalisis,
  type ResultadoImportacion,
} from '@corrales/shared';
import { analizarExcel, confirmarImportacion, useImportaciones } from '../api/administracion';
import { useAvisos } from '../componentes/Avisos';
import { useConfirmar } from '../componentes/Dialogo';
import { Icono } from '../componentes/Icono';
import { Kpi } from '../componentes/Kpi';
import { entero } from '../utilidades/formato';

const TIPOS_CON_DATOS = new Set(['CIERRE', 'TIEMPOS', 'NOVEDADES', 'EXCLUIDA']);
const POR_PAGINA = 100;

type FiltroDias = 'todos' | 'confirmados' | 'en-proceso' | 'omitidos';
const FILTROS_DIAS: { id: FiltroDias; nombre: string; prueba: (d: DiaAnalizado) => boolean }[] = [
  { id: 'todos', nombre: 'Todos', prueba: () => true },
  { id: 'confirmados', nombre: 'Quedarán Confirmados', prueba: (d) => d.estadoResultante === 'CONFIRMADO' },
  { id: 'en-proceso', nombre: 'Quedarán En proceso', prueba: (d) => d.estadoResultante === 'EN_PROCESO' },
  { id: 'omitidos', nombre: 'No se importan', prueba: (d) => d.accion === 'OMITIR' },
];

const NIVELES: { id: NivelProblema; nombre: string }[] = [
  { id: 'ERROR', nombre: 'Errores' },
  { id: 'ADVERTENCIA', nombre: 'Advertencias' },
  { id: 'INFO', nombre: 'Información' },
];

function Hojas({ a, opciones, cambiar }: { a: AnalisisImportacion; opciones: OpcionesAnalisis; cambiar(o: OpcionesAnalisis): void }) {
  const alternar = (hoja: string, incluir: boolean) =>
    cambiar({ ...opciones, excluidas: incluir ? opciones.excluidas.filter((h) => h !== hoja) : [...opciones.excluidas, hoja] });
  return (
    <section className="tarjeta">
      <h3 className="tarjeta__titulo">
        Hojas del libro <span className="contador">{a.hojas.length}</span>
      </h3>
      <p className="nota">Las hojas se reconocen por su contenido, no por su nombre. Desmarque una hoja con datos para no importarla.</p>
      <div className="tabla-contenedor">
        <table className="tabla tabla--tarjetas">
          <thead>
            <tr>
              <th>Importar</th>
              <th>Hoja</th>
              <th>Tipo</th>
              <th className="num">Días</th>
              <th className="num">Registros</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {a.hojas.map((h) => (
              <tr key={h.nombre} className={h.tipo === 'EXCLUIDA' || !TIPOS_CON_DATOS.has(h.tipo) ? 'fila--inactiva' : undefined}>
                <td data-etiqueta="Importar">
                  {TIPOS_CON_DATOS.has(h.tipo) ? (
                    <input type="checkbox" aria-label={`Importar hoja ${h.nombre}`} checked={!opciones.excluidas.includes(h.nombre)} onChange={(e) => alternar(h.nombre, e.target.checked)} />
                  ) : (
                    '—'
                  )}
                </td>
                <td data-etiqueta="Hoja" className="celda-principal">«{h.nombre}»</td>
                <td data-etiqueta="Tipo">{ETIQUETA_TIPO_HOJA[h.tipo]}</td>
                <td data-etiqueta="Días" className="num">{h.dias || '—'}</td>
                <td data-etiqueta="Registros" className="num">{h.registros || '—'}</td>
                <td data-etiqueta="Detalle">{h.descripcion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Conflictos({ a, opciones, cambiar }: { a: AnalisisImportacion; opciones: OpcionesAnalisis; cambiar(o: OpcionesAnalisis): void }) {
  if (!a.conflictos.length) return null;
  const elegir = (clave: string, valor: string) => {
    const elecciones = { ...opciones.elecciones };
    if (valor) elecciones[clave] = valor;
    else delete elecciones[clave];
    cambiar({ ...opciones, elecciones });
  };
  return (
    <section className="tarjeta">
      <h3 className="tarjeta__titulo">
        Días repetidos con valores distintos <span className="contador">{a.conflictos.length}</span>
      </h3>
      <p className="nota">
        Cuando el mismo día aparece en dos hojas sin contradicciones, los datos se combinan solos. Si se contradicen, se propone la hoja del mes al
        que pertenece la fecha; si no se puede decidir, elija qué hoja usar.
      </p>
      <div className="tabla-contenedor">
        <table className="tabla tabla--tarjetas">
          <thead>
            <tr>
              <th>Dato</th>
              <th>Hojas</th>
              <th>Días afectados</th>
              <th>Hoja a usar</th>
            </tr>
          </thead>
          <tbody>
            {a.conflictos.map((c) => (
              <tr key={c.clave} className={c.resolucion ? undefined : 'fila--alerta'}>
                <td data-etiqueta="Dato">{c.modulo === 'cierre' ? 'Cierre diario' : 'Control de tiempos'}</td>
                <td data-etiqueta="Hojas">{c.hojas.map((h) => `«${h}»`).join(' y ')}</td>
                <td data-etiqueta="Días afectados">{c.fechas.join(', ')}</td>
                <td data-etiqueta="Hoja a usar">
                  <select className="entrada" value={opciones.elecciones[c.clave] ?? ''} onChange={(e) => elegir(c.clave, e.target.value)}>
                    <option value="">{c.criterio === 'MES' ? `Automático: «${c.resolucion}» (hoja del mes)` : 'Sin resolver: no se importa'}</option>
                    {c.hojas.map((h) => (
                      <option key={h} value={h}>
                        «{h}»
                      </option>
                    ))}
                    <option value="NINGUNA">Ninguna (no importar esos días)</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Dias({ a }: { a: AnalisisImportacion }) {
  const [filtro, setFiltro] = useState<FiltroDias>('todos');
  const [pagina, setPagina] = useState(0);
  const lista = useMemo(() => a.dias.filter(FILTROS_DIAS.find((f) => f.id === filtro)!.prueba), [a, filtro]);
  const visibles = lista.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">
          Vista previa por día <span className="contador">{lista.length}</span>
        </h3>
        <div className="segmentado">
          {FILTROS_DIAS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`segmentado__opcion ${filtro === f.id ? 'segmentado__opcion--activa' : ''}`}
              onClick={() => {
                setFiltro(f.id);
                setPagina(0);
              }}
            >
              {f.nombre}
            </button>
          ))}
        </div>
      </header>
      <div className="tabla-contenedor">
        <table className="tabla tabla--tarjetas">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Hojas</th>
              <th>Contenido</th>
              <th>Resultado</th>
              <th>Observaciones</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((d) => (
              <tr key={d.fecha} className={d.errores.length ? 'fila--alerta' : undefined}>
                <td data-etiqueta="Fecha" className="celda-principal nowrap">{d.fecha}</td>
                <td data-etiqueta="Hojas">{d.hojas.join(', ')}</td>
                <td data-etiqueta="Contenido">
                  {[d.cierre && 'cierre', d.franjas && `${d.franjas} franjas`, d.paradas && `${d.paradas} paradas`, d.novedades && `${d.novedades} novedades`].filter(Boolean).join(' · ')}
                  {d.camposNoDisponibles.length > 0 && (
                    <small className="nota"> · no existían en el Excel: {d.camposNoDisponibles.map((c) => etiquetaCampo(c).toLowerCase()).join(', ')}</small>
                  )}
                </td>
                <td data-etiqueta="Resultado">
                  {d.accion === 'OMITIR' ? (
                    <span className="estado estado--nueva">No se importa</span>
                  ) : d.estadoResultante === 'CONFIRMADO' ? (
                    <span className="estado estado--cerrado">Confirmado</span>
                  ) : (
                    <span className="estado estado--borrador">En proceso</span>
                  )}
                </td>
                <td data-etiqueta="Observaciones">
                  {d.motivo && <p className="importacion__motivo">{d.motivo}</p>}
                  {[...d.errores, ...d.inconsistencias].length > 0 && (
                    <ul className="importacion__mensajes">
                      {d.errores.map((m) => (
                        <li key={`e${m}`} className="texto-error">{m}</li>
                      ))}
                      {d.inconsistencias.map((m) => (
                        <li key={`i${m}`}>{m}</li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <div className="paginacion">
          <button type="button" className="boton boton--secundario boton--pequeno" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>
            Anterior
          </button>
          <span>
            Página {pagina + 1} de {paginas}
          </span>
          <button type="button" className="boton boton--secundario boton--pequeno" disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)}>
            Siguiente
          </button>
        </div>
      )}
    </section>
  );
}

function Problemas({ a }: { a: AnalisisImportacion }) {
  const [nivel, setNivel] = useState<NivelProblema>('ERROR');
  const lista = a.problemas.filter((p) => p.nivel === nivel);
  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">Reporte de validación</h3>
        <div className="segmentado">
          {NIVELES.map((n) => (
            <button key={n.id} type="button" className={`segmentado__opcion ${nivel === n.id ? 'segmentado__opcion--activa' : ''}`} onClick={() => setNivel(n.id)}>
              {n.nombre} ({a.problemas.filter((p) => p.nivel === n.id).length})
            </button>
          ))}
        </div>
      </header>
      {!lista.length ? (
        <p className="vacio">Sin registros de este tipo.</p>
      ) : (
        <div className="tabla-contenedor tabla-contenedor--alto">
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Hoja</th>
                <th>Celda</th>
                <th>Fecha</th>
                <th>Mensaje</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p, i) => (
                <tr key={i}>
                  <td data-etiqueta="Hoja">{p.hoja ?? '—'}</td>
                  <td data-etiqueta="Celda">{p.celda ?? '—'}</td>
                  <td data-etiqueta="Fecha" className="nowrap">{p.fecha ?? '—'}</td>
                  <td data-etiqueta="Mensaje">{p.mensaje}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Historial() {
  const h = useImportaciones();
  return (
    <section className="tarjeta">
      <h3 className="tarjeta__titulo">Importaciones realizadas</h3>
      {h.isError && <div className="banner banner--error">{(h.error as Error).message}</div>}
      {h.data && !h.data.length && <p className="vacio">Aún no se ha importado ningún archivo.</p>}
      {h.data && h.data.length > 0 && (
        <div className="tabla-contenedor">
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Archivo</th>
                <th>Usuario</th>
                <th className="num">Días</th>
                <th className="num">Confirmados</th>
                <th className="num">En proceso</th>
                <th className="num">Novedades</th>
              </tr>
            </thead>
            <tbody>
              {h.data.map((i) => (
                <tr key={i.id}>
                  <td data-etiqueta="Fecha" className="nowrap">{i.creadoEn.slice(0, 16)}</td>
                  <td data-etiqueta="Archivo" className="celda-principal">{i.archivo}</td>
                  <td data-etiqueta="Usuario">{i.usuario}</td>
                  <td data-etiqueta="Días" className="num">{entero(i.resumen.dias)}</td>
                  <td data-etiqueta="Confirmados" className="num">{entero(i.resumen.confirmados)}</td>
                  <td data-etiqueta="En proceso" className="num">{entero(i.resumen.enProceso)}</td>
                  <td data-etiqueta="Novedades" className="num">{entero(i.resumen.novedades)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ImportacionPage() {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisImportacion | null>(null);
  const [opciones, setOpciones] = useState<OpcionesAnalisis>({ excluidas: [], elecciones: {} });
  const [procesando, setProcesando] = useState<'analizando' | 'importando' | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [error, setError] = useState<string | null>(null);

  const analizar = async (f: File, o: OpcionesAnalisis) => {
    setProcesando('analizando');
    setError(null);
    setResultado(null);
    try {
      const a = await analizarExcel(f, o);
      setAnalisis(a);
      setOpciones(a.opciones);
    } catch (err) {
      setAnalisis(null);
      setError(err instanceof Error ? err.message : 'No se pudo analizar el archivo.');
    } finally {
      setProcesando(null);
    }
  };

  const cambiarOpciones = (o: OpcionesAnalisis) => {
    setOpciones(o);
    if (archivo) void analizar(archivo, o);
  };

  const importar = async () => {
    if (!analisis) return;
    const r = analisis.resumen;
    const ok = await confirmar({
      titulo: 'Confirmar importación',
      mensaje: `Se importarán ${r.diasImportar} día(s) (${r.confirmados} Confirmados y ${r.enProceso} En proceso) y ${r.novedades} novedad(es). Cada día queda vinculado al archivo y hoja de origen y registrado en la auditoría.`,
      textoConfirmar: 'Importar',
    });
    if (!ok) return;
    setProcesando('importando');
    try {
      const res = await confirmarImportacion(analisis.token);
      setResultado(res);
      setAnalisis(null);
      setArchivo(null);
      await cliente.invalidateQueries();
      avisos.exito(`Importación terminada: ${res.dias} día(s).`);
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo importar.');
    } finally {
      setProcesando(null);
    }
  };

  const r = analisis?.resumen;
  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Administración</p>
          <h1 className="pagina__titulo">Importar Excel histórico</h1>
        </div>
      </header>

      <section className="tarjeta">
        <h3 className="tarjeta__titulo">1. Seleccione el archivo</h3>
        <p className="nota">
          Libro de Excel (.xlsx) del cierre diario de báscula y corrales. Primero se muestra una vista previa; nada se guarda hasta que confirme. No se
          sobrescriben días que ya tengan información en la aplicación.
        </p>
        <label className="boton boton--primario carga-archivo">
          <Icono nombre="importar" tamano={16} /> {archivo ? 'Cambiar archivo' : 'Elegir archivo .xlsx'}
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            hidden
            disabled={procesando !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setArchivo(f);
              const inicial = { excluidas: [], elecciones: {} };
              setOpciones(inicial);
              void analizar(f, inicial);
            }}
          />
        </label>
        {archivo && (
          <p className="nota">
            {archivo.name} · {(archivo.size / 1024 / 1024).toFixed(1)} MB
          </p>
        )}
        {procesando === 'analizando' && <p className="cargando">Analizando el libro…</p>}
        {error && <div className="banner banner--error">{error}</div>}
      </section>

      {resultado && (
        <div className="banner banner--exito">
          Importación #{resultado.importacionId} terminada: {resultado.dias} día(s), {resultado.confirmados} Confirmados, {resultado.enProceso} En proceso y{' '}
          {resultado.novedades} novedad(es). Revise los días En proceso en el <Link to="/historial">historial</Link>.
        </div>
      )}

      {analisis && r && (
        <>
          {analisis.importadoAntes && (
            <div className="banner banner--info">
              Este mismo archivo ya se importó el {analisis.importadoAntes.fecha.slice(0, 16)} por {analisis.importadoAntes.usuario}. Solo se importarán los
              días que aún no existen.
            </div>
          )}
          <section className="kpis kpis--compactos">
            <Kpi icono="cierre" tono="marca" etiqueta="Días a importar" valor={entero(r.diasImportar)} detalle={`${r.omitidosExistentes} ya existen en la aplicación`} />
            <Kpi icono="check" tono="ok" etiqueta="Quedarán Confirmados" valor={entero(r.confirmados)} />
            <Kpi icono="alerta" tono="alerta" etiqueta="Quedarán En proceso" valor={entero(r.enProceso)} detalle="Con errores o campos pendientes" />
            <Kpi icono="novedades" etiqueta="Novedades de báscula" valor={entero(r.novedades)} detalle={`${r.errores} errores · ${r.advertencias} advertencias`} />
          </section>

          <h2 className="seccion__titulo">2. Revise la vista previa</h2>
          {procesando === 'analizando' && <p className="cargando">Recalculando con sus cambios…</p>}
          <Conflictos a={analisis} opciones={opciones} cambiar={cambiarOpciones} />
          <Hojas a={analisis} opciones={opciones} cambiar={cambiarOpciones} />
          <Dias a={analisis} />
          <Problemas a={analisis} />

          <section className="tarjeta">
            <h3 className="tarjeta__titulo">3. Confirme la importación</h3>
            <p className="nota">
              Los días sin errores quedan Confirmados; si tienen inconsistencias se confirman con la justificación «Inconsistencia histórica importada
              del Excel; no se modificó». Los días con errores quedan En proceso para completarlos. La vista previa vence a las{' '}
              {new Date(analisis.vence).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}.
            </p>
            <button type="button" className="boton boton--primario" disabled={procesando !== null || r.diasImportar === 0} onClick={importar}>
              {procesando === 'importando' ? 'Importando…' : `Importar ${entero(r.diasImportar)} día(s)`}
            </button>
          </section>
        </>
      )}

      <Historial />
    </div>
  );
}
