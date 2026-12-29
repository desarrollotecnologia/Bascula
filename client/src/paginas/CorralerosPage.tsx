import { useMemo, useState } from 'react';
import type { LotePesajeSirt, PesajePuestoSirt } from '@corrales/shared';
import { useLotesPesajeSirt } from '../api/jornadas';
import { Campo } from '../componentes/Campos';
import { Kpi } from '../componentes/Kpi';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { entero } from '../utilidades/formato';

const SIN_NOMBRE = 'Sin nombre en SIRT';
const nombre = (valor: string | null) => valor?.trim() || SIN_NOMBRE;

function TarjetaLote({ lote }: { lote: LotePesajeSirt }) {
  const faltan = Math.max(0, lote.animales - lote.pesados);
  const pesadosCodigos = lote.codigos.filter((c) => !c.disponible).length;
  return (
    <article className={`lote-pesaje ${lote.pesados > 0 ? 'lote-pesaje--parcial' : ''} ${lote.codigos.length === 0 ? 'lote-pesaje--sin-codigo' : ''}`}>
      <header className="lote-pesaje__cabecera">
        <p className="lote-pesaje__lote">Lote {lote.lote}</p>
        <p className="lote-pesaje__hora">{lote.horaIngreso ?? 'Sin hora'}</p>
      </header>
      <p className="lote-pesaje__propietario">{nombre(lote.propietario)}</p>
      <div className="lote-pesaje__sexos">
        <div className="lote-pesaje__sexo lote-pesaje__sexo--macho">
          <span>Machos</span>
          <strong>{entero(lote.machosPorPesar)}</strong>
        </div>
        <div className="lote-pesaje__sexo lote-pesaje__sexo--hembra">
          <span>Hembras</span>
          <strong>{entero(lote.hembrasPorPesar)}</strong>
        </div>
      </div>
      <p className="lote-pesaje__avance">
        {lote.pesados > 0
          ? `Faltan ${entero(faltan)} de ${entero(lote.animales)} · ya pesados ${entero(lote.pesados)}`
          : `${entero(lote.animales)} reses · ninguna pesada todavía`}
      </p>
      {lote.codigos.length === 0 ? (
        <p className="lote-pesaje__sin-codigo">SIRT todavía no asignó códigos a este lote.</p>
      ) : (
        <div className="lote-pesaje__codigos lote-pesaje__codigos--puesto">
          <p className="lote-pesaje__codigos-titulo">
            Códigos
            <span>{pesadosCodigos} pesados · {lote.codigos.length - pesadosCodigos} faltan</span>
          </p>
          <ul>
            {lote.codigos.map((c) => (
              <li key={c.codigo} className={c.disponible ? undefined : 'lote-pesaje__codigo--pesado'}>
                <strong>{c.codigo}</strong>
                <small>{c.disponible ? 'Por pesar' : `Pesado${c.sexo ? ` · ${c.sexo}` : ''}${c.peso !== null ? ` · ${entero(c.peso)} kg` : ''}`}</small>
                {!c.disponible && c.puesto ? <small className="lote-pesaje__puesto">{c.puesto}</small> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export function CorralerosPage() {
  const { fecha, cambiar } = useFechaTrabajo();
  const consulta = useLotesPesajeSirt(fecha);
  const [busqueda, setBusqueda] = useState('');
  const [puestoAbierto, setPuestoAbierto] = useState<string | null>(null);

  const lotes = consulta.data?.lotes ?? [];
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toUpperCase();
    if (!q) return lotes;
    return lotes.filter((l) =>
      String(l.lote).includes(q)
      || nombre(l.propietario).toUpperCase().includes(q)
      || l.codigos.some((c) => c.codigo.toUpperCase().includes(q)),
    );
  }, [lotes, busqueda]);

  const sinCodigo = filtrados.filter((l) => l.codigos.length === 0);
  const conCodigo = filtrados.filter((l) => l.codigos.length > 0);
  const machos = filtrados.reduce((s, l) => s + l.machosPorPesar, 0);
  const hembras = filtrados.reduce((s, l) => s + l.hembrasPorPesar, 0);
  const porPesar = filtrados.reduce((s, l) => s + Math.max(0, l.animales - l.pesados), 0);
  const resesSinCodigo = sinCodigo.reduce((s, l) => s + l.animales, 0);
  const pesajes = useMemo(() => {
    const q = busqueda.trim().toUpperCase();
    const lista = consulta.data?.pesajes ?? [];
    if (!q) return lista;
    return lista.filter((p) =>
      p.codigo.toUpperCase().includes(q)
      || String(p.lote ?? '').includes(q)
      || (p.puesto ?? '').toUpperCase().includes(q),
    );
  }, [consulta.data?.pesajes, busqueda]);

  const puestos = useMemo(() => {
    const mapa = new Map<string, PesajePuestoSirt[]>();
    const q = busqueda.trim().toUpperCase();
    const catalogo = consulta.data?.puestosBascula ?? [];
    for (const nombrePuesto of catalogo) {
      if (!q || nombrePuesto.toUpperCase().includes(q)) mapa.set(nombrePuesto, []);
    }
    for (const p of pesajes) {
      const clave = p.puesto?.trim() || 'Sin puesto en SIRT';
      const lista = mapa.get(clave);
      if (lista) lista.push(p);
      else mapa.set(clave, [p]);
    }
    const orden = new Map(catalogo.map((nombrePuesto, i) => [nombrePuesto, i]));
    return [...mapa.entries()]
      .map(([nombrePuesto, lista]) => ({
        nombre: nombrePuesto,
        pesajes: lista,
        ultimo: lista.reduce((h, p) => (p.hora && (!h || p.hora > h) ? p.hora : h), null as string | null),
      }))
      .sort((a, b) => (orden.get(a.nombre) ?? 99) - (orden.get(b.nombre) ?? 99) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  }, [pesajes, busqueda, consulta.data?.puestosBascula]);

  const detallePuesto = puestos.find((p) => p.nombre === puestoAbierto) ?? null;

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Báscula · consulta en SIRT</p>
          <h1 className="pagina__titulo">Lotes por pesar</h1>
        </div>
        <div className="pagina__acciones">
          <Campo etiqueta="Fecha" htmlFor="corraleros-fecha">
            <input id="corraleros-fecha" type="date" className="entrada" value={fecha} onChange={(e) => { if (e.target.value) { cambiar(e.target.value); setPuestoAbierto(null); } }} />
          </Campo>
          <button type="button" className="boton boton--secundario" onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>
            {consulta.isFetching ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      <p className="ayuda-corrales">
        Lotes de ingreso de esta fecha que todavía tienen reses sin peso en pie. Los números grandes son los machos y las hembras que faltan por pesar.
        Abajo quedan los lotes a los que SIRT todavía no les asignó código. Cuando una res se pesa, su código queda marcado como pesado, con el sexo y el peso que registró SIRT.
        Abajo, cada puesto de báscula muestra las reses que pesó en esta fecha.
        La lista se actualiza sola cada 10 segundos.
      </p>

      {consulta.isPending && <p className="cargando">Consultando lotes en SIRT…</p>}
      {consulta.isError && (
        <div className="banner banner--error" role="alert">
          {(consulta.error as Error).message}
          {consulta.data ? ' Se sigue mostrando la última consulta que sí llegó.' : ''}
        </div>
      )}
      {consulta.data && !consulta.isError && (
        <p className="ayuda-corrales">
          Última consulta a SIRT: {new Date(consulta.data.consultadoEn).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          {consulta.isFetching ? ' · actualizando…' : ''}
        </p>
      )}

      {consulta.data && (
        <>
          <div className="kpis">
            <Kpi icono="corrales" etiqueta="Lotes por pesar" valor={entero(filtrados.length)} />
            <Kpi icono="alerta" etiqueta="Lotes sin código" valor={entero(sinCodigo.length)} detalle={`${entero(resesSinCodigo)} reses`} tono="alerta" />
            <Kpi icono="bovino" etiqueta="Reses por pesar" valor={entero(porPesar)} />
            <Kpi icono="bovino" etiqueta="Machos por pesar" valor={entero(machos)} tono="info" />
            <Kpi icono="bovino" etiqueta="Hembras por pesar" valor={entero(hembras)} tono="marca" />
          </div>

          <section className="tarjeta">
            <div className="barra-filtros barra-filtros--corraleros">
              <Campo etiqueta="Buscar" htmlFor="corraleros-buscar">
                <input
                  id="corraleros-buscar"
                  className="entrada"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Lote, propietario, código o puesto"
                />
              </Campo>
            </div>

            {filtrados.length === 0 ? (
              <p className="vacio">{busqueda.trim() ? 'Ningún lote coincide con la búsqueda.' : 'No hay lotes pendientes de pesaje para esa fecha.'}</p>
            ) : (
              <>
                <section className="apartado-codigos">
                  <h2 className="seccion-titulo">Con código asignado <span className="contador">{conCodigo.length}</span></h2>
                  {conCodigo.length === 0 ? (
                    <p className="vacio">{busqueda.trim() ? 'Ningún lote de esta búsqueda tiene código asignado.' : 'Ningún lote pendiente tiene código asignado todavía.'}</p>
                  ) : (
                    <div className="lotes-pesaje">
                      {conCodigo.map((l) => <TarjetaLote key={l.lote} lote={l} />)}
                    </div>
                  )}
                </section>

                <section className="apartado-codigos">
                  <h2 className="seccion-titulo">Sin código asignado <span className="contador">{sinCodigo.length}</span></h2>
                  {sinCodigo.length === 0 ? (
                    <p className="vacio">{busqueda.trim() ? 'Ningún lote de esta búsqueda está sin código.' : 'Todos los lotes pendientes ya tienen código asignado.'}</p>
                  ) : (
                    <div className="lotes-pesaje">
                      {sinCodigo.map((l) => <TarjetaLote key={l.lote} lote={l} />)}
                    </div>
                  )}
                </section>
              </>
            )}
          </section>

          <section className="tarjeta">
              <h2 className="seccion-titulo">Puesto de báscula <span className="contador">{pesajes.length}</span></h2>
              <p className="ayuda-corrales">Cada tarjeta es un puesto. Pulse una para ver las reses que pesó en esta fecha.</p>
              {puestos.length === 0 ? (
                <p className="vacio">{busqueda.trim() ? 'Ningún pesaje coincide con la búsqueda.' : 'SIRT no registra pesajes en pie para esa fecha.'}</p>
              ) : (
                <>
                  <div className="puestos-bascula">
                    {puestos.map((puesto) => (
                      <button
                        key={puesto.nombre}
                        type="button"
                        className={`puesto-bascula ${puestoAbierto === puesto.nombre ? 'puesto-bascula--abierto' : ''}`}
                        aria-expanded={puestoAbierto === puesto.nombre}
                        onClick={() => setPuestoAbierto((actual) => (actual === puesto.nombre ? null : puesto.nombre))}
                      >
                        <span className="puesto-bascula__nombre">{puesto.nombre}</span>
                        <strong>{entero(puesto.pesajes.length)}</strong>
                        <span className="puesto-bascula__detalle">
                          {puesto.pesajes.length === 0
                            ? 'ninguna res pesada'
                            : puesto.pesajes.length === 1
                              ? 'res pesada'
                              : 'reses pesadas'}
                          {puesto.ultimo ? ` · último ${puesto.ultimo}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                  {detallePuesto && (
                    <div className="puesto-bascula__detalle-tabla">
                      <h3 className="seccion-titulo">{detallePuesto.nombre} <span className="contador">{detallePuesto.pesajes.length}</span></h3>
                      {detallePuesto.pesajes.length === 0 ? (
                        <p className="vacio">{busqueda.trim() ? 'Ningún pesaje de este puesto coincide con la búsqueda.' : 'SIRT no registra pesajes en pie de este puesto en esta fecha.'}</p>
                      ) : (
                      <div className="tabla-contenedor">
                        <table className="tabla tabla--tarjetas">
                          <thead>
                            <tr>
                              <th>Código</th>
                              <th>Lote</th>
                              <th className="num">Peso</th>
                              <th>Hora</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detallePuesto.pesajes.map((p) => (
                              <tr key={p.codigo}>
                                <td data-etiqueta="Código" className="celda-principal">{p.codigo}</td>
                                <td data-etiqueta="Lote">{p.lote ?? '—'}</td>
                                <td data-etiqueta="Peso" className="num">{p.peso === null ? '—' : `${entero(p.peso)} kg`}</td>
                                <td data-etiqueta="Hora">{p.hora ?? '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      )}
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
