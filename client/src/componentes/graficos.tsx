import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TIPOS_PARADA, type MotivoParada, type NovedadBascula, type TipoParada } from '@corrales/shared';
import { decimal, duracion, entero } from '../utilidades/formato';

export const COLORES = {
  marca: '#9b1c23',
  marcaClaro: '#d9777c',
  gris: '#a5adb5',
  grisClaro: '#dde1e5',
  ok: '#1f7a4d',
  info: '#1d5fa8',
  alerta: '#c27a00',
  morado: '#5b3aa6',
  error: '#c0262d',
};

export const COLOR_PARADA: Record<TipoParada, string> = {
  MANTENIMIENTO: COLORES.info,
  CORRALES: COLORES.morado,
  EMERGENCIA: COLORES.error,
  BENEFICIO: COLORES.ok,
  OTROS: COLORES.alerta,
};
const nombreParada = (t: TipoParada) => TIPOS_PARADA.find((x) => x.codigo === t)?.nombre ?? t;

const EJE = { fontSize: 12, fill: '#6b747d' };
const TOOLTIP = {
  contentStyle: { borderRadius: 10, border: '1px solid #dde1e5', boxShadow: '0 8px 24px rgb(16 24 32 / 12%)', fontSize: 13 },
  cursor: { fill: 'rgb(155 28 35 / 6%)' },
};

