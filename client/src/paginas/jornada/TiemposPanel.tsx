import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  minutosNoPesajeSugeridos,
  resumenTiempos,
  totalMinutosFranja,
  type DetalleJornada,
  type FranjaHoraria,
  type TiempoFranja,
} from '@corrales/shared';
import { claves, guardarTiempos, invalidarAnalisis, traerDatosSirt } from '../../api/jornadas';
import { useAvisos } from '../../componentes/Avisos';
import { EntradaNumero } from '../../componentes/Campos';
import { IndicadorGuardado } from '../../componentes/IndicadorGuardado';
import { puedeCambiarValor, type AccesoJornada } from '../../hooks/acceso';
import { navegarGrilla } from '../../hooks/teclado';
import { useAutoguardado } from '../../hooks/useAutoguardado';
import { decimal, entero } from '../../utilidades/formato';

interface Props {
  detalle: DetalleJornada;
  franjas: FranjaHoraria[];
  acceso: AccesoJornada;
}

const vacia = (franjaId: number): TiempoFranja => ({
  franjaId,
  animalesDia: null,
  animalesPesados: null,
  minutosPesaje: null,
  minutosNoPesaje: null,
  observaciones: null,
});

type CampoNumerico = 'animalesDia' | 'animalesPesados' | 'minutosPesaje' | 'minutosNoPesaje';

