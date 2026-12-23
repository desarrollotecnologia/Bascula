import {
  consolidarPeriodo,
  diasEntre,
  ETIQUETA_ESTADO_CIERRE,
  estadoCierre,
  etiquetaOpcion,
  PARAMETROS,
  TIPOS_PARADA,
  TIPOS_REPORTE,
  type ConsolidadoPeriodo,
  type DiaConsolidado,
  type Indicador,
  type PesoMedido,
  type TipoReporte,
} from '@corrales/shared';
import { cargarPeriodo, motivosParada, seguimientoNovedades, type DatosDia } from '../indicadores/servicio';
import { type Celda, type Columna, conTipo, diaMes, fechaCorta, nombreMes, type Reporte, type Seccion, type TipoColumna } from './modelo';

type Periodo = Awaited<ReturnType<typeof cargarPeriodo>>;

const v = (i: Indicador | undefined) => (i && i.estado === 'CALCULADO' ? i.valor : null);
const col = (titulo: string, tipo: TipoColumna = 'entero', ancho?: number): Columna => ({ titulo, tipo, ...(ancho ? { ancho } : {}) });
const suma = (xs: (number | null | undefined)[]) => {
  const n = xs.filter((x): x is number => typeof x === 'number');
  return n.length ? n.reduce((a, b) => a + b, 0) : null;
};
const estadoTexto = (d: DiaConsolidado | undefined) => ETIQUETA_ESTADO_CIERRE[estadoCierre(d?.estado)];

function avisos(c: ConsolidadoPeriodo): string[] {
  const a: string[] = [];
  if (c.diasAbiertos.length) a.push(`${c.diasAbiertos.length} día(s) sin cierre confirmado: las cifras de esos días son provisionales.`);
  if (c.diasSinRegistro.length) a.push(`${c.diasSinRegistro.length} día(s) del periodo sin ningún registro.`);
  return a;
}

/** Fechas que se muestran como columnas: todas si el periodo es de hasta 31 días; si no, solo las registradas. */
function fechasColumnas(p: Periodo, desde: string, hasta: string) {
  const todas = diasEntre(desde, hasta);
  return todas.length <= 31 ? todas : p.dias.map((d) => d.fecha);
}

// ---------------------------------------------------------------- Cierre diario (conceptos del Excel CD / INDICADORES)
interface Concepto {
  titulo: string;
  tipo: TipoColumna;
  valor: (d: DiaConsolidado) => number | null | undefined;
  /** false = el total no tiene sentido (codificación), se muestra «N/A» como en el Excel. */
  sumar: boolean;
}

const tipoParada = (codigo: (typeof TIPOS_PARADA)[number]['codigo']) => (d: DiaConsolidado) => d.indicadores.paradasPorTipo[codigo];

const CONCEPTOS_CIERRE: Concepto[] = [
  { titulo: '# CODIFICACION INICIAL DE PESAJE', tipo: 'codigo', valor: (d) => d.cierre?.codInicial, sumar: false },
  { titulo: '# CODIFICACION FINAL DE PESAJE', tipo: 'codigo', valor: (d) => d.cierre?.codFinal, sumar: false },
  { titulo: 'A. PESADOS DE FICHO (NOCHE)', tipo: 'entero', valor: (d) => d.cierre?.pesadosFicho, sumar: true },
  { titulo: 'A. PESADOS LLEGADOS DIA', tipo: 'entero', valor: (d) => v(d.indicadores.pesadosLlegados), sumar: true },
  { titulo: 'A. PESADOS EN PIE TOTAL', tipo: 'entero', valor: (d) => d.cierre?.pesadosTotal, sumar: true },
  { titulo: 'DINERO EN CAJA $', tipo: 'moneda', valor: (d) => d.cierre?.dineroCaja, sumar: true },
  { titulo: 'A.P.CON MAS DE 24 HR', tipo: 'entero', valor: (d) => d.cierre?.animalesMas24h, sumar: true },
  { titulo: 'A.P.CON MAS DE 48 HR', tipo: 'entero', valor: (d) => d.cierre?.animalesMas48h, sumar: true },
  { titulo: 'CAMBIOS DE PESOS', tipo: 'entero', valor: (d) => d.cierre?.cambiosPesos, sumar: true },
  { titulo: 'ANIMALES PESADOS AUTORIZADOS', tipo: 'entero', valor: (d) => d.cierre?.pesadosAutorizados, sumar: true },
  { titulo: 'TOTAL BENEFICIO ACUMULADO', tipo: 'entero', valor: (d) => d.cierre?.totalBeneficio, sumar: true },
  { titulo: 'TIEMPO DE VERIF O CALIBRACION', tipo: 'entero', valor: (d) => d.cierre?.minutosCalibracion, sumar: true },
  { titulo: 'PARADAS DE PESAJE POR MTO', tipo: 'entero', valor: tipoParada('MANTENIMIENTO'), sumar: true },
  { titulo: 'PARADAS DE PESAJE POR CORRALES', tipo: 'entero', valor: tipoParada('CORRALES'), sumar: true },
  { titulo: 'PARADAS DE PESAJE ANIM EMERG', tipo: 'entero', valor: tipoParada('EMERGENCIA'), sumar: true },
  { titulo: 'PARADAS DE BENEFICIO', tipo: 'entero', valor: tipoParada('BENEFICIO'), sumar: true },
  { titulo: 'PARADAS POR OTROS MOTIVOS', tipo: 'entero', valor: tipoParada('OTROS'), sumar: true },
];

