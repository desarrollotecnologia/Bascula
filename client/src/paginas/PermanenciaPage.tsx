import { useMemo, useState } from 'react';
import { usePermanenciaSirt } from '../api/jornadas';
import { Campo } from '../componentes/Campos';
import { Kpi } from '../componentes/Kpi';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { decimal, entero } from '../utilidades/formato';

const SIN_NOMBRE = 'Sin nombre en SIRT';
const nombre = (valor: string | null) => valor?.trim() || SIN_NOMBRE;

export function PermanenciaPage() {
  const { fecha, cambiar } = useFechaTrabajo();
  const consulta = usePermanenciaSirt(fecha);
  const [tramo, setTramo] = useState<'todos' | '24' | '48'>('todos');
  const [busqueda, setBusqueda] = useState('');

  const animales = consulta.data?.animales ?? [];
  const mas24 = animales.filter((a) => a.tramo === '24').length;
  const mas48 = animales.filter((a) => a.tramo === '48').length;

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toUpperCase();
    return animales.filter((a) => {
      if (tramo !== 'todos' && a.tramo !== tramo) return false;
      if (!q) return true;
      return [a.codigo, a.corral, a.nombreCorral, a.propietarioIngreso, a.empresaRes].some((v) => v?.toUpperCase().includes(q));
    });
  }, [animales, tramo, busqueda]);

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Consulta en SIRT</p>
          <h1 className="pagina__titulo">Permanencia en corrales</h1>
        </div>
        <Campo etiqueta="Fecha" htmlFor="permanencia-fecha">
          <input id="permanencia-fecha" type="date" className="entrada" value={fecha} onChange={(e) => e.target.value && cambiar(e.target.value)} />
        </Campo>
      </header>

      <p className="ayuda-corrales">
        Reses pesadas en pie que todavía no están en un plan de faena y llevan 24 horas o más. Es la misma regla que usa el cierre diario.
        Se muestran el corral actual y los dos nombres de SIRT.
      </p>

      {consulta.isPending && <p className="cargando">Consultando permanencia en SIRT…</p>}
      {consulta.isError && <div className="banner banner--error" role="alert">{(consulta.error as Error).message}</div>}

      {consulta.data && (
        <>
          <div className="kpis">
            <Kpi icono="tiempos" etiqueta="Entre 24 h y 48 h" valor={entero(mas24)} />
            <Kpi icono="alerta" etiqueta="Más de 48 h" valor={entero(mas48)} tono="alerta" />
            <Kpi icono="bovino" etiqueta="Total en la lista" valor={entero(animales.length)} />
          </div>

          <section className="tarjeta">
            <div className="barra-filtros barra-filtros--corrales">
              <Campo etiqueta="Buscar" htmlFor="permanencia-buscar">
                <input
                  id="permanencia-buscar"
                  className="entrada"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Código, corral o nombre"
                />
              </Campo>
              <Campo etiqueta="Tiempo" htmlFor="permanencia-tramo">
                <select id="permanencia-tramo" className="entrada" value={tramo} onChange={(e) => setTramo(e.target.value as 'todos' | '24' | '48')}>
                  <option value="todos">Todas</option>
                  <option value="24">Entre 24 h y 48 h</option>
                  <option value="48">Más de 48 h</option>
                </select>
              </Campo>
            </div>

            {filtrados.length === 0 ? (
              <p className="vacio">No hay reses con más de 24 h para esa fecha y esos filtros.</p>
            ) : (
              <div className="tabla-contenedor">
                <table className="tabla tabla--tarjetas">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th className="num">Horas</th>
                      <th>Corral actual</th>
                      <th>Nombre</th>
                      <th>Propietario del ingreso</th>
                      <th>Empresa de la res</th>
                      <th>Ingreso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((a) => (
                      <tr key={a.codigo} className={a.tramo === '48' ? 'fila--alerta' : undefined}>
                        <td data-etiqueta="Código" className="celda-principal">{a.codigo}</td>
                        <td data-etiqueta="Horas" className="num fuerte">{decimal(a.horas)}</td>
                        <td data-etiqueta="Corral actual">{a.corral ?? '—'}</td>
                        <td data-etiqueta="Nombre">{a.nombreCorral ?? '—'}</td>
                        <td data-etiqueta="Propietario del ingreso">{nombre(a.propietarioIngreso)}</td>
                        <td data-etiqueta="Empresa de la res">{nombre(a.empresaRes)}</td>
                        <td data-etiqueta="Ingreso">{a.ingreso ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
