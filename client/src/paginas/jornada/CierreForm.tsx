import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  codificacionObligatoria,
  esReinicioConsecutivo,
  evaluarJornada,
  pesadosLlegados,
  rangoCodificacion,
  type CierreDiario,
  type DetalleJornada,
  type FranjaHoraria,
  type Incidencia,
} from '@corrales/shared';
import { claves, guardarCierre, invalidarAnalisis, traerDatosSirt } from '../../api/jornadas';
import { useAvisos } from '../../componentes/Avisos';
import { Campo, EntradaNumero, ValorCalculado } from '../../componentes/Campos';
import { IndicadorGuardado } from '../../componentes/IndicadorGuardado';
import { ListaIndicadores } from '../../componentes/Indicadores';
import { puedeCambiarValor, type AccesoJornada } from '../../hooks/acceso';
import { navegarConEnter } from '../../hooks/teclado';
import { descartarBorradorLocal, leerBorradorLocal, useAutoguardado } from '../../hooks/useAutoguardado';
import { entero } from '../../utilidades/formato';
import { filasIndicadoresDia } from './IndicadoresPanel';

type CampoNumerico = Exclude<keyof CierreDiario, 'observaciones'>;

interface Props {
  detalle: DetalleJornada;
  franjas: FranjaHoraria[];
  acceso: AccesoJornada;
  mostrarObligatorios: boolean;
}

const desdeJornada = (d: DetalleJornada): CierreDiario => {
  const j = d.jornada;
  return {
    codInicial: j ? j.codInicial : d.sugerencias.codInicial,
    codFinal: j?.codFinal ?? null,
    pesadosFicho: j?.pesadosFicho ?? null,
    pesadosTotal: j?.pesadosTotal ?? null,
    dineroCaja: j?.dineroCaja ?? null,
    animalesMas24h: j?.animalesMas24h ?? null,
    animalesMas48h: j?.animalesMas48h ?? null,
    pesadosAutorizados: j?.pesadosAutorizados ?? null,
    totalBeneficio: j?.totalBeneficio ?? null,
    cambiosPesos: j?.cambiosPesos ?? null,
    minutosCalibracion: j?.minutosCalibracion ?? null,
    observaciones: j?.observaciones ?? null,
  };
};

/** Valores del cierre tal como están guardados (sin la sugerencia de codificación inicial). */
const repoCierre = (d: DetalleJornada): CierreDiario => ({ ...desdeJornada(d), codInicial: d.jornada?.codInicial ?? null });

const indexar = (lista: Incidencia[]) => {
  const m = new Map<string, Incidencia>();
  for (const i of lista) if (!m.has(i.campo)) m.set(i.campo, i);
  return m;
};