function seccionActividades(p: Periodo, fechas: string[], titulo = 'ACTIVIDADES'): Seccion {
  const porFecha = new Map(p.dias.map((d) => [d.fecha, d]));
  return {
    titulo,
    columnasFijas: 2,
    columnas: [col('ACTIVIDADES', 'texto', 34), col('TOTAL', 'entero', 12), ...fechas.map((f) => col(diaMes(f), 'entero', 10))],
    filas: [
      ['ESTADO DEL CIERRE', null, ...fechas.map((f) => estadoTexto(porFecha.get(f)))],
      ...CONCEPTOS_CIERRE.map((c) => {
        const valores = fechas.map((f) => {
          const d = porFecha.get(f);
          return d ? (c.valor(d) ?? null) : null;
        });
        return [c.titulo, c.sumar ? conTipo(suma(valores), c.tipo) : 'N/A', ...valores.map((x) => conTipo(x, c.tipo))];
      }),
    ],
    nota: '«—» = sin registro (no equivale a cero). La codificación no se totaliza.',
  };
}

const textoPeso = (p: PesoMedido): Celda => (p.estado === 'VALOR' ? p.valor : p.estado === 'PENDIENTE' ? 'PENDIENTE' : p.estado);

function seccionesDetalleDia(d: DatosDia, dia: DiaConsolidado, p: Periodo): Seccion[] {
  const j = d.jornada;
  const secciones: Seccion[] = [
    {
      titulo: 'DATOS DEL CIERRE',
      columnas: [col('CAMPO', 'texto', 34), col('VALOR', 'texto', 60)],
      filas: [
        ['Estado', estadoTexto(dia)],
        ['Confirmado por', j.cerradoPor ?? '—'],
        ['Confirmado en', j.cerradoEn ?? '—'],
        ...(j.justificacionCierre ? [['Justificación de inconsistencias', j.justificacionCierre] as Celda[]] : []),
        ...(j.observaciones ? [['Observaciones', j.observaciones] as Celda[]] : []),
        ...(j.origen ? [['Origen', `Importado de ${j.origen.archivo} (hojas: ${j.origen.hojas.join(', ')})`] as Celda[]] : []),
      ],
    },
  ];
  const apartados = [...d.apartados].sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''));
  secciones.push({
    titulo: 'COMPORTAMIENTO APARTADO CORRALES',
    columnas: [col('#'), col('HORA', 'texto'), col('CALIENTE'), col('CAVA'), col('TOTAL'), col('OBSERVACIÓN', 'texto', 30)],
    filas: apartados.map((a, i) => [i + 1, a.hora, a.caliente, a.cava, a.total, a.observacion]),
    totales: ['TOTAL', null, suma(apartados.map((a) => a.caliente)), suma(apartados.map((a) => a.cava)), suma(apartados.map((a) => a.total)), null],
  });
  const tiempos = new Map(d.tiempos.map((t) => [t.franjaId, t]));
  const franjas = dia.indicadores.franjas;
  secciones.push({
    titulo: 'CONTROL DE TIEMPOS OPERATIVOS',
    columnas: [
      col('#'),
      col('HORA', 'texto', 12),
      col('# ANIMALES DIA'),
      col('# ANIMALES PESADOS'),
      col('CUMP %', 'porcentaje'),
      col('MINUTOS DE PESAJE'),
      col('MINUTOS DE NO PESAJE'),
      col('TOTAL MINUTOS'),
      col('OBS', 'texto', 30),
    ],
    filas: franjas.map((f, i) => {
      const t = tiempos.get(f.franjaId);
      return [i + 1, f.etiqueta, t?.animalesDia ?? null, f.animalesPesados, f.cumplimientoPct, f.minutosPesaje, f.minutosNoPesaje, f.minutosTotal, t?.observaciones ?? null];
    }),
    totales: [
      'TOTAL',
      null,
      suma(d.tiempos.map((t) => t.animalesDia)),
      v(dia.indicadores.animalesPesadosFranjas),
      v(dia.indicadores.cumplimientoPct),
      v(dia.indicadores.minutosPesaje),
      v(dia.indicadores.minutosNoPesaje),
      v(dia.indicadores.minutosOperativos),
      null,
    ],
  });
  secciones.push(seccionListaParadas([d], p, 'PARADAS'));
  secciones.push(seccionListaNovedades(d.novedades.map((n) => ({ ...n, fecha: j.fecha }))));
  secciones.push(seccionIndicadoresDia(dia));
  return secciones;
}

