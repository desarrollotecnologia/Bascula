import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apartadoSchema, type DetalleJornada } from '@corrales/shared';
import { guardarDetalle, importarApartadosSirt, invalidarJornada } from '../../api/jornadas';
import { useAvisos } from '../../componentes/Avisos';
import { Campo, EntradaNumero, ValorCalculado } from '../../componentes/Campos';
import { navegarConEnter } from '../../hooks/teclado';
import type { AccesoJornada } from '../../hooks/acceso';
import { useRegistroDetalle } from '../../hooks/useRegistroDetalle';
import { entero, horaActual } from '../../utilidades/formato';

interface Formulario {
  hora: string;
  caliente: number | null;
  cava: number | null;
  observacion: string;
}

export function ApartadoPanel({ detalle, acceso }: { detalle: DetalleJornada; acceso: AccesoJornada }) {
  const agregar = acceso.registrar;
  const corregir = acceso.editar;
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [cargandoSirt, setCargandoSirt] = useState(false);
  const cargandoSirtRef = useRef(false);
  const [horasEditadas, setHorasEditadas] = useState<Record<number, string>>({});

  const guardarHoraFila = async (a: DetalleJornada['apartados'][number], nuevaHora: string) => {
    const valor = nuevaHora.trim() || null;
    if (valor === a.hora) {
      setHorasEditadas((h) => {
        const copia = { ...h };
        delete copia[a.id];
        return copia;
      });
      return;
    }
    try {
      await guardarDetalle(
        detalle.fecha,
        'apartados',
        a.id,
        { hora: valor, caliente: a.caliente, cava: a.cava, observacion: a.observacion },
        true,
      );
      setHorasEditadas((h) => {
        const copia = { ...h };
        delete copia[a.id];
        return copia;
      });
      await invalidarJornada(cliente, detalle.fecha);
      avisos.exito(valor ? `Hora actualizada a ${valor}.` : 'Hora borrada.');
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo guardar la hora.');
    }
  };
  const nuevo = useCallback((): Formulario => ({ hora: horaActual(), caliente: 0, cava: null, observacion: '' }), []);
  const r = useRegistroDetalle({
    fecha: detalle.fecha,
    ruta: 'apartados',
    esquema: apartadoSchema,
    nuevo,
    aEntrada: (f: Formulario) => ({ hora: f.hora || null, caliente: f.caliente ?? undefined, cava: f.cava ?? undefined, observacion: f.observacion || null }),
    etiqueta: 'Apartado',
  });
  const f = r.formulario;
  const totales = detalle.apartados.reduce(
    (a, x) => ({ caliente: a.caliente + x.caliente, cava: a.cava + x.cava, total: a.total + x.total }),
    { caliente: 0, cava: 0, total: 0 },
  );

  const cargarDesdeSirt = async () => {
    if (cargandoSirtRef.current) return;
    cargandoSirtRef.current = true;
    setCargandoSirt(true);
    try {
      // La deduplicación la hace el servidor contra la base: reintentar nunca duplica un lote.
      const resultado = await importarApartadosSirt(detalle.fecha);
      await invalidarJornada(cliente, detalle.fecha);
      const partes: string[] = [];
      if (resultado.agregados) partes.push(`Se agregaron ${resultado.agregados} lote(s) de apartado desde SIRT (en cava).`);
      if (resultado.actualizados) partes.push(`Se actualizaron ${resultado.actualizados} lote(s) con la cantidad actual de SIRT.`);
      if (partes.length) {
        avisos.exito(partes.join(' '));
      } else {
        avisos.error(resultado.total ? 'Todos los lotes de SIRT para esta fecha ya están registrados y al día.' : 'No hay lotes de plan de faena en SIRT para esta fecha.');
      }
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo consultar SIRT.');
    } finally {
      cargandoSirtRef.current = false;
      setCargandoSirt(false);
    }
  };

  return (
    <div className="panel-detalle">
      {(agregar || (corregir && r.editandoId !== null)) && (
        <form
          className={`tarjeta captura ${r.editandoId ? 'captura--editando' : ''}`}
          onKeyDown={navegarConEnter}
          onSubmit={(e) => {
            e.preventDefault();
            void r.enviar().then((ok) => ok && document.getElementById('apartado-hora')?.focus());
          }}
          noValidate
        >
          <h3 className="tarjeta__titulo">{r.editandoId ? 'Corregir apartado' : 'Nuevo apartado'}</h3>
          <div className="rejilla rejilla--captura">
            <Campo etiqueta="Hora" htmlFor="apartado-hora" error={r.errores.hora}>
              <input id="apartado-hora" type="time" className="entrada" value={f.hora} onChange={(e) => r.cambiar('hora', e.target.value)} />
            </Campo>
            <Campo etiqueta="Caliente" htmlFor="apartado-caliente" obligatorio error={r.errores.caliente}>
              <EntradaNumero id="apartado-caliente" valor={f.caliente} onCambio={(v) => r.cambiar('caliente', v)} />
            </Campo>
            <Campo etiqueta="Cava" htmlFor="apartado-cava" obligatorio error={r.errores.cava} ayuda="Enter guarda">
              <EntradaNumero id="apartado-cava" valor={f.cava} onCambio={(v) => r.cambiar('cava', v)} data-enviar />
            </Campo>
            <ValorCalculado etiqueta="Total" valor={entero((f.caliente ?? 0) + (f.cava ?? 0))} />
            <Campo etiqueta="Observación" htmlFor="apartado-observacion" className="campo--ancho">
              <input id="apartado-observacion" className="entrada" maxLength={300} value={f.observacion} onChange={(e) => r.cambiar('observacion', e.target.value)} data-enviar />
            </Campo>
          </div>
          <div className="captura__acciones">
            {agregar && !r.editandoId && (
              <button type="button" className="boton boton--secundario" onClick={cargarDesdeSirt} disabled={cargandoSirt}>
                {cargandoSirt ? 'Consultando SIRT…' : 'Traer de SIRT'}
              </button>
            )}
            {r.editandoId && (
              <button type="button" className="boton boton--secundario" onClick={r.limpiar}>
                Cancelar corrección
              </button>
            )}
            <button type="submit" className="boton boton--primario" disabled={r.enviando}>
              {r.editandoId ? 'Guardar corrección' : 'Agregar apartado'}
            </button>
          </div>
        </form>
      )}

      <section className="tarjeta">
        <h3 className="tarjeta__titulo">
          Apartados registrados <span className="contador">{detalle.apartados.length}</span>
        </h3>
        {detalle.apartados.length === 0 ? (
          <p className="vacio">Aún no hay apartados en esta jornada.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla tabla--tarjetas">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Hora</th>
                  <th className="num">Caliente</th>
                  <th className="num">Cava</th>
                  <th className="num">Total</th>
                  <th>Observación</th>
                  {corregir && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {detalle.apartados.map((a, i) => (
                  <tr key={a.id} className={r.editandoId === a.id ? 'fila--seleccionada' : undefined}>
                    <td className="ocultar-movil">{i + 1}</td>
                    <td data-etiqueta="Hora" className="celda-principal">
                      {corregir ? (
                        <input
                          type="time"
                          className="entrada"
                          style={{ width: '7.5rem', padding: '0.25rem 0.4rem' }}
                          aria-label={`Hora del apartado ${i + 1}`}
                          value={horasEditadas[a.id] ?? a.hora ?? ''}
                          onChange={(e) => setHorasEditadas((h) => ({ ...h, [a.id]: e.target.value }))}
                          onBlur={(e) => void guardarHoraFila(a, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                        />
                      ) : (
                        a.hora ?? '—'
                      )}
                    </td>
                    <td data-etiqueta="Caliente" className="num">{entero(a.caliente)}</td>
                    <td data-etiqueta="Cava" className="num">{entero(a.cava)}</td>
                    <td data-etiqueta="Total" className="num fuerte">{entero(a.total)}</td>
                    <td data-etiqueta="Observación" className={a.observacion ? undefined : 'ocultar-movil'}>{a.observacion}</td>
                    {corregir && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton boton--texto"
                          onClick={() => {
                            r.editar(a.id, { hora: a.hora ?? '', caliente: a.caliente, cava: a.cava, observacion: a.observacion ?? '' });
                            const el = document.getElementById('apartado-hora');
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            el?.focus();
                          }}
                        >
                          Corregir
                        </button>
                        <button type="button" className="boton boton--texto boton--texto-peligro" onClick={() => r.eliminar(a.id, a.hora ? `el apartado de las ${a.hora}` : `el apartado ${a.observacion ?? ''}`.trim())}>
                          Eliminar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={2} className="celda-principal">Total del día</th>
                  <td data-etiqueta="Caliente" className="num">{entero(totales.caliente)}</td>
                  <td data-etiqueta="Cava" className="num">{entero(totales.cava)}</td>
                  <td data-etiqueta="Total" className="num fuerte">{entero(totales.total)}</td>
                  <td colSpan={corregir ? 2 : 1} className="ocultar-movil" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
