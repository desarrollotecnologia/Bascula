import { useCallback, useEffect, useState } from 'react';
import {
  calcularNovedad,
  ETIQUETAS_COMPARACION,
  ETIQUETAS_ESTADO_PESO,
  leerPeso,
  novedadSchema,
  OBSERVACION_NOVEDAD_POR_DEFECTO,
  OPCIONES_CUARENTENA,
  PESO_PENDIENTE,
  textoPeso,
  type CalculoNovedad,
  type Cuarentena,
  type DetalleJornada,
  type PesoMedido,
} from '@corrales/shared';
import { buscarPropietarios } from '../../api/jornadas';
import { Campo, EntradaNumero, ValorCalculado } from '../../componentes/Campos';
import { navegarConEnter } from '../../hooks/teclado';
import type { AccesoJornada } from '../../hooks/acceso';
import { useRegistroDetalle } from '../../hooks/useRegistroDetalle';
import { conSigno, entero } from '../../utilidades/formato';

interface Formulario {
  propietario: string;
  cuarentena: Cuarentena | '';
  camionero: string;
  cbf: string;
  repesaje: string;
  numAnimales: number | null;
  observaciones: string;
}

type CampoPeso = 'camionero' | 'cbf' | 'repesaje';
const CAMPOS_PESO: CampoPeso[] = ['camionero', 'cbf', 'repesaje'];

const pesoDe = (texto: string): PesoMedido => {
  const r = leerPeso(texto);
  return r.ok ? r.peso : PESO_PENDIENTE;
};

/** Los borradores guardados en el equipo pueden venir de versiones anteriores del formulario (pesos numéricos o null). */
const normalizar = (f: Formulario): Formulario => {
  const texto = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
  return { ...f, camionero: texto(f.camionero), cbf: texto(f.cbf), repesaje: texto(f.repesaje) };
};