function seccionIndicadoresDia(d: DiaConsolidado): Seccion {
  const i = d.indicadores;
  return {
    titulo: 'INDICADORES DEL DÍA',
    columnas: [col('INDICADOR', 'texto', 34), col('VALOR', 'decimal', 14), col('NOTA', 'texto', 50)],
    filas: (
      [
        ['Animales pesados (franjas)', i.animalesPesadosFranjas, 'entero'],
        ['Animales apartados', i.animalesApartados, 'entero'],
        ['Tiempo total operativo (min)', i.minutosOperativos, 'entero'],
        ['Animal pesado por minuto', i.animalesPorMinuto, 'decimal'],
        ['Velocidad de pesaje por hora', i.velocidadHora, 'decimal'],
        ['Operatividad', i.operatividadPct, 'porcentaje'],
        ['Cumplimiento', i.cumplimientoPct, 'porcentaje'],
        ['Minutos de paradas', i.minutosParadas, 'entero'],
      ] as const
    ).map(([t, ind, tipo]) => [t, conTipo(v(ind), tipo), ind.estado === 'CALCULADO' ? null : (ind.nota ?? 'Pendiente')]),
  };
}

function cierreDiario(p: Periodo, c: ConsolidadoPeriodo, desde: string, hasta: string): Seccion[] {
  const secciones = [seccionActividades(p, fechasColumnas(p, desde, hasta))];
  if (desde === hasta) {
    const d = p.datos[0];
    const dia = p.dias[0];
    if (d && dia) secciones.push(...seccionesDetalleDia(d, dia, p));
  }
  if (c.inconsistencias.length) secciones.push(seccionInconsistencias(c));
  return secciones;
}

// ---------------------------------------------------------------- Consolidado mensual
function mesesDe(desde: string, hasta: string) {
  const meses: { mes: string; desde: string; hasta: string }[] = [];
  for (const f of diasEntre(desde, hasta)) {
    const m = f.slice(0, 7);
    const ultimo = meses[meses.length - 1];
    if (ultimo?.mes === m) ultimo.hasta = f;
    else meses.push({ mes: m, desde: f, hasta: f });
  }
  return meses;
}