export function CierreForm({ detalle, franjas, acceso, mostrarObligatorios }: Props) {
  const { fecha } = detalle;
  const editable = acceso.registrar || acceso.editar;
  const guardado = detalle.jornada ? repoCierre(detalle) : null;
  const habilitado = (campo: keyof CierreDiario) => puedeCambiarValor(acceso, guardado?.[campo] ?? null);
  const noDisponibles = new Set(detalle.jornada?.camposNoDisponibles ?? []);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [cierre, setCierre] = useState<CierreDiario>(() => desdeJornada(detalle));
  const [cambios, setCambios] = useState(0);
  const [cargandoSirt, setCargandoSirt] = useState(false);
  const [tocados, setTocados] = useState<Set<string>>(new Set());
  const version = useRef(detalle.jornada?.version ?? 0);
  const claveLocal = `borrador.cierre.${fecha}`;

  const [borradorPendiente, setBorradorPendiente] = useState(() => {
    const b = leerBorradorLocal<CierreDiario>(claveLocal);
    const servidor = detalle.jornada ? new Date(detalle.jornada.actualizadoEn.replace(' ', 'T')).getTime() : 0;
    return b && b.guardadoEn > servidor && editable ? b : null;
  });

  const guardar = useCallback(
    async (datos: CierreDiario) => {
      const r = await guardarCierre(fecha, { ...datos, version: version.current });
      version.current = r.jornada.version;
      cliente.setQueryData<DetalleJornada>(claves.jornada(fecha), (old) =>
        old ? { ...old, jornada: r.jornada, validacion: r.validacion, indicadores: r.indicadores } : old,
      );
      void invalidarAnalisis(cliente, fecha);
    },
    [fecha, cliente],
  );
  const autoguardado = useAutoguardado({ datos: cierre, cambios, guardar, claveLocal });

  const cambiar = <K extends keyof CierreDiario>(campo: K) => (valor: CierreDiario[K]) => {
    setCierre((c) => ({ ...c, [campo]: valor }));
    setCambios((n) => n + 1);
  };
  const tocar = (campo: string) => () => setTocados((t) => (t.has(campo) ? t : new Set(t).add(campo)));

  const cargarDesdeSirt = async () => {
    setCargandoSirt(true);
    try {
      const datos = await traerDatosSirt(fecha);
      const campos = ['codInicial', 'codFinal', 'pesadosFicho', 'pesadosTotal', 'animalesMas24h', 'animalesMas48h', 'totalBeneficio'] as const;
      const aplicados: Partial<CierreDiario> = {};
      let cantidad = 0;
      for (const k of campos) {
        const v = datos.cierre[k];
        if (v !== null && habilitado(k)) {
          aplicados[k] = v;
          cantidad++;
        }
      }
      if (!cantidad) {
        avisos.error('No hay datos nuevos en SIRT para esta fecha (o los campos ya guardados requieren permiso de edición).');
        return;
      }
      setCierre((c) => ({ ...c, ...aplicados }));
      setCambios((n) => n + 1);
      avisos.exito(`Se cargaron ${cantidad} dato(s) desde SIRT.`);
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo consultar SIRT.');
    } finally {
      setCargandoSirt(false);
    }
  };

  const { validacion, indicadores } = useMemo(
    () =>
      evaluarJornada({
        cierre,
        estado: detalle.jornada?.estado ?? null,
        apartados: detalle.apartados,
        tiempos: detalle.tiempos,
        paradas: detalle.paradas,
        novedades: detalle.novedades,
        franjas,
        codFinalDiaAnterior: detalle.codFinalDiaAnterior,
        configuracion: detalle.configuracion,
      }),
    [cierre, detalle, franjas],
  );
  const errores = useMemo(() => indexar(validacion.errores), [validacion]);
  const advertencias = useMemo(() => indexar(validacion.advertencias), [validacion]);

  const errorDe = (campo: string) => {
    const e = errores.get(campo);
    if (!e) return null;
    return !e.obligatorio || mostrarObligatorios || tocados.has(campo) ? e.mensaje : null;
  };

  const numero = (
    campo: CampoNumerico,
    etiqueta: string,
    opciones: { obligatorio?: boolean; textoNoObligatorio?: string; sufijo?: string; prefijo?: string; ayuda?: string } = {},
  ) => (
    <Campo
      etiqueta={etiqueta}
      htmlFor={`cierre-${campo}`}
      obligatorio={opciones.obligatorio ?? false}
      textoNoObligatorio={opciones.textoNoObligatorio}
      error={errorDe(campo)}
      advertencia={advertencias.get(campo)?.mensaje}
      ayuda={noDisponibles.has(campo) && cierre[campo] === null ? 'No existía en el Excel de origen' : opciones.ayuda}
    >
      <EntradaNumero
        id={`cierre-${campo}`}
        valor={cierre[campo]}
        onCambio={cambiar(campo)}
        onBlur={tocar(campo)}
        disabled={!habilitado(campo)}
        sufijo={opciones.sufijo}
        prefijo={opciones.prefijo}
        aria-invalid={!!errorDe(campo)}
      />
    </Campo>
  );

  const llegados = pesadosLlegados(cierre.pesadosTotal, cierre.pesadosFicho);
  const rango = rangoCodificacion(cierre.codInicial, cierre.codFinal);
  const grupos = filasIndicadoresDia(indicadores);
  const codObligatoria = codificacionObligatoria(cierre);
  const sugerida = detalle.sugerencias.codInicial;

  return (
    <div className="panel-cierre">
      <form className="formulario" onSubmit={(e) => e.preventDefault()} onKeyDown={navegarConEnter} noValidate>
        <div className="formulario__barra">
          <p className="ayuda-teclado">
            <kbd>Enter</kbd> siguiente campo · <kbd>Shift</kbd>+<kbd>Enter</kbd> anterior · los cambios se guardan solos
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

        {borradorPendiente && (
          <div className="banner banner--info">
            <span>
              Hay un borrador de este cierre guardado en este equipo el{' '}
              {new Date(borradorPendiente.guardadoEn).toLocaleString('es-CO')} que no llegó al servidor.
            </span>
            <span className="banner__acciones">
              <button
                type="button"
                className="boton boton--primario boton--pequeno"
                onClick={() => {
                  setCierre(borradorPendiente.datos);
                  setCambios((n) => n + 1);
                  setBorradorPendiente(null);
                }}
              >
                Restaurar borrador
              </button>
              <button
                type="button"
                className="boton boton--secundario boton--pequeno"
                onClick={() => {
                  descartarBorradorLocal(claveLocal);
                  setBorradorPendiente(null);
                }}
              >
                Descartar
              </button>
            </span>
          </div>
        )}

        <fieldset className="tarjeta" disabled={!editable}>
          <legend className="tarjeta__titulo">Codificación de pesaje</legend>
          <div className="rejilla rejilla--3">
            {numero('codInicial', 'Codificación inicial', {
              obligatorio: codObligatoria,
              textoNoObligatorio: 'si hubo pesaje',
              ayuda: sugerida !== null ? `Sugerida: ${entero(sugerida)} (final del día anterior + 1)` : undefined,
            })}
            {numero('codFinal', 'Codificación final', { obligatorio: codObligatoria, textoNoObligatorio: 'si hubo pesaje' })}
            <ValorCalculado
              etiqueta="Animales codificados"
              valor={esReinicioConsecutivo(cierre.codInicial, cierre.codFinal) ? 'Reinicio' : entero(rango)}
              detalle="final − inicial + 1"
            />
          </div>
        </fieldset>

        <fieldset className="tarjeta" disabled={!editable}>
          <legend className="tarjeta__titulo">Animales pesados</legend>
          <div className="rejilla rejilla--3">
            {numero('pesadosFicho', 'Pesados de ficho (noche)', { obligatorio: true })}
            {numero('pesadosTotal', 'Total pesados en pie', { obligatorio: true })}
            <ValorCalculado etiqueta="Llegados durante el día" valor={entero(llegados)} detalle="total en pie − ficho" />
          </div>
        </fieldset>

        <fieldset className="tarjeta" disabled={!editable}>
          <legend className="tarjeta__titulo">Permanencia y autorizaciones</legend>
          <div className="rejilla rejilla--4">
            {numero('animalesMas24h', 'Animales con más de 24 h', { obligatorio: true })}
            {numero('animalesMas48h', 'Animales con más de 48 h', { obligatorio: true })}
            {numero('pesadosAutorizados', 'Pesados autorizados', { obligatorio: true })}
            {numero('cambiosPesos', 'Cambios de pesos')}
          </div>
        </fieldset>

        <fieldset className="tarjeta" disabled={!editable}>
          <legend className="tarjeta__titulo">Beneficio, caja y calibración</legend>
          <div className="rejilla rejilla--3">
            {numero('totalBeneficio', 'Total beneficio', { obligatorio: true, sufijo: 'animales' })}
            {numero('dineroCaja', 'Dinero en caja', { obligatorio: true, prefijo: '$' })}
            {numero('minutosCalibracion', 'Tiempo de verificación o calibración', { obligatorio: true, sufijo: 'min' })}
          </div>
          <Campo etiqueta="Observaciones" htmlFor="cierre-observaciones">
            <textarea
              id="cierre-observaciones"
              className="entrada"
              rows={2}
              maxLength={2000}
              value={cierre.observaciones ?? ''}
              disabled={!habilitado('observaciones')}
              onChange={(e) => cambiar('observaciones')(e.target.value || null)}
            />
          </Campo>
        </fieldset>
      </form>

      <aside className="resumen" aria-label="Resumen de la jornada">
        <h3 className="resumen__titulo">Consolidado del día</h3>
        <ListaIndicadores filas={[...grupos.pesaje, ...grupos.tiempos, ...grupos.resultado]} />
        <p className="nota">Se recalcula con cada cambio. Las gráficas del día están en Inicio.</p>
      </aside>
    </div>
  );
}
