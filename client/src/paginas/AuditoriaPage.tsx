import { useState } from 'react';
import { useAuditoria, useUsuarios } from '../api/administracion';
import { ENTIDADES_AUDITADAS, TablaAuditoria } from '../componentes/TablaAuditoria';
import { hoyISO, sumarDias } from '../utilidades/formato';

export function AuditoriaPage() {
  const hoy = hoyISO();
  const [filtro, setFiltro] = useState({ desde: sumarDias(hoy, -6), hasta: hoy, usuarioId: '', entidad: '', fechaJornada: '', pagina: '1' });
  const consulta = useAuditoria(filtro);
  const usuarios = useUsuarios();
  const cambiar = (c: Partial<typeof filtro>) => setFiltro((f) => ({ ...f, pagina: '1', ...c }));
  const d = consulta.data;
  const paginas = d ? Math.max(1, Math.ceil(d.total / d.porPagina)) : 1;

  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Administración</p>
          <h1 className="pagina__titulo">Auditoría</h1>
        </div>
      </header>

      <section className="tarjeta">
        <div className="rejilla rejilla--captura">
          <label className="campo">
            <span className="campo__etiqueta">Desde</span>
            <input type="date" className="entrada" value={filtro.desde} max={filtro.hasta} onChange={(e) => e.target.value && cambiar({ desde: e.target.value })} />
          </label>
          <label className="campo">
            <span className="campo__etiqueta">Hasta</span>
            <input type="date" className="entrada" value={filtro.hasta} min={filtro.desde} max={hoy} onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })} />
          </label>
          <label className="campo">
            <span className="campo__etiqueta">Usuario</span>
            <select className="entrada" value={filtro.usuarioId} onChange={(e) => cambiar({ usuarioId: e.target.value })}>
              <option value="">Todos</option>
              {usuarios.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre} ({u.usuario})
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span className="campo__etiqueta">Módulo</span>
            <select className="entrada" value={filtro.entidad} onChange={(e) => cambiar({ entidad: e.target.value })}>
              <option value="">Todos</option>
              {Object.entries(ENTIDADES_AUDITADAS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span className="campo__etiqueta">Día operativo</span>
            <input type="date" className="entrada" value={filtro.fechaJornada} onChange={(e) => cambiar({ fechaJornada: e.target.value })} />
          </label>
        </div>
        <p className="nota">Se registra el usuario, la fecha y hora, el equipo (IP) y el valor anterior y nuevo de cada modificación.</p>
      </section>

      {consulta.isError && <div className="banner banner--error">{(consulta.error as Error).message}</div>}
      {consulta.isPending && <p className="cargando">Cargando…</p>}
      {d && (
        <section className="tarjeta">
          <header className="tarjeta__barra">
            <h3 className="tarjeta__titulo">
              Eventos <span className="contador">{d.total}</span>
            </h3>
            <div className="paginacion">
              <button type="button" className="boton boton--secundario boton--pequeno" disabled={d.pagina <= 1} onClick={() => setFiltro({ ...filtro, pagina: String(d.pagina - 1) })}>
                Anterior
              </button>
              <span>
                Página {d.pagina} de {paginas}
              </span>
              <button type="button" className="boton boton--secundario boton--pequeno" disabled={d.pagina >= paginas} onClick={() => setFiltro({ ...filtro, pagina: String(d.pagina + 1) })}>
                Siguiente
              </button>
            </div>
          </header>
          <TablaAuditoria registros={d.registros} conFecha />
        </section>
      )}
    </div>
  );
}