function consolidadoMensual(p: Periodo, c: ConsolidadoPeriodo, desde: string, hasta: string): Seccion[] {
  const meses = mesesDe(desde, hasta).map((m) => ({
    ...m,
    c: consolidarPeriodo(m.desde, m.hasta, p.dias.filter((d) => d.fecha >= m.desde && d.fecha <= m.hasta), p.config, p.hoy),
  }));
  const filas: [string, TipoColumna, (x: ConsolidadoPeriodo) => number | null][] = [
    ['DÍAS CON REGISTRO', 'entero', (x) => x.diasConRegistro],
    ['DÍAS CONFIRMADOS', 'entero', (x) => x.diasCerrados],
    ['A. PESADOS DE FICHO (NOCHE)', 'entero', (x) => x.totales.pesadosFicho],
    ['A. PESADOS LLEGADOS DIA', 'entero', (x) => x.totales.pesadosLlegados],
    ['A. PESADOS EN PIE TOTAL', 'entero', (x) => x.totales.animalesPesados],
    ['DINERO EN CAJA $', 'moneda', (x) => x.totales.dineroCaja],
    ['A.P.CON MAS DE 24 HR', 'entero', (x) => x.totales.animalesMas24h],
    ['A.P.CON MAS DE 48 HR', 'entero', (x) => x.totales.animalesMas48h],
    ['CAMBIOS DE PESOS', 'entero', (x) => x.totales.cambiosPesos],
    ['ANIMALES PESADOS AUTORIZADOS', 'entero', (x) => x.totales.pesadosAutorizados],
    ['TOTAL BENEFICIO ACUMULADO', 'entero', (x) => x.totales.totalBeneficio],
    ['TIEMPO DE VERIF O CALIBRACION', 'entero', (x) => x.totales.minutosCalibracion],
    ...TIPOS_PARADA.map(
      (t) => [`PARADAS ${t.nombre.toUpperCase()} (MIN)`, 'entero', (x: ConsolidadoPeriodo) => x.totales.paradasPorTipo[t.codigo]] as [string, TipoColumna, (x: ConsolidadoPeriodo) => number],
    ),
    ['TOTAL PARADAS (MIN)', 'entero', (x) => x.totales.minutosParadas],
    ['APARTADO CALIENTE', 'entero', (x) => x.totales.animalesCaliente],
    ['APARTADO CAVA', 'entero', (x) => x.totales.animalesCava],
    ['APARTADO TOTAL', 'entero', (x) => x.totales.animalesApartados],
    ['TIEMPOS PESAJE (MIN)', 'entero', (x) => x.totales.minutosPesaje],
    ['TIEMPOS NO PESAJE (MIN)', 'entero', (x) => x.totales.minutosNoPesaje],
    ['TIEMPO TOTAL OPERATIVO (MIN)', 'entero', (x) => x.totales.minutosOperativos],
    ['ANIMAL PESADO X MIN', 'decimal', (x) => v(x.animalesPorMinuto)],
    ['VELOCIDAD PESAJE X HR', 'decimal', (x) => v(x.velocidadHora)],
    ['OPERATIVIDAD', 'porcentaje', (x) => v(x.operatividadPct)],
    ['CUMPLIMIENTO', 'porcentaje', (x) => v(x.cumplimientoPct)],
    ['NOVEDADES DE BÁSCULA', 'entero', (x) => x.totales.novedades],
    ['NOVEDADES FUERA DE LÍMITE', 'entero', (x) => x.totales.novedadesFueraDeLimite],
  ];
  const secciones: Seccion[] = [
    {
      titulo: 'CONSOLIDADO POR MES',
      columnasFijas: 2,
      columnas: [col('CONCEPTO', 'texto', 34), col('TOTAL', 'entero', 14), ...meses.map((m) => col(nombreMes(m.mes), 'entero', 14))],
      filas: filas.map(([t, tipo, f]) => [t, conTipo(f(c), tipo), ...meses.map((m) => conTipo(f(m.c), tipo))]),
      nota: 'Los porcentajes del total se recalculan con los totales del periodo; no son un promedio de porcentajes.',
    },
  ];
  if (meses.length === 1) secciones.push(seccionActividades(p, diasEntre(desde, hasta), 'DETALLE DIARIO'));
  if (c.inconsistencias.length) secciones.push(seccionInconsistencias(c));
  return secciones;
}

