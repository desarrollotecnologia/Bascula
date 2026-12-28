import { useMemo, useState } from 'react';
import { PERMISOS, type AnimalCorralSirt } from '@corrales/shared';
import { descargarArchivo } from '../api/cliente';
import { useCorralesSirt } from '../api/jornadas';
import { useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { Campo } from '../componentes/Campos';
import { Icono } from '../componentes/Icono';
import { Kpi } from '../componentes/Kpi';
import { entero, hoyISO } from '../utilidades/formato';

const SIN_NOMBRE = 'Sin nombre en SIRT';

const nombre = (valor: string | null) => valor?.trim() || SIN_NOMBRE;

const nombresDistintos = (a: AnimalCorralSirt) =>
  Boolean(a.propietarioIngreso && a.empresaRes && a.propietarioIngreso.trim().toUpperCase() !== a.empresaRes.trim().toUpperCase());

interface GrupoCorral {
  clave: string;
  corral: string;
  nombreCorral: string;
  tipoCorral: string | null;
  propietarioIngreso: string;
  empresaRes: string;
  animales: number;
  desde: string;
  hasta: string;
  distintos: boolean;
}

function agrupar(animales: AnimalCorralSirt[]): GrupoCorral[] {
  const mapa = new Map<string, GrupoCorral>();
  for (const a of animales) {
    const propietarioIngreso = nombre(a.propietarioIngreso);
    const empresaRes = nombre(a.empresaRes);
    const clave = `${a.nombreCorral}|${propietarioIngreso}|${empresaRes}`;
    const actual = mapa.get(clave);
    if (!actual) {
      mapa.set(clave, {
        clave,
        corral: a.corral,
        nombreCorral: a.nombreCorral,
        tipoCorral: a.tipoCorral,
        propietarioIngreso,
        empresaRes,
        animales: 1,
        desde: a.fechaIngreso,
        hasta: a.fechaIngreso,
        distintos: nombresDistintos(a),
      });
    } else {
      actual.animales += 1;
      if (a.fechaIngreso < actual.desde) actual.desde = a.fechaIngreso;
      if (a.fechaIngreso > actual.hasta) actual.hasta = a.fechaIngreso;
    }
  }
  const numero = (valor: string) => Number.parseInt(valor.replace(/\D/g, ''), 10) || 0;
  return [...mapa.values()].sort((x, y) => numero(x.corral) - numero(y.corral) || x.nombreCorral.localeCompare(y.nombreCorral, 'es') || x.propietarioIngreso.localeCompare(y.propietarioIngreso, 'es'));
}

export function CorralesPage() {
  const consulta = useCorralesSirt();
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [descargando, setDescargando] = useState<'xlsx' | 'pdf' | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [corral, setCorral] = useState('');
  const [soloDistintos, setSoloDistintos] = useState(false);
  const [grupo, setGrupo] = useState<string | null>(null);

  const animales = consulta.data?.animales ?? [];
  const corrales = useMemo(() => {
    const vistos = new Map<string, string>();
    for (const a of animales) vistos.set(a.nombreCorral, a.corral);
    return [...vistos.entries()]
      .map(([nombreCorral, numero]) => ({ nombreCorral, numero }))
      .sort((a, b) => (Number.parseInt(a.numero, 10) || 0) - (Number.parseInt(b.numero, 10) || 0) || a.nombreCorral.localeCompare(b.nombreCorral, 'es'));
  }, [animales]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toUpperCase();
    return animales.filter((a) => {
      if (corral && a.nombreCorral !== corral) return false;
      if (soloDistintos && !nombresDistintos(a)) return false;
      if (!q) return true;
      return [a.codigo, a.corral, a.nombreCorral, a.propietarioIngreso, a.empresaRes].some((v) => v?.toUpperCase().includes(q));
    });
  }, [animales, busqueda, corral, soloDistintos]);

  const grupos = useMemo(() => agrupar(filtrados), [filtrados]);
  const detalle = grupo ? filtrados.filter((a) => {
    const propietarioIngreso = nombre(a.propietarioIngreso);
    const empresaRes = nombre(a.empresaRes);
    return `${a.nombreCorral}|${propietarioIngreso}|${empresaRes}` === grupo;
  }) : [];

  const propietarios = new Set(animales.map((a) => nombre(a.propietarioIngreso))).size;
  const distintos = animales.filter(nombresDistintos).length;

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Consulta en SIRT</p>
          <h1 className="pagina__titulo">Corrales actuales</h1>
        </div>
        <div className="pagina__acciones">
          {puede(PERMISOS.REPORTES_DESCARGAR) && (['xlsx', 'pdf'] as const).map((formato) => (
            <button
              key={formato}
              type="button"
              className="boton boton--secundario"
              disabled={descargando !== null || !consulta.data}
              onClick={() => {
                const hoy = hoyISO();
                setDescargando(formato);
                void descargarArchivo(`/sirt/corrales/exportar?formato=${formato}`, `Inventario_de_corrales_${hoy}.${formato}`)
                  .catch((err: unknown) => avisos.error(err instanceof Error ? err.message : 'No se pudo descargar el inventario.'))
                  .finally(() => setDescargando(null));
              }}
            >
              <Icono nombre="descargar" tamano={16} /> {descargando === formato ? 'Generando…' : formato === 'xlsx' ? 'Excel' : 'PDF'}
            </button>
          ))}
          <button type="button" className="boton boton--secundario" onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>
            {consulta.isFetching ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      <p className="ayuda-corrales">
        Inventario en vivo de SIRT: reses que siguen marcadas en un corral. Se muestran los dos nombres que guarda SIRT,
        porque pueden ser distintos: el propietario del ingreso y la empresa asociada a la res.
      </p>

      {consulta.isPending && <p className="cargando">Consultando corrales en SIRT…</p>}
      {consulta.isError && <div className="banner banner--error" role="alert">{(consulta.error as Error).message}</div>}

      {consulta.data && (
        <>
          <div className="kpis">
            <Kpi icono="bovino" etiqueta="Reses en corrales" valor={entero(animales.length)} />
            <Kpi icono="corrales" etiqueta="Corrales ocupados" valor={entero(corrales.length)} />
            <Kpi icono="usuarios" etiqueta="Propietarios del ingreso" valor={entero(propietarios)} />
            <Kpi icono="alerta" etiqueta="Reses con nombres distintos" valor={entero(distintos)} tono="alerta" />
          </div>

          <section className="tarjeta">
            <div className="barra-filtros barra-filtros--corrales">
              <Campo etiqueta="Buscar" htmlFor="corrales-buscar">
                <input
                  id="corrales-buscar"
                  className="entrada"
                  value={busqueda}
                  onChange={(e) => { setBusqueda(e.target.value); setGrupo(null); }}
                  placeholder="Código, corral o nombre"
                />
              </Campo>
              <Campo etiqueta="Corral" htmlFor="corrales-corral">
                <select id="corrales-corral" className="entrada" value={corral} onChange={(e) => { setCorral(e.target.value); setGrupo(null); }}>
                  <option value="">Todos</option>
                  {corrales.map((c) => <option key={c.nombreCorral} value={c.nombreCorral}>{c.numero} · {c.nombreCorral}</option>)}
                </select>
              </Campo>
              <label className="filtro-check">
                <input type="checkbox" checked={soloDistintos} onChange={(e) => { setSoloDistintos(e.target.checked); setGrupo(null); }} />
                Solo nombres distintos
              </label>
            </div>

            {grupos.length === 0 ? (
              <p className="vacio">No hay reses en corrales con esos filtros.</p>
            ) : (
              <div className="tabla-contenedor">
                <table className="tabla tabla--tarjetas">
                  <thead>
                    <tr>
                      <th>Corral</th>
                      <th>Nombre</th>
                      <th>Tipo</th>
                      <th>Propietario del ingreso</th>
                      <th>Empresa de la res</th>
                      <th className="num">Reses</th>
                      <th>Ingreso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupos.map((g) => (
                      <tr
                        key={g.clave}
                        className={`${grupo === g.clave ? 'fila--seleccionada' : ''} ${g.distintos ? 'fila--alerta' : ''}`}
                      >
                        <td data-etiqueta="Corral" className="celda-principal">
                          <button type="button" className="boton boton--texto" onClick={() => setGrupo(grupo === g.clave ? null : g.clave)}>
                            {g.corral}
                          </button>
                        </td>
                        <td data-etiqueta="Nombre">{g.nombreCorral}</td>
                        <td data-etiqueta="Tipo">{g.tipoCorral ?? '—'}</td>
                        <td data-etiqueta="Propietario del ingreso">{g.propietarioIngreso}</td>
                        <td data-etiqueta="Empresa de la res">{g.empresaRes}</td>
                        <td data-etiqueta="Reses" className="num fuerte">{entero(g.animales)}</td>
                        <td data-etiqueta="Ingreso">{g.desde === g.hasta ? g.desde : `${g.desde} a ${g.hasta}`}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan={5}>Total filtrado</th>
                      <td className="num fuerte">{entero(filtrados.length)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {grupo && (
            <section className="tarjeta">
              <h2 className="tarjeta__titulo">Reses del grupo seleccionado <span className="contador">{detalle.length}</span></h2>
              <div className="tabla-contenedor">
                <table className="tabla tabla--tarjetas">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Corral</th>
                      <th>Nombre</th>
                      <th>Propietario del ingreso</th>
                      <th>Empresa de la res</th>
                      <th>Fecha</th>
                      <th>Hora</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalle.map((a) => (
                      <tr key={a.codigo} className={nombresDistintos(a) ? 'fila--alerta' : undefined}>
                        <td data-etiqueta="Código" className="celda-principal">{a.codigo}</td>
                        <td data-etiqueta="Corral">{a.corral}</td>
                        <td data-etiqueta="Nombre">{a.nombreCorral}</td>
                        <td data-etiqueta="Propietario del ingreso">{nombre(a.propietarioIngreso)}</td>
                        <td data-etiqueta="Empresa de la res">{nombre(a.empresaRes)}</td>
                        <td data-etiqueta="Fecha">{a.fechaIngreso}</td>
                        <td data-etiqueta="Hora">{a.horaIngreso ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