export function TiemposPanel({ detalle, franjas, acceso }: Props) {
  const { fecha } = detalle;
  const editable = acceso.registrar || acceso.editar;
  const guardados = new Map(detalle.tiempos.map((t) => [t.franjaId, t]));
  const habilitado = (franjaId: number, campo: CampoNumerico | 'observaciones') => puedeCambiarValor(acceso, guardados.get(franjaId)?.[campo] ?? null);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [cargandoSirt, setCargandoSirt] = useState(false);
  const [filas, setFilas] = useState<TiempoFranja[]>(() => {
    const existentes = new Map(detalle.tiempos.map((t) => [t.franjaId, t]));
    return franjas.map((f) => existentes.get(f.id) ?? vacia(f.id));
  });
  /** Franjas donde el usuario digitó los minutos de no pesaje (no se recalculan). */
  const [manuales, setManuales] = useState<Set<number>>(() => {
    const duracion = new Map(franjas.map((f) => [f.id, f.duracionMin]));
    return new Set(
      detalle.tiempos
        .filter((t) => t.minutosNoPesaje !== null && t.minutosNoPesaje !== minutosNoPesajeSugeridos(t.minutosPesaje, duracion.get(t.franjaId)))
        .map((t) => t.franjaId),
    );
  });
  const [cambios, setCambios] = useState(0);

  const guardar = useCallback(
    async (datos: TiempoFranja[]) => {
      const r = await guardarTiempos(fecha, datos);
      cliente.setQueryData<DetalleJornada>(claves.jornada(fecha), (old) =>
        old ? { ...old, tiempos: r.tiempos, validacion: r.validacion, indicadores: r.indicadores } : old,
      );
      void invalidarAnalisis(cliente, fecha);
    },
    [fecha, cliente],
  );
  const autoguardado = useAutoguardado({ datos: filas, cambios, guardar, claveLocal: `borrador.tiempos.${fecha}` });

  const cambiar = (franja: FranjaHoraria, campo: CampoNumerico | 'observaciones', valor: number | string | null) => {
    const esManual = campo === 'minutosNoPesaje' ? valor !== null : manuales.has(franja.id);
    if (campo === 'minutosNoPesaje') {
      setManuales((m) => {
        const n = new Set(m);
        if (esManual) n.add(franja.id);
        else n.delete(franja.id);
        return n;
      });
    }
    setFilas((fs) =>
      fs.map((f) => {
        if (f.franjaId !== franja.id) return f;
        const nueva = { ...f, [campo]: valor };
        if ((campo === 'minutosPesaje' || campo === 'minutosNoPesaje') && !esManual) {
          nueva.minutosNoPesaje = minutosNoPesajeSugeridos(nueva.minutosPesaje, franja.duracionMin);
        }
        return nueva;
      }),
    );
    setCambios((n) => n + 1);
  };

  const cargarDesdeSirt = async () => {
    setCargandoSirt(true);
    try {
      const datos = await traerDatosSirt(fecha);
      const horas = Object.keys(datos.tiemposPorHora).sort();
      const primera = horas[0];
      const ultima = horas[horas.length - 1];
      let cantidad = 0;
      const actualizadas = filas.map((f) => {
        const franja = franjas.find((x) => x.id === f.franjaId);
        // Solo franjas dentro del rango pesado en SIRT; las horas intermedias sin pesadas quedan en 0.
        if (!franja || !primera || !ultima || franja.horaInicio < primera || franja.horaInicio > ultima) return f;
        const pesados = datos.tiemposPorHora[franja.horaInicio] ?? 0;
        const minutos = Math.min(franja.duracionMin, datos.minutosPesajePorHora[franja.horaInicio] ?? 0);
        const nueva = { ...f };
        let cambio = false;
        if (habilitado(f.franjaId, 'animalesPesados')) {
          nueva.animalesPesados = pesados;
          cambio = true;
        }
        if (habilitado(f.franjaId, 'minutosPesaje')) {
          nueva.minutosPesaje = minutos;
          if (!manuales.has(f.franjaId) && habilitado(f.franjaId, 'minutosNoPesaje')) {
            nueva.minutosNoPesaje = minutosNoPesajeSugeridos(minutos, franja.duracionMin);
          }
          cambio = true;
        }
        if (cambio) cantidad++;
        return nueva;
      });
      if (!cantidad) {
        avisos.error('No hay animales pesados en SIRT para las franjas de esta fecha (o requieren permiso de edición).');
        return;
      }
      setFilas(actualizadas);
      setCambios((n) => n + 1);
      avisos.exito(`Se cargaron ${cantidad} franja(s) desde SIRT (animales pesados y minutos de pesaje).`);
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo consultar SIRT.');
    } finally {
      setCargandoSirt(false);
    }
  };

  const resumen = resumenTiempos(filas);
  const columnas: { campo: CampoNumerico; titulo: string; ayuda?: string }[] = [
    { campo: 'animalesDia', titulo: 'Animales del día', ayuda: 'opcional' },
    { campo: 'animalesPesados', titulo: 'Animales pesados' },
    { campo: 'minutosPesaje', titulo: 'Min. pesaje' },
    { campo: 'minutosNoPesaje', titulo: 'Min. no pesaje', ayuda: 'automático' },
  ];

  return (
    <section className="tarjeta">
      <div className="formulario__barra">
        <p className="ayuda-teclado">
          <kbd>Enter</kbd> siguiente celda · <kbd>↑</kbd> <kbd>↓</kbd> misma columna · los minutos de no pesaje se calculan como
          duración de la franja − minutos de pesaje (puede corregirlos)
        </p>
        {editable && (
          <div className="acciones">
            <button type="button" className="boton boton--secundario boton--pequeno" onClick={cargarDesdeSirt} disabled={cargandoSirt}>
              {cargandoSirt ? 'Consultando SIRT…' : 'Traer de SIRT'}
            </button>
            <IndicadorGuardado estado={autoguardado.estado} ultimo={autoguardado.ultimoGuardado} error={autoguardado.error} />
          </div>
        )}
      </div>

      <div className="tabla-contenedor" onKeyDown={navegarGrilla}>
        <table className="tabla tabla--grilla">
          <thead>
            <tr>
              <th scope="col">Franja</th>
              {columnas.map((c) => (
                <th key={c.campo} scope="col" className="num">
                  {c.titulo}
                  {c.ayuda && <span className="th-ayuda">{c.ayuda}</span>}
                </th>
              ))}
              <th scope="col" className="num">
                Total min.<span className="th-ayuda">calculado</span>
              </th>
              <th scope="col">
                Observaciones<span className="th-ayuda">opcional</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {franjas.map((franja, i) => {
              const fila = filas[i]!;
              const total = totalMinutosFranja(fila);
              const excede = total !== null && total > franja.duracionMin;
              return (
                <tr key={franja.id} className={excede ? 'fila--error' : undefined}>
                  <th scope="row" className="tabla__franja">
                    {franja.horaInicio}–{franja.horaFin}
                  </th>
                  {columnas.map((c) => (
                    <td key={c.campo} className="num">
                      <EntradaNumero
                        aria-label={`${c.titulo} ${franja.horaInicio}-${franja.horaFin}`}
                        valor={fila[c.campo]}
                        onCambio={(v) => cambiar(franja, c.campo, v)}
                        maximo={c.campo.startsWith('minutos') ? franja.duracionMin : undefined}
                        disabled={!habilitado(franja.id, c.campo)}
                        className={c.campo === 'minutosNoPesaje' && !manuales.has(franja.id) ? 'entrada--auto' : ''}
                        data-fila={i}
                        data-col={c.campo}
                      />
                    </td>
                  ))}
                  <td className="num tabla__calculado" title={excede ? `Supera los ${franja.duracionMin} minutos de la franja` : undefined}>
                    {total ?? '—'}
                  </td>
                  <td>
                    <input
                      className="entrada"
                      aria-label={`Observaciones ${franja.horaInicio}-${franja.horaFin}`}
                      value={fila.observaciones ?? ''}
                      maxLength={300}
                      disabled={!habilitado(franja.id, 'observaciones')}
                      onChange={(e) => cambiar(franja, 'observaciones', e.target.value || null)}
                      data-fila={i}
                      data-col="observaciones"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num">{entero(resumen.animalesDia)}</td>
              <td className="num">{entero(resumen.animalesPesados)}</td>
              <td className="num">{entero(resumen.minutosPesaje)}</td>
              <td className="num">{entero(resumen.minutosNoPesaje)}</td>
              <td className="num">{entero(resumen.minutosTotales)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="indicadores">
        <div className="indicador">
          <span className="indicador__valor">{entero(resumen.minutosTotales)}</span>
          <span className="indicador__etiqueta">Tiempo total operativo (min)</span>
        </div>
        <div className="indicador">
          <span className="indicador__valor">{resumen.animalesPorMinuto === null ? '—' : decimal(resumen.animalesPorMinuto)}</span>
          <span className="indicador__etiqueta">Animales pesados por minuto</span>
        </div>
        <div className="indicador">
          <span className="indicador__valor">{resumen.velocidadPorHora === null ? '—' : decimal(resumen.velocidadPorHora)}</span>
          <span className="indicador__etiqueta">Velocidad de pesaje por hora</span>
        </div>
      </div>
    </section>
  );
}