// ---------------------------------------------------------------- Control de tiempos operativos (CTO / OP. CORRALES)
function tiemposOperativos(p: Periodo, c: ConsolidadoPeriodo, desde: string, hasta: string): Seccion[] {
  const fechas = fechasColumnas(p, desde, hasta);
  const porFecha = new Map(p.dias.map((d) => [d.fecha, d]));
  const variables: [number, string, string, TipoColumna, (i: DiaConsolidado['indicadores']) => number | null, number | null][] = [
    [1, 'ANIMALES PESADOS', 'UNIDAD', 'entero', (i) => v(i.animalesPesadosFranjas), c.totales.animalesPesadosFranjas],
    [2, 'TIEMPOS PESAJE', 'MINUTOS', 'entero', (i) => v(i.minutosPesaje), c.totales.minutosPesaje],
    [3, 'TIEMPOS NO PESAJE', 'MINUTOS', 'entero', (i) => v(i.minutosNoPesaje), c.totales.minutosNoPesaje],
    [4, 'TIEMPO TOTAL OPERATIVO', 'MINUTOS', 'entero', (i) => v(i.minutosOperativos), c.totales.minutosOperativos],
    [5, 'ANIMAL PESADO X MIN', 'UNIDAD', 'decimal', (i) => v(i.animalesPorMinuto), v(c.animalesPorMinuto)],
    [6, 'VELOCIDAD PESAJE X HR', 'UNIDAD', 'decimal', (i) => v(i.velocidadHora), v(c.velocidadHora)],
    [7, 'OPERATIVIDAD', '%', 'porcentaje', (i) => v(i.operatividadPct), v(c.operatividadPct)],
    [8, 'CUMPLIMIENTO', '%', 'porcentaje', (i) => v(i.cumplimientoPct), v(c.cumplimientoPct)],
  ];
  const detalle: Celda[][] = [];
  for (const d of p.datos) {
    const dia = porFecha.get(d.jornada.fecha)!;
    const tiempos = new Map(d.tiempos.map((t) => [t.franjaId, t]));
    for (const f of dia.indicadores.franjas) {
      if (f.estado === 'PENDIENTE') continue;
      const t = tiempos.get(f.franjaId);
      detalle.push([d.jornada.fecha, f.etiqueta, t?.animalesDia ?? null, f.animalesPesados, f.cumplimientoPct, f.minutosPesaje, f.minutosNoPesaje, f.minutosTotal, t?.observaciones ?? null]);
    }
  }
  return [
    {
      titulo: 'PESAJE CORRALES',
      columnasFijas: 4,
      columnas: [col('N°'), col('VARIABLES', 'texto', 26), col('UM', 'texto', 9), col('TOTAL', 'decimal', 11), ...fechas.map((f) => col(diaMes(f), 'decimal', 9))],
      filas: variables.map(([n, t, um, tipo, f, total]) => [
        n,
        t,
        um,
        conTipo(total, tipo),
        ...fechas.map((fe) => {
          const d = porFecha.get(fe);
          return conTipo(d ? f(d.indicadores) : null, tipo);
        }),
      ]),
    },
    {
      titulo: 'COMPORTAMIENTO POR FRANJA HORARIA',
      columnas: [col('HORA', 'texto', 12), col('DÍAS REGISTRADOS'), col('# ANIMALES PESADOS'), col('MINUTOS DE PESAJE'), col('MINUTOS DE NO PESAJE'), col('TOTAL MINUTOS'), col('VELOCIDAD X HR', 'decimal')],
      filas: c.porFranja.map((f) => [f.etiqueta, f.dias, f.animalesPesados, f.minutosPesaje, f.minutosNoPesaje, f.minutosPesaje + f.minutosNoPesaje, f.velocidadHora]),
      totales: ['TOTAL', null, c.totales.animalesPesadosFranjas, c.totales.minutosPesaje, c.totales.minutosNoPesaje, c.totales.minutosOperativos, v(c.velocidadHora)],
    },
    {
      titulo: 'DETALLE POR DÍA Y FRANJA',
      columnas: [
        col('FECHA', 'fecha'),
        col('HORA', 'texto', 12),
        col('# ANIMALES DIA'),
        col('# ANIMALES PESADOS'),
        col('CUMP %', 'porcentaje'),
        col('MINUTOS DE PESAJE'),
        col('MINUTOS DE NO PESAJE'),
        col('TOTAL MINUTOS'),
        col('OBS', 'texto', 30),
      ],
      filas: detalle,
    },
  ];
}

// ---------------------------------------------------------------- Apartado de corrales
function apartadoCorrales(p: Periodo): Seccion[] {
  const filas: Celda[][] = [];
  const resumen: Celda[][] = [];
  let n = 0;
  for (const d of p.datos) {
    const lista = [...d.apartados].sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''));
    if (!lista.length) continue;
    for (const a of lista) filas.push([++n, d.jornada.fecha, a.hora, a.caliente, a.cava, a.total, a.observacion]);
    resumen.push([d.jornada.fecha, lista.length, suma(lista.map((a) => a.caliente)), suma(lista.map((a) => a.cava)), suma(lista.map((a) => a.total))]);
  }
  const tot = (i: number) => suma(resumen.map((r) => r[i] as number));
  return [
    {
      titulo: 'COMPORTAMIENTO APARTADO CORRALES',
      columnas: [col('#'), col('FECHA', 'fecha'), col('HORA', 'texto'), col('CALIENTE'), col('CAVA'), col('TOTAL'), col('OBSERVACIÓN', 'texto', 34)],
      filas,
      totales: ['TOTAL', null, null, tot(2), tot(3), tot(4), null],
    },
    {
      titulo: 'RESUMEN POR DÍA',
      columnas: [col('FECHA', 'fecha'), col('REGISTROS'), col('CALIENTE'), col('CAVA'), col('TOTAL')],
      filas: resumen,
      totales: ['TOTAL', tot(1), tot(2), tot(3), tot(4)],
    },
  ];
}