/** Tarjeta contenedora de un gráfico, con estado vacío. */
export function TarjetaGrafico({
  titulo,
  subtitulo,
  vacio,
  alto = 260,
  acciones,
  children,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  vacio?: string | false;
  alto?: number;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="tarjeta grafico">
      <header className="grafico__cabecera">
        <div>
          <h3 className="grafico__titulo">{titulo}</h3>
          {subtitulo && <div className="grafico__subtitulo">{subtitulo}</div>}
        </div>
        {acciones}
      </header>
      {vacio ? (
        <div className="grafico__vacio" style={{ height: alto }}>
          {vacio}
        </div>
      ) : (
        <div style={{ height: alto }}>{children}</div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Pesaje por hora
export interface PuntoFranja {
  etiqueta: string;
  animalesPesados: number | null;
  velocidadHora: number | null;
}

export function GraficoPesajePorHora({ datos, meta }: { datos: PuntoFranja[]; meta: number | null }) {
  const filas = datos.map((d) => ({ ...d, hora: d.etiqueta.slice(0, 5) }));
  return (
    <ResponsiveContainer>
      <ComposedChart data={filas} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={COLORES.grisClaro} />
        <XAxis dataKey="hora" tick={EJE} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={EJE} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip
          {...TOOLTIP}
          labelFormatter={(_, p) => `Franja ${p?.[0]?.payload?.etiqueta ?? ''}`}
          formatter={(v, n) => (n === 'Velocidad /h' ? decimal(Number(v)) : entero(Number(v)))}
        />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="animalesPesados" name="Animales pesados" fill={COLORES.marca} radius={[6, 6, 0, 0]} maxBarSize={36} />
        <Line dataKey="velocidadHora" name="Velocidad /h" stroke={COLORES.info} strokeWidth={2} dot={{ r: 3 }} connectNulls />
        {meta !== null && <ReferenceLine y={meta} stroke={COLORES.ok} strokeDasharray="5 4" label={{ value: `Meta ${meta}/h`, fontSize: 11, fill: COLORES.ok, position: 'insideTopRight' }} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------- Serie de días o meses
export interface PuntoSerie {
  etiqueta: string;
  detalle?: string;
  pesados: number | null;
  velocidad: number | null;
  cumplimiento: number | null;
}

export function GraficoSerie({ datos, meta, alClic }: { datos: PuntoSerie[]; meta: number | null; alClic?: (p: PuntoSerie) => void }) {
  return (
    <ResponsiveContainer>
      <ComposedChart
        data={datos}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
        onClick={(e) => {
          const i = Number(e?.activeTooltipIndex);
          const p = Number.isInteger(i) ? datos[i] : undefined;
          if (p && alClic) alClic(p);
        }}
        style={{ cursor: alClic ? 'pointer' : undefined }}
      >
        <CartesianGrid vertical={false} stroke={COLORES.grisClaro} />
        <XAxis dataKey="etiqueta" tick={EJE} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
        <YAxis yAxisId="a" tick={EJE} tickLine={false} axisLine={false} allowDecimals={false} />
        <YAxis yAxisId="v" orientation="right" tick={EJE} tickLine={false} axisLine={false} />
        <Tooltip
          {...TOOLTIP}
          labelFormatter={(l, p) => p?.[0]?.payload?.detalle ?? l}
          formatter={(v, n) => (v === null || v === undefined ? '—' : n === 'Animales pesados' ? entero(Number(v)) : decimal(Number(v)))}
        />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar yAxisId="a" dataKey="pesados" name="Animales pesados" fill={COLORES.marca} radius={[5, 5, 0, 0]} maxBarSize={32} />
        <Line yAxisId="v" dataKey="velocidad" name="Velocidad /h" stroke={COLORES.info} strokeWidth={2} dot={{ r: 2 }} connectNulls />
        {meta !== null && <ReferenceLine yAxisId="v" y={meta} stroke={COLORES.ok} strokeDasharray="5 4" />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function GraficoCumplimiento({ datos, metaOperatividad }: { datos: (PuntoSerie & { operatividad: number | null })[]; metaOperatividad: number | null }) {
  return (
    <ResponsiveContainer>
      <ComposedChart data={datos} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={COLORES.grisClaro} />
        <XAxis dataKey="etiqueta" tick={EJE} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
        <YAxis tick={EJE} tickLine={false} axisLine={false} unit="%" domain={[0, (max: number) => Math.max(120, Math.ceil(max / 20) * 20)]} />
        <Tooltip {...TOOLTIP} labelFormatter={(l, p) => p?.[0]?.payload?.detalle ?? l} formatter={(v) => (v === null || v === undefined ? '—' : `${decimal(Number(v))} %`)} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={100} stroke={COLORES.ok} strokeDasharray="5 4" label={{ value: 'Meta 100 %', fontSize: 11, fill: COLORES.ok, position: 'insideTopLeft' }} />
        {metaOperatividad !== null && <ReferenceLine y={metaOperatividad} stroke={COLORES.alerta} strokeDasharray="3 3" />}
        <Bar dataKey="cumplimiento" name="% cumplimiento" fill={COLORES.marcaClaro} radius={[5, 5, 0, 0]} maxBarSize={28} />
        <Line dataKey="operatividad" name="% operatividad" stroke={COLORES.info} strokeWidth={2} dot={{ r: 2 }} connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------- Distribución del tiempo
export function GraficoTiempo({ pesaje, noPesaje, paradas }: { pesaje: number; noPesaje: number; paradas: number }) {
  const otrosNoPesaje = Math.max(noPesaje - paradas, 0);
  const datos = [
    { nombre: 'Pesaje', valor: pesaje, color: COLORES.marca },
    { nombre: 'Paradas registradas', valor: Math.min(paradas, noPesaje), color: COLORES.alerta },
    { nombre: 'Otro tiempo sin pesaje', valor: otrosNoPesaje, color: COLORES.gris },
  ].filter((d) => d.valor > 0);
  const total = pesaje + noPesaje;
  return (
    <div className="dona">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={datos} dataKey="valor" nameKey="nombre" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
            {datos.map((d) => (
              <Cell key={d.nombre} fill={d.color} />
            ))}
          </Pie>
          <Tooltip {...TOOLTIP} formatter={(v) => `${duracion(Number(v))} (${decimal((Number(v) / total) * 100)} %)`} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="dona__centro">
        <strong>{total ? `${decimal((pesaje / total) * 100)} %` : '—'}</strong>
        <span>en pesaje</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Paradas
export function GraficoParadas({ motivos, maximo = 8 }: { motivos: MotivoParada[]; maximo?: number }) {
  const datos = motivos.slice(0, maximo).map((m) => ({ ...m, nombre: m.motivo.length > 28 ? `${m.motivo.slice(0, 27)}…` : m.motivo }));
  return (
    <ResponsiveContainer>
      <BarChart data={datos} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke={COLORES.grisClaro} />
        <XAxis type="number" tick={EJE} tickLine={false} axisLine={false} unit=" min" />
        <YAxis type="category" dataKey="nombre" tick={EJE} tickLine={false} axisLine={false} width={150} />
        <Tooltip
          {...TOOLTIP}
          labelFormatter={(_, p) => {
            const m = p?.[0]?.payload as MotivoParada | undefined;
            return m ? `${m.motivo} · ${nombreParada(m.tipo)}` : '';
          }}
          formatter={(v, _n, p) => `${duracion(Number(v))} en ${(p.payload as MotivoParada).veces} parada(s)`}
        />
        <Bar dataKey="minutos" name="Minutos" radius={[0, 6, 6, 0]} maxBarSize={22}>
          {datos.map((d) => (
            <Cell key={`${d.tipo}-${d.motivo}`} fill={COLOR_PARADA[d.tipo]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function LeyendaParadas() {
  return (
    <ul className="leyenda">
      {TIPOS_PARADA.map((t) => (
        <li key={t.codigo}>
          <span style={{ background: COLOR_PARADA[t.codigo] }} />
          {t.nombre}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- Diferencias de peso
const RANGOS_DIFERENCIA = [-Infinity, -20, -10, -5, 0, 5, 10, 20, Infinity];

/** Cuántos pesajes caen en cada rango de diferencia promedio por bovino (solo los que tienen diferencia calculada). */
export function histogramaDiferencias(novedades: Pick<NovedadBascula, 'calculo'>[]) {
  const etiqueta = (a: number, b: number) => (a === -Infinity ? `< ${b}` : b === Infinity ? `> ${a}` : `${a} a ${b}`);
  const rangos = RANGOS_DIFERENCIA.slice(0, -1).map((a, i) => ({ desde: a, hasta: RANGOS_DIFERENCIA[i + 1]!, etiqueta: etiqueta(a, RANGOS_DIFERENCIA[i + 1]!), pesajes: 0 }));
  for (const n of novedades) {
    const p = n.calculo.promedioPorBovino;
    if (p === null) continue;
    const r = rangos.find((x) => p >= x.desde && p < x.hasta) ?? rangos[rangos.length - 1]!;
    r.pesajes += 1;
  }
  return rangos;
}

export function GraficoDiferencias({ novedades, limite }: { novedades: Pick<NovedadBascula, 'calculo'>[]; limite: number | null }) {
  const datos = histogramaDiferencias(novedades);
  return (
    <ResponsiveContainer>
      <BarChart data={datos} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={COLORES.grisClaro} />
        <XAxis dataKey="etiqueta" tick={EJE} tickLine={false} axisLine={false} />
        <YAxis tick={EJE} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip {...TOOLTIP} labelFormatter={(l) => `${l} kg por bovino`} formatter={(v) => `${entero(Number(v))} pesaje(s)`} />
        <Bar dataKey="pesajes" name="Pesajes" radius={[6, 6, 0, 0]} maxBarSize={44}>
          {datos.map((d) => {
            const fuera = limite !== null && (d.hasta <= -limite || d.desde >= limite);
            return <Cell key={d.etiqueta} fill={fuera ? COLORES.error : d.hasta <= 0 ? COLORES.info : COLORES.marca} />;
          })}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------- Medidor
export function Medidor({ valor, meta = 100, etiqueta }: { valor: number | null; meta?: number; etiqueta: string }) {
  const pct = valor === null ? 0 : Math.max(0, Math.min(valor / meta, 1.25));
  const angulo = Math.PI * Math.min(pct, 1);
  const x = 50 - 40 * Math.cos(angulo);
  const y = 50 - 40 * Math.sin(angulo);
  const color = valor === null ? COLORES.gris : valor >= meta ? COLORES.ok : valor >= meta * 0.85 ? COLORES.alerta : COLORES.error;
  return (
    <div className="medidor" role="img" aria-label={`${etiqueta}: ${valor === null ? 'sin dato' : `${decimal(valor)} %`}`}>
      <svg viewBox="0 0 100 56">
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke={COLORES.grisClaro} strokeWidth="9" strokeLinecap="round" />
        {valor !== null && pct > 0 && <path d={`M10 50 A40 40 0 0 1 ${x} ${y}`} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" />}
      </svg>
      <strong style={{ color }}>{valor === null ? '—' : `${decimal(valor)} %`}</strong>
      <span>{etiqueta}</span>
    </div>
  );
}
