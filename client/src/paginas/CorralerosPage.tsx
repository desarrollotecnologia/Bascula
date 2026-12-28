import { useMemo, useState } from 'react';
import type { LotePesajeSirt } from '@corrales/shared';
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
        <div className="lote-pesaje__codigos">
          <p className="lote-pesaje__codigos-titulo">
            Códigos
            <span>{pesadosCodigos} pesados · {lote.codigos.length - pesadosCodigos} faltan</span>
          </p>
          <ul>
            {lote.codigos.map((c) => (
              <li key={c.codigo} className={c.disponible ? undefined : 'lote-pesaje__codigo--pesado'}>
                <strong>{c.codigo}</strong>
                <small>{c.disponible ? 'Por pesar' : `Pesado${c.sexo ? ` · ${c.sexo}` : ''}${c.peso !== null ? ` · ${entero(c.peso)} kg` : ''}`}</small>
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

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Báscula · consulta en SIRT</p>
          <h1 className="pagina__titulo">Lotes por pesar</h1>
        </div>
        <div className="pagina__acciones">
          <Campo etiqueta="Fecha" htmlFor="corraleros-fecha">
            <input id="corraleros-fecha" type="date" className="entrada" value={fecha} onChange={(e) => e.target.value && cambiar(e.target.value)} />
          </Campo>
          <button type="button" className="boton boton--secundario" onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>
            {consulta.isFetching ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      <p className="ayuda-corrales">
        Lotes de ingreso de esta fecha que todavía tienen reses sin peso en pie. Los números grandes son los machos y las hembras que faltan por pesar.
        Abajo quedan los lotes a los que SIRT todavía no les asignó código. Cuando una res se pesa, su código queda marcado como pesado, con el sexo y el peso que registró SIRT.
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
                  placeholder="Lote, propietario o código"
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
        </>
      )}
    </div>
  );
}
