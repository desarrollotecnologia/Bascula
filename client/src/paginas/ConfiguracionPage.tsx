import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ESQUEMAS_PARAMETRO, etiquetaOpcion, PARAMETROS, PERMISOS, type DefinicionParametro, type EstadoConfiguracion } from '@corrales/shared';
import { eliminarParametro, guardarParametro, useConfiguracion } from '../api/jornadas';
import { useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { Campo } from '../componentes/Campos';
import { useConfirmar } from '../componentes/Dialogo';
import { decimal, hoyISO } from '../utilidades/formato';

const mostrarValor = (p: DefinicionParametro, v: unknown) => {
  if (v === null || v === undefined) return 'Sin definir';
  if (p.tipo === 'opcion') return etiquetaOpcion(p.clave, v);
  return `${decimal(Number(v))}${p.unidad ? ` ${p.unidad}` : ''}`;
};

function EditorParametro({ p, estado, editable }: { p: DefinicionParametro; estado: EstadoConfiguracion; editable: boolean }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const actual = estado.vigente[p.clave];
  const [valor, setValor] = useState<string>(actual === null ? '' : String(actual));
  const [vigenteDesde, setVigenteDesde] = useState(hoyISO());
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const historial = estado.historial.filter((h) => h.clave === p.clave);

  const refrescar = () =>
    Promise.all([
      cliente.invalidateQueries({ queryKey: ['configuracion'] }),
      cliente.invalidateQueries({ queryKey: ['jornada'] }),
      cliente.invalidateQueries({ queryKey: ['consolidado'] }),
      cliente.invalidateQueries({ queryKey: ['novedades'] }),
    ]);

  const guardar = async () => {
    const crudo = p.tipo === 'numero' ? (valor.trim() === '' ? null : Number(valor.replace(',', '.'))) : valor;
    const r = ESQUEMAS_PARAMETRO[p.clave].safeParse(crudo);
    if (!r.success) return setError(r.error.issues[0]?.message ?? 'Valor inválido.');
    if (crudo === null && !p.admiteVacio) return setError('Este parámetro es obligatorio.');
    setError(null);
    setGuardando(true);
    try {
      await guardarParametro(p.clave, r.data, vigenteDesde);
      avisos.exito(`${p.etiqueta}: nuevo valor vigente desde ${vigenteDesde}.`);
      await refrescar();
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async (desde: string) => {
    const ok = await confirmar({
      titulo: 'Eliminar vigencia',
      mensaje: `¿Eliminar el valor vigente desde ${desde}? Los días afectados se recalculan con el valor anterior.`,
      textoConfirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    try {
      await eliminarParametro(p.clave, desde);
      await refrescar();
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  return (
    <section className="tarjeta">
      <h3 className="tarjeta__titulo">
        {p.etiqueta} {p.pendienteConfirmar && <span className="pestana__contador pestana__contador--pendiente" title="Valor provisional: debe confirmarlo el área operativa">por confirmar</span>}
      </h3>
      <p>{p.descripcion}</p>
      <p className="nota">Origen: {p.origen}</p>
      <dl className="resumen__lista">
        <div>
          <dt>Vigente el {estado.fecha}</dt>
          <dd>{mostrarValor(p, actual)}</dd>
        </div>
      </dl>
      {editable && (
        <form
          className="rejilla rejilla--3"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          noValidate
        >
          <Campo etiqueta="Nuevo valor" htmlFor={`p-${p.clave}`} error={error ?? undefined} ayuda={p.admiteVacio ? 'Vacío = desactivado' : undefined}>
            {p.tipo === 'opcion' ? (
              <select id={`p-${p.clave}`} className="entrada" value={valor} onChange={(e) => setValor(e.target.value)}>
                {p.opciones!.map((o) => (
                  <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                ))}
              </select>
            ) : (
              <div className="entrada-compuesta">
                <input id={`p-${p.clave}`} className="entrada entrada--numero" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
                {p.unidad && <span className="entrada-compuesta__adorno">{p.unidad}</span>}
              </div>
            )}
          </Campo>
          <Campo etiqueta="Vigente desde" htmlFor={`p-${p.clave}-desde`} ayuda="Los días anteriores conservan su valor">
            <input id={`p-${p.clave}-desde`} type="date" className="entrada" value={vigenteDesde} onChange={(e) => setVigenteDesde(e.target.value)} />
          </Campo>
          <div className="captura__acciones">
            <button type="submit" className="boton boton--primario" disabled={guardando || !vigenteDesde}>Guardar</button>
          </div>
        </form>
      )}
      {historial.length > 0 && (
        <table className="tabla tabla--compacta">
          <thead>
            <tr>
              <th>Vigente desde</th>
              <th>Valor</th>
              <th>Actualizado por</th>
              {editable && <th aria-label="Acciones" />}
            </tr>
          </thead>
          <tbody>
            {historial.map((h) => (
              <tr key={h.vigenteDesde}>
                <td>{h.vigenteDesde}</td>
                <td>{mostrarValor(p, h.valor)}</td>
                <td>{h.actualizadoPor ?? '—'} · {h.actualizadoEn.slice(0, 16)}</td>
                {editable && (
                  <td className="acciones">
                    <button type="button" className="boton boton--texto boton--texto-peligro" onClick={() => quitar(h.vigenteDesde)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {historial.length === 0 && <p className="nota">Usa el valor por defecto del sistema.</p>}
    </section>
  );
}

export function ConfiguracionPage() {
  const { puede } = useSesion();
  const [fecha, setFecha] = useState(hoyISO());
  const { data, isPending, isError, error } = useConfiguracion(fecha);
  const editable = puede(PERMISOS.CONFIGURACION_ADMIN);
  const grupos = [...new Set(PARAMETROS.map((p) => p.grupo))];

  return (
    <div className="analisis configuracion">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Configuración</p>
          <h1 className="pagina__titulo">Metas, fórmulas y límites</h1>
        </div>
        <Campo textoNoObligatorio="" etiqueta="Ver valores vigentes el" htmlFor="config-fecha">
          <input id="config-fecha" type="date" className="entrada entrada--auto" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </Campo>
      </header>
      <p className="nota">
        Cada cambio tiene una fecha de vigencia: los indicadores de cada día se calculan con los valores vigentes ese día.
        {!editable && ' Solo un administrador puede modificar estos valores.'}
      </p>
      {isError && <div className="banner banner--error">{(error as Error).message}</div>}
      {isPending && <p className="cargando">Cargando configuración…</p>}
      {data &&
        grupos.map((g) => (
          <section key={g} className="configuracion__grupo">
            <h2 className="seccion-titulo">{g}</h2>
            <div className="configuracion__rejilla">
              {PARAMETROS.filter((p) => p.grupo === g).map((p) => (
                <EditorParametro key={`${p.clave}-${data.fecha}-${String(data.vigente[p.clave])}`} p={p} estado={data} editable={editable} />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