// ---------------------------------------------------------------- Indicadores operativos
function seccionInconsistencias(c: ConsolidadoPeriodo): Seccion {
  return {
    titulo: 'INCONSISTENCIAS Y DÍAS POR ATENDER',
    columnas: [col('#'), col('DETALLE', 'texto', 110)],
    filas: c.inconsistencias.map((x, i) => [i + 1, x.mensaje]),
  };
}

function indicadoresOperativos(p: Periodo, c: ConsolidadoPeriodo): Seccion[] {
  return [
    {
      titulo: 'INDICADORES POR DÍA',
      columnas: [
        col('FECHA', 'fecha'),
        col('ESTADO', 'texto', 12),
        col('A. PESADOS EN PIE'),
        col('ANIMALES PESADOS (FRANJAS)'),
        col('TIEMPO OPERATIVO (MIN)'),
        col('ANIMAL PESADO X MIN', 'decimal'),
        col('VELOCIDAD X HR', 'decimal'),
        col('OPERATIVIDAD', 'porcentaje'),
        col('CUMPLIMIENTO', 'porcentaje'),
        col('PARADAS (MIN)'),
        col('NOVEDADES FUERA DE LÍMITE'),
        col('INCONSISTENCIAS'),
      ],
      filas: p.dias.map((d) => {
        const i = d.indicadores;
        return [
          d.fecha,
          estadoTexto(d),
          d.cierre?.pesadosTotal ?? null,
          v(i.animalesPesadosFranjas),
          v(i.minutosOperativos),
          v(i.animalesPorMinuto),
          v(i.velocidadHora),
          v(i.operatividadPct),
          v(i.cumplimientoPct),
          v(i.minutosParadas),
          i.novedades.fueraDeLimite,
          i.inconsistencias.length,
        ];
      }),
      totales: [
        'PERIODO',
        null,
        c.totales.animalesPesados,
        c.totales.animalesPesadosFranjas,
        c.totales.minutosOperativos,
        v(c.animalesPorMinuto),
        v(c.velocidadHora),
        v(c.operatividadPct),
        v(c.cumplimientoPct),
        c.totales.minutosParadas,
        c.totales.novedadesFueraDeLimite,
        null,
      ],
    },
    {
      titulo: 'METAS Y FÓRMULAS APLICADAS',
      columnas: [col('PARÁMETRO', 'texto', 46), col('VALOR', 'texto', 60)],
      filas: PARAMETROS.map((par) => {
        const valor = c.configuracion[par.clave];
        return [par.etiqueta, valor === null ? 'Sin definir' : par.tipo === 'opcion' ? etiquetaOpcion(par.clave, valor) : `${valor} ${par.unidad ?? ''}`.trim()];
      }),
    },
    ...(c.inconsistencias.length ? [seccionInconsistencias(c)] : []),
  ];
}

// ---------------------------------------------------------------- Novedades de báscula
type NovedadConFecha = DatosDia['novedades'][number] & { fecha: string };

function seccionListaNovedades(novedades: NovedadConFecha[]): Seccion {
  return {
    titulo: 'SEGUIMIENTO A PESAJE BASCULAS CORRALES',
    columnas: [
      col('#'),
      col('FECHA', 'fecha'),
      col('PROPIETARIO', 'texto', 26),
      col('CUARENTENA', 'texto'),
      col('PESO CAMIONERO'),
      col('PESO CBF'),
      col('REPESAJE'),
      col('DIF KG'),
      col('# ANIMALES'),
      col('PROM X BOVINO', 'decimal'),
      col('OBSERVACIONES', 'texto', 30),
    ],
    filas: novedades.map((n, i) => [
      i + 1,
      n.fecha,
      n.propietario,
      n.cuarentena ?? 'PENDIENTE',
      textoPeso(n.camionero),
      textoPeso(n.cbf),
      textoPeso(n.repesaje),
      n.calculo.diferenciaKg,
      n.numAnimales,
      n.calculo.promedioPorBovino,
      [n.observaciones, n.calculo.fueraDeLimite ? 'FUERA DE LÍMITE' : null].filter(Boolean).join(' · ') || null,
    ]),
    totales: ['TOTAL', null, null, null, null, null, null, suma(novedades.map((n) => n.calculo.diferenciaKg)), suma(novedades.map((n) => n.numAnimales)), null, null],
    nota: 'ND = no disponible; NO = no se realizó; PENDIENTE = falta registrar. Ninguno se toma como cero.',
  };
}

