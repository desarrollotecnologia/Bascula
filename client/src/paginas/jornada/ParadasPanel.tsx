import { useCallback } from 'react';
import { paradaSchema, totalesParadas, TIPOS_PARADA, type DetalleJornada, type TipoParada } from '@corrales/shared';
import { Campo, EntradaNumero } from '../../componentes/Campos';
import { navegarConEnter } from '../../hooks/teclado';
import type { AccesoJornada } from '../../hooks/acceso';
import { useRegistroDetalle } from '../../hooks/useRegistroDetalle';
import { entero } from '../../utilidades/formato';

interface Formulario {
  tipo: TipoParada | '';
  motivo: string;
  horaInicio: string;
  duracionMin: number | null;
  observaciones: string;
}

const nombreTipo = (codigo: TipoParada) => TIPOS_PARADA.find((t) => t.codigo === codigo)?.nombre ?? codigo;

export function ParadasPanel({ detalle, acceso }: { detalle: DetalleJornada; acceso: AccesoJornada }) {
  const agregar = acceso.registrar;
  const corregir = acceso.editar;
  const nuevo = useCallback((): Formulario => ({ tipo: '', motivo: '', horaInicio: '', duracionMin: null, observaciones: '' }), []);
  const r = useRegistroDetalle({
    fecha: detalle.fecha,
    ruta: 'paradas',
    esquema: paradaSchema,
    nuevo,
    aEntrada: (f: Formulario) => ({
      tipo: f.tipo || undefined,
      motivo: f.motivo,
      horaInicio: f.horaInicio || null,
      duracionMin: f.duracionMin ?? undefined,
      observaciones: f.observaciones || null,
    }),
    etiqueta: 'Parada',
  });
  const f = r.formulario;
  const totales = totalesParadas(detalle.paradas);

  return (
    <div className="panel-detalle">
      <div className="indicadores indicadores--paradas">
        {TIPOS_PARADA.map((t, i) => (
          <button
            key={t.codigo}
            type="button"
            className={`indicador indicador--boton ${f.tipo === t.codigo ? 'indicador--activo' : ''}`}
            disabled={!agregar && !corregir}
            onClick={() => {
              r.cambiar('tipo', t.codigo);
              document.getElementById('parada-motivo')?.focus();
            }}
            title={`Registrar parada por ${t.nombre.toLowerCase()} (Alt+${i + 1})`}
          >
            <span className="indicador__valor">{entero(totales[t.codigo])}<small> min</small></span>
            <span className="indicador__etiqueta">{t.nombre}</span>
          </button>
        ))}
      </div>

      {(agregar || (corregir && r.editandoId !== null)) && (
        <form
          className={`tarjeta captura ${r.editandoId ? 'captura--editando' : ''}`}
          onKeyDown={(e) => {
            const n = Number(e.key);
            if (e.altKey && n >= 1 && n <= TIPOS_PARADA.length) {
              e.preventDefault();
              r.cambiar('tipo', TIPOS_PARADA[n - 1]!.codigo);
              return;
            }
            navegarConEnter(e);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void r.enviar().then((ok) => ok && document.getElementById('parada-tipo')?.focus());
          }}
          noValidate
        >
          <h3 className="tarjeta__titulo">{r.editandoId ? 'Corregir parada' : 'Nueva parada'}</h3>
          <div className="rejilla rejilla--captura">
            <Campo etiqueta="Tipo de parada" htmlFor="parada-tipo" obligatorio error={r.errores.tipo}>
              <select id="parada-tipo" className="entrada" value={f.tipo} onChange={(e) => r.cambiar('tipo', e.target.value as TipoParada | '')}>
                <option value="">Seleccione…</option>
                {TIPOS_PARADA.map((t, i) => (
                  <option key={t.codigo} value={t.codigo}>
                    {i + 1}. {t.nombre}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Motivo" htmlFor="parada-motivo" obligatorio error={r.errores.motivo} className="campo--ancho">
              <input id="parada-motivo" className="entrada" maxLength={200} value={f.motivo} onChange={(e) => r.cambiar('motivo', e.target.value)} />
            </Campo>
            <Campo etiqueta="Hora de inicio" htmlFor="parada-hora" error={r.errores.horaInicio}>
              <input id="parada-hora" type="time" className="entrada" value={f.horaInicio} onChange={(e) => r.cambiar('horaInicio', e.target.value)} />
            </Campo>
            <Campo etiqueta="Duración" htmlFor="parada-duracion" obligatorio error={r.errores.duracionMin}>
              <EntradaNumero id="parada-duracion" valor={f.duracionMin} onCambio={(v) => r.cambiar('duracionMin', v)} maximo={1440} sufijo="min" />
            </Campo>
            <Campo etiqueta="Observaciones" htmlFor="parada-observaciones" className="campo--ancho" ayuda="Enter guarda">
              <input id="parada-observaciones" className="entrada" maxLength={500} value={f.observaciones} onChange={(e) => r.cambiar('observaciones', e.target.value)} data-enviar />
            </Campo>
          </div>
          <div className="captura__acciones">
            {r.editandoId && (
              <button type="button" className="boton boton--secundario" onClick={r.limpiar}>
                Cancelar corrección
              </button>
            )}
            <button type="submit" className="boton boton--primario" disabled={r.enviando}>
              {r.editandoId ? 'Guardar corrección' : 'Agregar parada'}
            </button>
          </div>
        </form>
      )}

      <section className="tarjeta">
        <h3 className="tarjeta__titulo">
          Paradas registradas <span className="contador">{detalle.paradas.length}</span>
        </h3>
        {detalle.paradas.length === 0 ? (
          <p className="vacio">No hay paradas registradas en esta jornada.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla tabla--tarjetas">
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Motivo</th>
                  <th>Inicio</th>
                  <th className="num">Duración</th>
                  <th>Observaciones</th>
                  {corregir && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {detalle.paradas.map((p) => (
                  <tr key={p.id} className={r.editandoId === p.id ? 'fila--seleccionada' : undefined}>
                    <td data-etiqueta="Tipo"><span className={`etiqueta etiqueta--${p.tipo.toLowerCase()}`}>{nombreTipo(p.tipo)}</span></td>
                    <td data-etiqueta="Motivo" className="celda-principal">{p.motivo}</td>
                    <td data-etiqueta="Inicio">{p.horaInicio ?? '—'}</td>
                    <td data-etiqueta="Duración" className="num fuerte">{p.duracionMin} min</td>
                    <td data-etiqueta="Observaciones" className={p.observaciones ? undefined : 'ocultar-movil'}>{p.observaciones}</td>
                    {corregir && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton boton--texto"
                          onClick={() =>
                            r.editar(p.id, { tipo: p.tipo, motivo: p.motivo, horaInicio: p.horaInicio ?? '', duracionMin: p.duracionMin, observaciones: p.observaciones ?? '' })
                          }
                        >
                          Corregir
                        </button>
                        <button type="button" className="boton boton--texto boton--texto-peligro" onClick={() => r.eliminar(p.id, `la parada "${p.motivo}"`)}>
                          Eliminar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