function usePropietarios(texto: string) {
  const [opciones, setOpciones] = useState<string[]>([]);
  useEffect(() => {
    if (texto.trim().length < 2) return;
    const t = window.setTimeout(() => {
      buscarPropietarios(texto.trim()).then(setOpciones).catch(() => setOpciones([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [texto]);
  return opciones;
}

function Peso({ p }: { p: PesoMedido }) {
  if (p.estado === 'VALOR') return <span title={p.detalle ?? undefined}>{entero(p.valor)}</span>;
  return (
    <span className="nota" title={ETIQUETAS_ESTADO_PESO[p.estado]}>
      {p.estado === 'PENDIENTE' ? 'Pend.' : p.estado}
    </span>
  );
}

function Diferencia({ c }: { c: CalculoNovedad }) {
  if (c.diferenciaKg === null) return <span className="nota">{c.estado === 'PENDIENTE' ? 'Pendiente' : 'Sin comparación'}</span>;
  return <span className={c.fueraDeLimite ? 'campo__mensaje--error' : undefined}>{conSigno(c.diferenciaKg)}</span>;
}

export function NovedadesPanel({ detalle, acceso }: { detalle: DetalleJornada; acceso: AccesoJornada }) {
  const agregar = acceso.novedades;
  const corregir = acceso.editar;
  const nuevo = useCallback(
    (): Formulario => ({
      propietario: '',
      cuarentena: '',
      camionero: '',
      cbf: '',
      repesaje: '',
      numAnimales: null,
      observaciones: OBSERVACION_NOVEDAD_POR_DEFECTO,
    }),
    [],
  );
  const r = useRegistroDetalle({
    fecha: detalle.fecha,
    ruta: 'novedades',
    esquema: novedadSchema,
    nuevo,
    aEntrada: (crudo: Formulario) => {
      const f = normalizar(crudo);
      return {
        propietario: f.propietario,
        cuarentena: f.cuarentena || null,
        camionero: pesoDe(f.camionero),
        cbf: pesoDe(f.cbf),
        repesaje: pesoDe(f.repesaje),
        numAnimales: f.numAnimales ?? undefined,
        observaciones: f.observaciones || null,
      };
    },
    validarFormulario: (f: Formulario) =>
      Object.fromEntries(
        CAMPOS_PESO.map((c) => {
          const l = leerPeso(normalizar(f)[c]);
          return [c, l.ok ? undefined : l.error];
        }),
      ),
    etiqueta: 'Pesaje',
  });
  const f = normalizar(r.formulario);
  const propietarios = usePropietarios(f.propietario);
  const calculo = calcularNovedad(
    { camionero: pesoDe(f.camionero), cbf: pesoDe(f.cbf), repesaje: pesoDe(f.repesaje), numAnimales: f.numAnimales },
    detalle.configuracion,
  );
  const lecturas = Object.fromEntries(CAMPOS_PESO.map((c) => [c, leerPeso(f[c])])) as Record<CampoPeso, ReturnType<typeof leerPeso>>;
  const ayudaPeso = (c: CampoPeso) => {
    const l = lecturas[c];
    if (!l.ok) return undefined;
    if (l.peso.detalle) return `= ${entero(l.peso.valor)} kg`;
    return l.peso.estado === 'VALOR' ? undefined : ETIQUETAS_ESTADO_PESO[l.peso.estado];
  };
  const errorPeso = (c: CampoPeso) => r.errores[c] ?? (lecturas[c].ok ? undefined : (lecturas[c] as { error: string }).error);
  const limites = detalle.configuracion;
  const hayLimite = limites.limiteDiferenciaKgBovino !== null || limites.limiteDiferenciaKgTotal !== null;

  return (
    <div className="panel-detalle">
      {(agregar || (corregir && r.editandoId !== null)) && (
        <form
          className={`tarjeta captura ${r.editandoId ? 'captura--editando' : ''}`}
          onKeyDown={navegarConEnter}
          onSubmit={(e) => {
            e.preventDefault();
            void r.enviar().then((ok) => ok && document.getElementById('novedad-propietario')?.focus());
          }}
          noValidate
        >
          <h3 className="tarjeta__titulo">{r.editandoId ? 'Corregir pesaje' : 'Nuevo seguimiento de pesaje'}</h3>
          <p className="nota">
            En los pesos puede digitar kilogramos, una suma de parciales (4533+2253), <strong>ND</strong> (no disponible) o{' '}
            <strong>NO</strong> (no se realizó). Vacío significa pendiente: nunca se toma como cero.
          </p>
          <div className="rejilla rejilla--captura">
            <Campo etiqueta="Propietario" htmlFor="novedad-propietario" obligatorio error={r.errores.propietario} className="campo--ancho">
              <input
                id="novedad-propietario"
                className="entrada entrada--mayusculas"
                list="lista-propietarios"
                maxLength={120}
                value={f.propietario}
                onChange={(e) => r.cambiar('propietario', e.target.value)}
                autoComplete="off"
              />
              <datalist id="lista-propietarios">
                {propietarios.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Campo>
            <Campo etiqueta="Cuarentena" htmlFor="novedad-cuarentena" error={r.errores.cuarentena}>
              <select id="novedad-cuarentena" className="entrada" value={f.cuarentena} onChange={(e) => r.cambiar('cuarentena', e.target.value as Cuarentena | '')}>
                <option value="">Pendiente</option>
                {OPCIONES_CUARENTENA.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </Campo>
            {CAMPOS_PESO.map((c) => (
              <Campo
                key={c}
                etiqueta={c === 'camionero' ? 'Peso camionero' : c === 'cbf' ? 'Peso CBF' : 'Repesaje'}
                htmlFor={`novedad-${c}`}
                obligatorio={c === 'cbf'}
                error={errorPeso(c)}
                ayuda={ayudaPeso(c)}
              >
                <div className="entrada-compuesta">
                  <input
                    id={`novedad-${c}`}
                    className="entrada entrada--numero entrada--mayusculas"
                    inputMode="text"
                    maxLength={60}
                    value={f[c]}
                    onChange={(e) => r.cambiar(c, e.target.value)}
                    autoComplete="off"
                  />
                  <span className="entrada-compuesta__adorno">kg</span>
                </div>
              </Campo>
            ))}
            <Campo etiqueta="# Animales" htmlFor="novedad-animales" obligatorio error={r.errores.numAnimales}>
              <EntradaNumero id="novedad-animales" valor={f.numAnimales} onCambio={(v) => r.cambiar('numAnimales', v)} />
            </Campo>
            <ValorCalculado etiqueta="CBF − camionero" valor={`${conSigno(calculo.difCamioneroKg)} kg`} />
            <ValorCalculado etiqueta="Repesaje − CBF" valor={`${conSigno(calculo.difRepesajeKg)} kg`} />
            <ValorCalculado
              etiqueta="Diferencia"
              valor={calculo.diferenciaKg === null ? (calculo.estado === 'PENDIENTE' ? 'Pendiente' : 'Sin comparación') : `${conSigno(calculo.diferenciaKg)} kg`}
              detalle={calculo.explicacion}
            />
            <ValorCalculado
              etiqueta="Promedio por bovino"
              valor={`${conSigno(calculo.promedioPorBovino)} kg`}
              detalle={calculo.fueraDeLimite ? 'Supera el límite configurado' : hayLimite ? undefined : 'Sin límite configurado'}
            />
            <Campo etiqueta="Observaciones" htmlFor="novedad-observaciones" className="campo--ancho" ayuda="Enter guarda">
              <input id="novedad-observaciones" className="entrada" maxLength={500} value={f.observaciones} onChange={(e) => r.cambiar('observaciones', e.target.value)} data-enviar />
            </Campo>
          </div>
          <div className="captura__acciones">
            {r.editandoId && (
              <button type="button" className="boton boton--secundario" onClick={r.limpiar}>
                Cancelar corrección
              </button>
            )}
            <button type="submit" className="boton boton--primario" disabled={r.enviando}>
              {r.editandoId ? 'Guardar corrección' : 'Agregar pesaje'}
            </button>
          </div>
        </form>
      )}

      <section className="tarjeta">
        <h3 className="tarjeta__titulo">
          Seguimiento a pesaje de básculas <span className="contador">{detalle.novedades.length}</span>
        </h3>
        {detalle.novedades.length === 0 ? (
          <p className="vacio">No hay pesajes registrados en esta jornada.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla tabla--tarjetas">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Propietario</th>
                  <th>Cuarentena</th>
                  <th className="num">Peso camionero</th>
                  <th className="num">Peso CBF</th>
                  <th className="num">Repesaje</th>
                  <th>Comparación</th>
                  <th className="num">Dif. kg</th>
                  <th className="num">Animales</th>
                  <th className="num">Prom. x bovino</th>
                  <th>Observaciones</th>
                  {corregir && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {detalle.novedades.map((n, i) => (
                  <tr
                    key={n.id}
                    className={r.editandoId === n.id ? 'fila--seleccionada' : n.calculo.fueraDeLimite ? 'fila--error' : undefined}
                    title={n.calculo.explicacion}
                  >
                    <td className="ocultar-movil">{i + 1}</td>
                    <td data-etiqueta="Propietario" className="celda-principal">{n.propietario}</td>
                    <td data-etiqueta="Cuarentena">{n.cuarentena ?? <span className="nota">Pend.</span>}</td>
                    <td data-etiqueta="Peso camionero" className="num">
                      <Peso p={n.camionero} />
                    </td>
                    <td data-etiqueta="Peso CBF" className="num">
                      <Peso p={n.cbf} />
                    </td>
                    <td data-etiqueta="Repesaje" className="num">
                      <Peso p={n.repesaje} />
                    </td>
                    <td data-etiqueta="Comparación">{ETIQUETAS_COMPARACION[n.calculo.tipoComparacion]}</td>
                    <td data-etiqueta="Dif. kg" className="num fuerte">
                      <Diferencia c={n.calculo} />
                    </td>
                    <td data-etiqueta="Animales" className="num">{n.numAnimales}</td>
                    <td data-etiqueta="Prom. x bovino" className="num">{conSigno(n.calculo.promedioPorBovino)}</td>
                    <td data-etiqueta="Observaciones" className={n.observaciones ? undefined : 'ocultar-movil'}>{n.observaciones}</td>
                    {corregir && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton boton--texto"
                          onClick={() =>
                            r.editar(n.id, {
                              propietario: n.propietario,
                              cuarentena: n.cuarentena ?? '',
                              camionero: textoPeso(n.camionero),
                              cbf: textoPeso(n.cbf),
                              repesaje: textoPeso(n.repesaje),
                              numAnimales: n.numAnimales,
                              observaciones: n.observaciones ?? '',
                            })
                          }
                        >
                          Corregir
                        </button>
                        <button type="button" className="boton boton--texto boton--texto-peligro" onClick={() => r.eliminar(n.id, `el pesaje de ${n.propietario}`)}>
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