async function novedadesBascula(desde: string, hasta: string): Promise<Seccion[]> {
  const s = await seguimientoNovedades({ desde, hasta });
  const r = s.resumen;
  return [
    seccionListaNovedades(s.registros),
    {
      titulo: 'RESUMEN',
      columnas: [col('CONCEPTO', 'texto', 40), col('VALOR', 'decimal', 16)],
      filas: [
        ['Registros', conTipo(r.registros, 'entero')],
        ['Animales', conTipo(r.animales, 'entero')],
        ['Con diferencia calculada', conTipo(r.calculadas, 'entero')],
        ['Pendientes de peso de comparación', conTipo(r.pendientes, 'entero')],
        ['Sin comparación posible (ND / NO)', conTipo(r.sinComparacion, 'entero')],
        ['Fuera de límite', conTipo(r.fueraDeLimite, 'entero')],
        ['Diferencia total (kg)', conTipo(r.diferenciaKgTotal, 'entero')],
        ['Promedio por bovino (kg)', conTipo(r.promedioPorBovino, 'decimal')],
      ],
    },
  ];
}

// ---------------------------------------------------------------- Paradas
function seccionListaParadas(datos: DatosDia[], _p: Periodo, titulo = 'CONTROL DE PARADAS'): Seccion {
  const nombre = new Map<string, string>(TIPOS_PARADA.map((t) => [t.codigo, t.nombre]));
  const filas: Celda[][] = [];
  for (const d of datos) {
    for (const x of [...d.paradas].sort((a, b) => (a.horaInicio ?? '').localeCompare(b.horaInicio ?? ''))) {
      filas.push([filas.length + 1, d.jornada.fecha, nombre.get(x.tipo) ?? x.tipo, x.motivo, x.horaInicio, x.duracionMin, x.observaciones]);
    }
  }
  return {
    titulo,
    columnas: [col('#'), col('FECHA', 'fecha'), col('TIPO', 'texto', 20), col('MOTIVO', 'texto', 34), col('HORA INICIO', 'texto'), col('DURACIÓN (MIN)'), col('OBSERVACIONES', 'texto', 30)],
    filas,
    totales: ['TOTAL', null, null, null, null, suma(filas.map((f) => f[5] as number)), null],
  };
}

function seccionParadasPorTipo(c: ConsolidadoPeriodo, veces: Map<string, number>): Seccion {
  const total = c.totales.minutosParadas;
  return {
    titulo: 'RESUMEN POR TIPO',
    columnas: [col('TIPO', 'texto', 26), col('VECES'), col('MINUTOS'), col('% DEL TOTAL', 'porcentaje')],
    filas: TIPOS_PARADA.map((t) => [t.nombre, veces.get(t.codigo) ?? 0, c.totales.paradasPorTipo[t.codigo], total > 0 ? (c.totales.paradasPorTipo[t.codigo] / total) * 100 : null]),
    totales: ['TOTAL', suma([...veces.values()]) ?? 0, total, total > 0 ? 100 : null],
  };
}

function paradas(p: Periodo, c: ConsolidadoPeriodo): Seccion[] {
  const motivos = motivosParada(p.datos);
  const veces = new Map<string, number>();
  for (const m of motivos) veces.set(m.tipo, (veces.get(m.tipo) ?? 0) + m.veces);
  const nombre = new Map<string, string>(TIPOS_PARADA.map((t) => [t.codigo, t.nombre]));
  return [
    seccionListaParadas(p.datos, p),
    seccionParadasPorTipo(c, veces),
    {
      titulo: 'RESUMEN POR MOTIVO',
      columnas: [col('TIPO', 'texto', 22), col('MOTIVO', 'texto', 40), col('VECES'), col('MINUTOS')],
      filas: motivos.map((m) => [nombre.get(m.tipo) ?? m.tipo, m.motivo, m.veces, m.minutos]),
    },
  ];
}

// ---------------------------------------------------------------- Informe general
function informeGeneral(p: Periodo, c: ConsolidadoPeriodo, desde: string, hasta: string): Seccion[] {
  const t = c.totales;
  const motivos = motivosParada(p.datos);
  const veces = new Map<string, number>();
  for (const m of motivos) veces.set(m.tipo, (veces.get(m.tipo) ?? 0) + m.veces);
  const fila = (concepto: string, valor: number | null, tipo: TipoColumna = 'entero'): Celda[] => [concepto, conTipo(valor, tipo)];
  const secciones: Seccion[] = [
    {
      titulo: 'RESUMEN DEL PERIODO',
      columnas: [col('CONCEPTO', 'texto', 44), col('VALOR', 'decimal', 18)],
      filas: [
        fila('Días del periodo', c.diasDelPeriodo),
        fila('Días con registro', c.diasConRegistro),
        fila('Días confirmados', c.diasCerrados),
        fila('Días en proceso', c.diasAbiertos.length),
        fila('Días sin registro', c.diasSinRegistro.length),
        fila('A. pesados en pie total', t.animalesPesados),
        fila('A. pesados de ficho (noche)', t.pesadosFicho),
        fila('A. pesados llegados día', t.pesadosLlegados),
        fila('Total beneficio acumulado', t.totalBeneficio),
        fila('Dinero en caja', t.dineroCaja, 'moneda'),
        fila('Animales con más de 24 h', t.animalesMas24h),
        fila('Animales con más de 48 h', t.animalesMas48h),
        fila('Animales apartados (caliente + cava)', t.animalesApartados),
        fila('Tiempos de pesaje (min)', t.minutosPesaje),
        fila('Tiempos de no pesaje (min)', t.minutosNoPesaje),
        fila('Tiempo total operativo (min)', t.minutosOperativos),
        fila('Animal pesado por minuto', v(c.animalesPorMinuto), 'decimal'),
        fila('Velocidad de pesaje por hora', v(c.velocidadHora), 'decimal'),
        fila('Operatividad', v(c.operatividadPct), 'porcentaje'),
        fila('Cumplimiento', v(c.cumplimientoPct), 'porcentaje'),
        fila('Paradas (min)', t.minutosParadas),
        fila('Novedades de báscula', t.novedades),
        fila('Novedades fuera de límite', t.novedadesFueraDeLimite),
        fila('Diferencia total en novedades (kg)', t.diferenciaKgNovedades),
      ],
    },
  ];
  const meses = mesesDe(desde, hasta);
  if (meses.length > 1) secciones.push(consolidadoMensual(p, c, desde, hasta)[0]!);
  secciones.push(seccionParadasPorTipo(c, veces));
  secciones.push({
    titulo: 'COMPORTAMIENTO POR FRANJA HORARIA',
    columnas: [col('HORA', 'texto', 12), col('# ANIMALES PESADOS'), col('MINUTOS DE PESAJE'), col('MINUTOS DE NO PESAJE'), col('VELOCIDAD X HR', 'decimal')],
    filas: c.porFranja.map((f) => [f.etiqueta, f.animalesPesados, f.minutosPesaje, f.minutosNoPesaje, f.velocidadHora]),
  });
  const porAtender: Celda[][] = [
    ...c.diasSinRegistro.map((f) => [f, 'Sin registro'] as Celda[]),
    ...c.diasAbiertos.map((f) => [f, 'En proceso (sin confirmar)'] as Celda[]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  secciones.push({ titulo: 'DÍAS POR ATENDER', columnas: [col('FECHA', 'fecha'), col('SITUACIÓN', 'texto', 40)], filas: porAtender });
  if (c.inconsistencias.length) secciones.push(seccionInconsistencias(c));
  return secciones;
}

// ---------------------------------------------------------------- Entrada
export async function construirReporte(tipo: TipoReporte, desde: string, hasta: string): Promise<Reporte> {
  const p = await cargarPeriodo(desde, hasta);
  const c = consolidarPeriodo(desde, hasta, p.dias, p.config, p.hoy);
  const titulo = TIPOS_REPORTE.find((t) => t.codigo === tipo)!.nombre;
  const periodo = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
  const constructores: Record<TipoReporte, () => Seccion[] | Promise<Seccion[]>> = {
    'cierre-diario': () => cierreDiario(p, c, desde, hasta),
    'consolidado-mensual': () => consolidadoMensual(p, c, desde, hasta),
    'tiempos-operativos': () => tiemposOperativos(p, c, desde, hasta),
    'apartado-corrales': () => apartadoCorrales(p),
    indicadores: () => indicadoresOperativos(p, c),
    'novedades-bascula': () => novedadesBascula(desde, hasta),
    paradas: () => paradas(p, c),
    'informe-general': () => informeGeneral(p, c, desde, hasta),
  };
  return { titulo, periodo, avisos: avisos(c), secciones: await constructores[tipo]() };
}
