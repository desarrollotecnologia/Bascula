import {
  novedadSchema,
  type CierreDiario,
  etiquetaCampo as etiquetaCampoAuditado,
  type ConflictoHojas,
  type EstadoPeso,
  type HojaAnalizada,
  type NovedadEntrada,
  type ParadaEntrada,
  type ProblemaImportacion,
  type TiempoFranjaEntrada,
  type TipoParada,
} from '@corrales/shared';
import { fechaDe, type HojaLeida, letraColumna, normalizar, ref, type Valor } from './lector';

/**
 * Lectura del Excel histórico «CIERRE DIARIO OPERACION BASCULA CORRALES». Las hojas se reconocen por su
 * contenido (encabezados), no por su nombre, porque los nombres cambian de un mes a otro.
 */

export type CampoCierre = Exclude<keyof CierreDiario, 'observaciones'>;

export interface CierreImportado {
  valores: Partial<Record<CampoCierre, number | null>>;
  camposNoDisponibles: CampoCierre[];
  hoja: string;
  referencia: string;
}

export interface DiaImportado {
  fecha: string;
  cierre: CierreImportado | null;
  tiempos: { filas: TiempoFranjaEntrada[]; hoja: string; referencia: string } | null;
  paradas: { items: ParadaEntrada[]; hoja: string; referencia: string } | null;
  novedades: { items: NovedadEntrada[]; hoja: string; filas: number[] } | null;
  hojas: Set<string>;
  errores: string[];
}

export interface ResultadoLectura {
  hojas: HojaAnalizada[];
  dias: Map<string, DiaImportado>;
  problemas: ProblemaImportacion[];
  conflictos: ConflictoHojas[];
}

export interface OpcionesLectura {
  hoy: string;
  totalFranjas: number;
  /** Hojas que el usuario decidió no importar. */
  excluidas?: string[];
  /** Hoja elegida por el usuario para cada grupo de conflicto (clave de ConflictoHojas), o 'NINGUNA'. */
  elecciones?: Record<string, string>;
}

type Modulo = 'cierre' | 'tiempos';

interface Candidato {
  modulo: Modulo;
  fecha: string;
  hoja: string;
  cierre?: CierreImportado;
  paradas?: ParadaEntrada[];
  tiempos?: { filas: TiempoFranjaEntrada[]; referencia: string };
  errores: string[];
}

export const MOTIVO_PARADA_IMPORTADA = 'Registro histórico del Excel (sin detalle de motivo)';

// ---------------------------------------------------------------- Conversión de valores
type Lectura<T> = { ok: true; valor: T } | { ok: false; mensaje: string };

function numero(v: Valor): Lectura<number | null> {
  if (v === null) return { ok: true, valor: null };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, valor: v } : { ok: false, mensaje: 'valor no numérico' };
  if (typeof v === 'string') {
    const t = v.trim().replace(/\s/g, '');
    if (/^-?\d+([.,]\d+)?$/.test(t)) return { ok: true, valor: Number(t.replace(',', '.')) };
    return { ok: false, mensaje: `texto «${v.slice(0, 30)}» donde se esperaba un número` };
  }
  return { ok: false, mensaje: 'fecha donde se esperaba un número' };
}

function entero(v: Valor, max: number): Lectura<number | null> {
  const n = numero(v);
  if (!n.ok || n.valor === null) return n;
  if (n.valor < 0) return { ok: false, mensaje: `valor negativo (${n.valor})` };
  const redondeado = Math.round(n.valor);
  if (Math.abs(n.valor - redondeado) > 1e-6) return { ok: false, mensaje: `valor con decimales (${n.valor}) donde se esperaba un entero` };
  if (redondeado > max) return { ok: false, mensaje: `valor fuera de rango (${redondeado})` };
  return { ok: true, valor: redondeado };
}

// ---------------------------------------------------------------- Cierre diario (CD 2025, CDOBC / INDICADORES 2026)
interface ConceptoExcel {
  coincide: (etiqueta: string) => boolean;
  campo?: CampoCierre;
  parada?: TipoParada;
  llegados?: true;
  max: number;
}

const CONCEPTOS: ConceptoExcel[] = [
  { coincide: (e) => e.includes('CODIFICACION INICIAL'), campo: 'codInicial', max: 99_999_999 },
  { coincide: (e) => e.includes('CODIFICACION FINAL'), campo: 'codFinal', max: 99_999_999 },
  { coincide: (e) => e.includes('PESADOS DE FICHO'), campo: 'pesadosFicho', max: 1_000_000 },
  { coincide: (e) => e.includes('PESADOS LLEGADOS'), llegados: true, max: 1_000_000 },
  { coincide: (e) => e.includes('PESADOS EN PIE'), campo: 'pesadosTotal', max: 1_000_000 },
  { coincide: (e) => e.includes('DINERO EN CAJA'), campo: 'dineroCaja', max: 1_000_000_000_000 },
  { coincide: (e) => /MAS DE 24/.test(e), campo: 'animalesMas24h', max: 1_000_000 },
  { coincide: (e) => /MAS DE 48/.test(e), campo: 'animalesMas48h', max: 1_000_000 },
  { coincide: (e) => e.includes('CAMBIOS DE PESO'), campo: 'cambiosPesos', max: 1_000_000 },
  { coincide: (e) => e.includes('PESADOS AUTORIZADOS'), campo: 'pesadosAutorizados', max: 1_000_000 },
  { coincide: (e) => e.includes('TOTAL BENEFICIO'), campo: 'totalBeneficio', max: 1_000_000 },
  { coincide: (e) => e.includes('CALIBRACION'), campo: 'minutosCalibracion', max: 1440 },
  { coincide: (e) => e.includes('PARADA') && e.includes('MTO'), parada: 'MANTENIMIENTO', max: 1440 },
  { coincide: (e) => e.includes('PARADA') && e.includes('CORRALES'), parada: 'CORRALES', max: 1440 },
  { coincide: (e) => e.includes('PARADA') && e.includes('EMERG'), parada: 'EMERGENCIA', max: 1440 },
  { coincide: (e) => e.includes('PARADAS DE BENEFICIO'), parada: 'BENEFICIO', max: 1440 },
  { coincide: (e) => e.includes('PARADA') && e.includes('OTROS'), parada: 'OTROS', max: 1440 },
];

const CAMPOS_CIERRE: CampoCierre[] = [
  'codInicial',
  'codFinal',
  'pesadosFicho',
  'pesadosTotal',
  'dineroCaja',
  'animalesMas24h',
  'animalesMas48h',
  'pesadosAutorizados',
  'totalBeneficio',
  'cambiosPesos',
  'minutosCalibracion',
];

function buscar(h: HojaLeida, filas: [number, number], cols: [number, number], pred: (texto: string, v: Valor) => boolean) {
  for (let r = filas[0]; r <= Math.min(filas[1], h.filas); r++) {
    for (let c = cols[0]; c <= Math.min(cols[1], Math.max(h.columnas, cols[0])); c++) {
      const v = h.celda(r, c).valor;
      if (pred(normalizar(v), v)) return { r, c };
    }
  }
  return null;
}

interface Contexto {
  hoy: string;
  problemas: ProblemaImportacion[];
  dias: Map<string, DiaImportado>;
  candidatos: Candidato[];
}

const problema = (ctx: Contexto, nivel: ProblemaImportacion['nivel'], hoja: string | null, celda: string | null, fecha: string | null, mensaje: string) =>
  ctx.problemas.push({ nivel, hoja, celda, fecha, mensaje });

function diaDe(ctx: Contexto, fecha: string): DiaImportado {
  let d = ctx.dias.get(fecha);
  if (!d) ctx.dias.set(fecha, (d = { fecha, cierre: null, tiempos: null, paradas: null, novedades: null, hojas: new Set(), errores: [] }));
  return d;
}

function leerCierre(h: HojaLeida, ctx: Contexto): HojaAnalizada | null {
  const inicio = buscar(h, [1, 150], [1, 10], (t) => t.includes('CODIFICACION INICIAL'));
  if (!inicio) return null;
  const cEtiqueta = inicio.c;

  // Filas de conceptos: desde la codificación inicial hasta que se acaben las etiquetas.
  const filas: { r: number; concepto: ConceptoExcel }[] = [];
  let vacias = 0;
  for (let r = inicio.r; r <= inicio.r + 30 && vacias < 3; r++) {
    const etiqueta = normalizar(h.celda(r, cEtiqueta).valor);
    if (!etiqueta) {
      vacias++;
      continue;
    }
    vacias = 0;
    const concepto = CONCEPTOS.find((k) => k.coincide(etiqueta));
    if (concepto) filas.push({ r, concepto });
  }

  // Fila de fechas: la de «ACTIVIDADES» (encima de los conceptos), con fechas a la derecha de «TOTAL».
  let rFechas = inicio.r - 1;
  for (let r = inicio.r - 1; r >= Math.max(1, inicio.r - 4); r--) {
    if (normalizar(h.celda(r, cEtiqueta).valor) === 'ACTIVIDADES') rFechas = r;
  }
  const total = buscar(h, [rFechas, rFechas], [cEtiqueta + 1, cEtiqueta + 10], (t) => t === 'TOTAL');
  const desde = (total?.c ?? cEtiqueta + 4) + 1;
  const columnas: { c: number; fecha: string }[] = [];
  const vistas = new Set<string>();
  for (let c = desde; c <= h.columnas; c++) {
    const celda = h.celda(rFechas, c);
    const fecha = fechaDe(celda.valor);
    if (!fecha) {
      if (celda.valor !== null) problema(ctx, 'ADVERTENCIA', h.nombre, ref(rFechas, c), null, `Encabezado de día no reconocido como fecha: «${String(celda.valor).slice(0, 30)}». La columna no se importa.`);
      continue;
    }
    if (vistas.has(fecha)) {
      problema(ctx, 'ERROR', h.nombre, ref(rFechas, c), fecha, `La fecha ${fecha} aparece dos veces en la hoja. Solo se toma la primera columna.`);
      continue;
    }
    vistas.add(fecha);
    columnas.push({ c, fecha });
  }

  const presentes = new Set(filas.map((f) => f.concepto.campo).filter(Boolean) as CampoCierre[]);
  const camposNoDisponibles = CAMPOS_CIERRE.filter((c) => !presentes.has(c));
  let diasConDatos = 0;
  let sinDatos = 0;

  for (const { c, fecha } of columnas) {
    const valores: Partial<Record<CampoCierre, number | null>> = {};
    const paradas: ParadaEntrada[] = [];
    let llegados: number | null = null;
    const errores: string[] = [];
    let hayDato = false;
    for (const { r, concepto } of filas) {
      const celda = h.celda(r, c);
      const lectura = celda.error ? ({ ok: false, mensaje: 'la celda tiene un error de fórmula' } as const) : entero(celda.valor, concepto.max);
      if (!lectura.ok) {
        const msg = `${String(h.celda(r, cEtiqueta).valor).trim()}: ${lectura.mensaje}.`;
        errores.push(`${h.nombre} ${ref(r, c)} — ${msg}`);
        problema(ctx, 'ERROR', h.nombre, ref(r, c), fecha, `${msg} El dato queda vacío y el día En proceso.`);
        if (concepto.campo) valores[concepto.campo] = null;
        continue;
      }
      const v = lectura.valor;
      if (v !== null && v !== 0) hayDato = true;
      if (concepto.campo) valores[concepto.campo] = v;
      else if (concepto.llegados) llegados = v;
      else if (concepto.parada && v) paradas.push({ tipo: concepto.parada, motivo: MOTIVO_PARADA_IMPORTADA, horaInicio: null, duracionMin: v, observaciones: null });
    }
    if (!hayDato && !errores.length) {
      sinDatos++;
      continue;
    }
    if (fecha > ctx.hoy) {
      problema(ctx, 'ERROR', h.nombre, ref(rFechas, c), fecha, `El día ${fecha} es posterior a hoy y tiene datos. No se importa.`);
      continue;
    }
    diasConDatos++;
    const t = valores.pesadosTotal ?? null;
    const f = valores.pesadosFicho ?? null;
    if (t !== null && f !== null && t < f) {
      const msg = `El total en pie (${t}) es menor que los pesados de ficho (${f}); ambos quedan vacíos para corregirlos en la plataforma.`;
      errores.push(`${h.nombre} columna ${letraColumna(c)} — ${msg}`);
      problema(ctx, 'ERROR', h.nombre, letraColumna(c), fecha, msg);
      valores.pesadosTotal = null;
      valores.pesadosFicho = null;
    } else if (t !== null && f !== null && llegados !== null && t !== f + llegados) {
      problema(ctx, 'ADVERTENCIA', h.nombre, letraColumna(c), fecha, `Pesados en pie (${t}) ≠ ficho (${f}) + llegados (${llegados}). Se importa el total en pie; los llegados se recalculan como total − ficho.`);
    } else if (t === null && f !== null && llegados !== null) {
      valores.pesadosTotal = f + llegados;
    }
    const primera = filas[0]?.r ?? inicio.r;
    const ultima = filas[filas.length - 1]?.r ?? inicio.r;
    const referencia = `${ref(primera, c)}:${ref(ultima, c)}`;
    ctx.candidatos.push({ modulo: 'cierre', fecha, hoja: h.nombre, cierre: { valores, camposNoDisponibles, hoja: h.nombre, referencia }, paradas, errores });
  }

  // La tabla «Comportamiento apartado corrales» de estas hojas no indica a qué día corresponde.
  const cab = buscar(h, [1, 12], [1, 10], (t) => t === 'CALIENTE');
  if (cab) {
    let registros = 0;
    for (let r = cab.r + 1; r < inicio.r - 2; r++) {
      const caliente = numero(h.celda(r, cab.c).valor);
      const cava = numero(h.celda(r, cab.c + 1).valor);
      if ((caliente.ok && caliente.valor) || (cava.ok && cava.valor)) registros++;
    }
    if (registros) {
      problema(ctx, 'INFO', h.nombre, `${ref(cab.r, cab.c - 2)}`, null, `La tabla de apartado de corrales tiene ${registros} registro(s) sin fecha: no se importan porque no se sabe a qué día corresponden.`);
    }
  }

  if (!diasConDatos) {
    return { nombre: h.nombre, tipo: 'PLANTILLA', dias: 0, registros: 0, descripcion: `Formato de cierre diario sin datos (${columnas.length} días en blanco o en cero).` };
  }
  const faltan = camposNoDisponibles.length ? ` No existía en este formato: ${camposNoDisponibles.map(etiquetaCampo).join(', ')}.` : '';
  return {
    nombre: h.nombre,
    tipo: 'CIERRE',
    dias: diasConDatos,
    registros: diasConDatos,
    descripcion: `${diasConDatos} día(s) con datos${sinDatos ? `; ${sinDatos} en blanco o en cero (no se importan)` : ''}.${faltan}`,
  };
}

export const etiquetaCampo = (c: string) => etiquetaCampoAuditado(c).toLowerCase();

// ---------------------------------------------------------------- Mismo día en varias hojas
/** Une dos registros del mismo dato: válido solo si no se contradicen (un valor vacío no contradice). */
function unir<T extends Record<string, unknown>>(a: T, b: T): T | null {
  const r: Record<string, unknown> = { ...a };
  for (const [k, vb] of Object.entries(b)) {
    const va = r[k];
    if (va === null || va === undefined) r[k] = vb;
    else if (vb !== null && vb !== undefined && va !== vb) return null;
  }
  return r as T;
}

function unirPorClave<T extends Record<string, unknown>>(a: T[], b: T[], clave: keyof T): T[] | null {
  const mapa = new Map(a.map((x) => [x[clave], x]));
  for (const x of b) {
    const previo = mapa.get(x[clave]);
    if (!previo) mapa.set(x[clave], x);
    else {
      const u = unir(previo, x);
      if (!u) return null;
      mapa.set(x[clave], u);
    }
  }
  return [...mapa.values()];
}

function unirCandidatos(a: Candidato, b: Candidato): Candidato | null {
  if (a.modulo === 'cierre') {
    const valores = unir(a.cierre!.valores, b.cierre!.valores);
    const paradas = unirPorClave(a.paradas ?? [], b.paradas ?? [], 'tipo');
    if (!valores || !paradas) return null;
    const disponibles = new Set([...CAMPOS_CIERRE.filter((c) => !a.cierre!.camposNoDisponibles.includes(c)), ...CAMPOS_CIERRE.filter((c) => !b.cierre!.camposNoDisponibles.includes(c))]);
    return {
      ...a,
      cierre: { ...a.cierre!, valores, camposNoDisponibles: CAMPOS_CIERRE.filter((c) => !disponibles.has(c)) },
      paradas,
      errores: [...a.errores, ...b.errores],
    };
  }
  const filas = unirPorClave(a.tiempos!.filas, b.tiempos!.filas, 'franjaId');
  if (!filas) return null;
  return { ...a, tiempos: { ...a.tiempos!, filas: filas.sort((x, y) => x.franjaId - y.franjaId) }, errores: [...a.errores, ...b.errores] };
}

const NOMBRE_MODULO: Record<Modulo, string> = { cierre: 'El cierre', tiempos: 'Los tiempos' };

function resolverCandidatos(ctx: Contexto, opciones: OpcionesLectura): ConflictoHojas[] {
  // Mes predominante de cada hoja, para proponer la hoja del mes cuando dos hojas se contradicen.
  const mesesPorHoja = new Map<string, Map<string, number>>();
  for (const c of ctx.candidatos) {
    const m = mesesPorHoja.get(c.hoja) ?? new Map<string, number>();
    m.set(c.fecha.slice(0, 7), (m.get(c.fecha.slice(0, 7)) ?? 0) + 1);
    mesesPorHoja.set(c.hoja, m);
  }
  const mesDe = (hoja: string) => [...(mesesPorHoja.get(hoja) ?? new Map<string, number>())].sort((x, y) => y[1] - x[1])[0]?.[0];

  const grupos = new Map<string, ConflictoHojas>();
  const porClave = new Map<string, Candidato[]>();
  for (const c of ctx.candidatos) {
    const k = `${c.modulo}|${c.fecha}`;
    porClave.set(k, [...(porClave.get(k) ?? []), c]);
  }

  for (const lista of porClave.values()) {
    let actual: Candidato | null = lista[0]!;
    const hojas = new Set([actual.hoja]);
    for (const otro of lista.slice(1)) {
      if (!actual) break;
      hojas.add(otro.hoja);
      const unido = unirCandidatos(actual, otro);
      if (unido) {
        problema(ctx, 'INFO', otro.hoja, null, otro.fecha, `${NOMBRE_MODULO[otro.modulo]} del ${otro.fecha} también está en «${actual.hoja}» sin contradicciones: se combinan.`);
        actual = unido;
        continue;
      }
      const previo: Candidato = actual;
      const par: string[] = [previo.hoja, otro.hoja].sort();
      const clave: string = `${otro.modulo}|${par.join('|')}`;
      const grupo: ConflictoHojas = grupos.get(clave) ?? { clave, modulo: otro.modulo, hojas: par, fechas: [], resolucion: null, criterio: null };
      grupo.fechas.push(otro.fecha);
      grupos.set(clave, grupo);
      const eleccion: string | undefined = opciones.elecciones?.[clave];
      const delMes: Candidato[] = [previo, otro].filter((c) => mesDe(c.hoja) === otro.fecha.slice(0, 7));
      if (eleccion === 'NINGUNA') {
        grupo.resolucion = 'NINGUNA';
        grupo.criterio = 'ELECCION';
        actual = null;
      } else if (eleccion && par.includes(eleccion)) {
        grupo.resolucion = eleccion;
        grupo.criterio = 'ELECCION';
        actual = previo.hoja === eleccion ? previo : otro;
      } else if (delMes.length === 1) {
        grupo.resolucion = delMes[0]!.hoja;
        grupo.criterio = 'MES';
        actual = delMes[0]!;
      } else {
        const msg = `${NOMBRE_MODULO[otro.modulo]} del ${otro.fecha} tiene valores distintos en «${par[0]}» y «${par[1]}». Elija en la vista previa qué hoja usar; mientras tanto no se importa.`;
        problema(ctx, 'ERROR', otro.hoja, null, otro.fecha, msg);
        diaDe(ctx, otro.fecha).errores.push(msg);
        actual = null;
      }
    }
    if (!actual) continue;
    const d = diaDe(ctx, actual.fecha);
    for (const h of hojas) d.hojas.add(h);
    d.errores.push(...actual.errores);
    if (actual.modulo === 'cierre') {
      d.cierre = actual.cierre!;
      if (actual.paradas?.length) d.paradas = { items: actual.paradas, hoja: actual.hoja, referencia: actual.cierre!.referencia };
    } else {
      d.tiempos = { filas: actual.tiempos!.filas, hoja: actual.hoja, referencia: actual.tiempos!.referencia };
    }
  }
  return [...grupos.values()];
}

// ---------------------------------------------------------------- Control de tiempos (TP / TPA / CTO / OP. CORRALES)
function leerTiempos(h: HojaLeida, ctx: Contexto, totalFranjas: number): HojaAnalizada | null {
  const cabeceras: { r: number; c: number }[] = [];
  for (let r = 1; r <= Math.min(h.filas, 200); r++) {
    for (let c = 1; c <= h.columnas; c++) {
      if (normalizar(h.celda(r, c).valor) === '# ANIMALES PESADOS') cabeceras.push({ r, c });
    }
  }
  if (!cabeceras.length) return null;

  let diasConDatos = 0;
  let franjasConDatos = 0;
  let sinDatos = 0;
  for (const { r, c } of cabeceras) {
    const cercana = (desde: number, hasta: number, texto: string) => {
      for (let x = desde; x <= hasta; x++) if (normalizar(h.celda(r, x).valor) === texto) return x;
      return null;
    };
    const cPesaje = cercana(c + 1, c + 3, 'MINUTOS DE PESAJE');
    const cNoPesaje = cercana(c + 1, c + 4, 'MINUTOS DE NO PESAJE');
    const cDia = cercana(c - 2, c - 1, '# ANIMALES DIA');
    const cObs = cercana(c + 1, c + 6, 'OBS');

    let fecha: string | null = null;
    let celdaFecha = '';
    for (let dr = 1; dr <= 3 && !fecha; dr++) {
      for (const dc of [0, 1, -1, 2, -2, 3]) {
        const f = fechaDe(h.celda(r - dr, c + dc).valor);
        if (f) {
          fecha = f;
          celdaFecha = ref(r - dr, c + dc);
          break;
        }
      }
    }

    // Filas de franjas hasta la fila «TOTAL» (en las primeras columnas de la hoja).
    let rTotal = r + 1;
    while (rTotal <= r + 17 && !buscar(h, [rTotal, rTotal], [1, c], (t) => t.startsWith('TOTAL'))) rTotal++;
    const filasFranja = Math.min(rTotal - r - 1, 17);

    const filas: TiempoFranjaEntrada[] = [];
    const errores: string[] = [];
    let hayDato = false;
    for (let k = 0; k < filasFranja; k++) {
      const fila = r + 1 + k;
      const leer = (col: number | null, max: number, nombre: string) => {
        if (col === null) return null;
        const l = entero(h.celda(fila, col).valor, max);
        if (!l.ok) {
          errores.push(`${h.nombre} ${ref(fila, col)} — ${nombre}: ${l.mensaje}.`);
          problema(ctx, 'ERROR', h.nombre, ref(fila, col), fecha, `${nombre}: ${l.mensaje}. El dato queda vacío y el día En proceso.`);
          return null;
        }
        return l.valor;
      };
      const t: TiempoFranjaEntrada = {
        franjaId: k + 1,
        animalesDia: leer(cDia, 10_000, '# animales día'),
        animalesPesados: leer(c, 10_000, '# animales pesados'),
        minutosPesaje: leer(cPesaje, 240, 'Minutos de pesaje'),
        minutosNoPesaje: leer(cNoPesaje, 240, 'Minutos de no pesaje'),
        observaciones: cObs !== null && typeof h.celda(fila, cObs).valor === 'string' ? String(h.celda(fila, cObs).valor).trim().slice(0, 300) : null,
      };
      const numeros = [t.animalesDia, t.animalesPesados, t.minutosPesaje, t.minutosNoPesaje];
      if (numeros.some((n) => n !== null && n > 0) || t.observaciones) hayDato = true;
      if (numeros.some((n) => n !== null) || t.observaciones) filas.push(t);
    }
    if (!hayDato && !errores.length) {
      sinDatos++;
      continue;
    }
    if (!fecha) {
      problema(ctx, 'ERROR', h.nombre, ref(r, c), null, 'Bloque de control de tiempos con datos pero sin fecha reconocible. No se importa.');
      continue;
    }
    if (fecha > ctx.hoy) {
      problema(ctx, 'ERROR', h.nombre, celdaFecha, fecha, `El día ${fecha} es posterior a hoy y tiene datos. No se importa.`);
      continue;
    }
    if (filasFranja > totalFranjas) {
      problema(ctx, 'ERROR', h.nombre, ref(r, c), fecha, `El bloque tiene ${filasFranja} franjas y el catálogo solo ${totalFranjas}. No se importa.`);
      continue;
    }
    diasConDatos++;
    franjasConDatos += filas.length;
    const columnas = [cDia, c, cPesaje, cNoPesaje, cObs].filter((x): x is number => x !== null);
    const referencia = `${ref(r + 1, Math.min(...columnas))}:${ref(r + filasFranja, Math.max(...columnas))}`;
    ctx.candidatos.push({ modulo: 'tiempos', fecha, hoja: h.nombre, tiempos: { filas, referencia }, errores });
  }

  if (!diasConDatos) {
    return { nombre: h.nombre, tipo: 'PLANTILLA', dias: 0, registros: 0, descripcion: `Formato de control de tiempos sin datos (${cabeceras.length} bloques vacíos).` };
  }
  return {
    nombre: h.nombre,
    tipo: 'TIEMPOS',
    dias: diasConDatos,
    registros: franjasConDatos,
    descripcion: `${diasConDatos} día(s) con ${franjasConDatos} franja(s) registradas${sinDatos ? `; ${sinDatos} bloque(s) vacío(s)` : ''}.`,
  };
}

// ---------------------------------------------------------------- Novedades de báscula
function leerPeso(v: Valor, formula: string | null): Lectura<{ estado: EstadoPeso; valor: number | null; detalle: string | null }> {
  if (v === null) return { ok: true, valor: { estado: 'PENDIENTE', valor: null, detalle: null } };
  const texto = normalizar(v);
  if (texto === 'ND' || texto === 'N/D' || texto === 'N.D') return { ok: true, valor: { estado: 'ND', valor: null, detalle: null } };
  if (texto === 'NO') return { ok: true, valor: { estado: 'NO', valor: null, detalle: null } };
  const n = entero(v, 200_000);
  if (!n.ok) return n;
  if (n.valor === null || n.valor === 0) return { ok: false, mensaje: 'peso en cero' };
  const parciales = formula?.replace(/^=/, '').replace(/\s/g, '');
  const detalle = parciales && /^\d+(\+\d+)+$/.test(parciales) && parciales.split('+').reduce((a, x) => a + Number(x), 0) === n.valor ? parciales : null;
  return { ok: true, valor: { estado: 'VALOR', valor: n.valor, detalle } };
}

function leerNovedades(h: HojaLeida, ctx: Contexto): HojaAnalizada | null {
  const prop = buscar(h, [1, 15], [1, 20], (t) => t === 'PROPIETARIO');
  if (!prop) return null;
  const r0 = prop.r;
  const columna = (pred: (t: string) => boolean) => {
    for (let c = 1; c <= Math.max(h.columnas, 15); c++) if (pred(normalizar(h.celda(r0, c).valor))) return c;
    return null;
  };
  const cols = {
    fecha: columna((t) => t === 'FECHA'),
    propietario: prop.c,
    cuarentena: columna((t) => t.startsWith('CUARENTENA')),
    camionero: columna((t) => t.includes('CAMIONERO')),
    cbf: columna((t) => t.includes('CBF')),
    repesaje: columna((t) => t.startsWith('REPESAJE')),
    animales: columna((t) => t.includes('ANIMALES')),
    observaciones: columna((t) => t.startsWith('OBSERVACION')),
  };
  if (!cols.fecha || !cols.cbf || !cols.animales) return null;

  const vistas = new Map<string, number>();
  let registros = 0;
  let conError = 0;
  let duplicados = 0;
  const fechas = new Set<string>();
  let vacias = 0;
  for (let r = r0 + 1; r <= h.filas && vacias < 30; r++) {
    const celda = (c: number | null) => (c ? h.celda(r, c) : { valor: null, formula: null, error: false });
    const vFecha = celda(cols.fecha).valor;
    const vProp = celda(cols.propietario).valor;
    const vCbf = celda(cols.cbf).valor;
    if (vFecha === null && vProp === null && vCbf === null) {
      vacias++;
      continue;
    }
    vacias = 0;
    const errores: string[] = [];
    const fecha = fechaDe(vFecha);
    if (!fecha) errores.push(`fecha inválida o vacía («${vFecha === null ? '' : String(vFecha).slice(0, 20)}»)`);
    else if (fecha > ctx.hoy) errores.push(`fecha ${fecha} posterior a hoy`);
    const pesos = {
      camionero: leerPeso(celda(cols.camionero).valor, celda(cols.camionero).formula),
      cbf: leerPeso(vCbf, celda(cols.cbf).formula),
      repesaje: leerPeso(celda(cols.repesaje).valor, celda(cols.repesaje).formula),
    };
    for (const [nombre, l] of Object.entries(pesos)) if (!l.ok) errores.push(`peso ${nombre}: ${l.mensaje}`);
    const animales = entero(celda(cols.animales).valor, 1000);
    if (!animales.ok) errores.push(`# animales: ${animales.mensaje}`);
    const cuarentenaTexto = normalizar(celda(cols.cuarentena).valor).replace('SÍ', 'SI');
    const cuarentena = cuarentenaTexto === '' ? null : cuarentenaTexto === 'N/D' ? 'ND' : cuarentenaTexto;
    if (cuarentena !== null && !['SI', 'NO', 'ND'].includes(cuarentena)) errores.push(`cuarentena «${cuarentena}» no reconocida (SI, NO o ND)`);
    const obs = celda(cols.observaciones).valor;

    const entrada = {
      propietario: vProp === null ? '' : String(vProp),
      cuarentena,
      camionero: pesos.camionero.ok ? pesos.camionero.valor : null,
      cbf: pesos.cbf.ok ? pesos.cbf.valor : null,
      repesaje: pesos.repesaje.ok ? pesos.repesaje.valor : null,
      numAnimales: animales.ok ? animales.valor : null,
      observaciones: obs === null ? null : String(obs),
    };
    const validacion = errores.length ? null : novedadSchema.safeParse(entrada);
    if (validacion && !validacion.success) errores.push(...validacion.error.issues.map((i) => `${i.path.join('.') || 'registro'}: ${i.message}`));

    if (errores.length || !validacion?.success || !fecha) {
      conError++;
      const msg = `Fila ${r}: ${errores.join('; ')}. El registro no se importa.`;
      problema(ctx, 'ERROR', h.nombre, `${letraColumna(cols.fecha)}${r}`, fecha, msg);
      if (fecha) diaDe(ctx, fecha).errores.push(`${h.nombre} — ${msg}`);
      continue;
    }
    const clave = JSON.stringify([fecha, validacion.data]);
    if (vistas.has(clave)) {
      duplicados++;
      problema(ctx, 'ADVERTENCIA', h.nombre, `${letraColumna(cols.fecha)}${r}`, fecha, `Fila ${r} idéntica a la fila ${vistas.get(clave)}: se considera duplicada y no se importa.`);
      continue;
    }
    vistas.set(clave, r);
    const d = diaDe(ctx, fecha);
    d.novedades ??= { items: [], hoja: h.nombre, filas: [] };
    d.novedades.items.push(validacion.data);
    d.novedades.filas.push(r);
    d.hojas.add(h.nombre);
    fechas.add(fecha);
    registros++;
  }
  if (!registros && !conError) {
    return { nombre: h.nombre, tipo: 'PLANTILLA', dias: 0, registros: 0, descripcion: 'Formato de novedades sin registros.' };
  }
  return {
    nombre: h.nombre,
    tipo: 'NOVEDADES',
    dias: fechas.size,
    registros,
    descripcion: `${registros} registro(s) válidos en ${fechas.size} día(s)${conError ? `; ${conError} con errores` : ''}${duplicados ? `; ${duplicados} duplicado(s)` : ''}.`,
  };
}

/** Rangos compactos de filas, p. ej. «4-9, 12». */
export function rangos(filas: number[]): string {
  const ordenadas = [...filas].sort((a, b) => a - b);
  const partes: string[] = [];
  for (let i = 0; i < ordenadas.length; i++) {
    const ini = ordenadas[i]!;
    while (i + 1 < ordenadas.length && ordenadas[i + 1] === ordenadas[i]! + 1) i++;
    partes.push(ini === ordenadas[i] ? String(ini) : `${ini}-${ordenadas[i]}`);
  }
  return partes.join(', ');
}

export function leerExcelHistorico(hojas: HojaLeida[], opciones: OpcionesLectura): ResultadoLectura {
  const ctx: Contexto = { hoy: opciones.hoy, problemas: [], dias: new Map(), candidatos: [] };
  const resumen: HojaAnalizada[] = [];
  const excluidas = new Set(opciones.excluidas ?? []);
  for (const h of hojas) {
    if (excluidas.has(h.nombre)) {
      resumen.push({ nombre: h.nombre, tipo: 'EXCLUIDA', dias: 0, registros: 0, descripcion: 'Excluida de la importación por el usuario.' });
      continue;
    }
    const analizada = leerCierre(h, ctx) ?? leerTiempos(h, ctx, opciones.totalFranjas) ?? leerNovedades(h, ctx);
    resumen.push(
      analizada ?? {
        nombre: h.nombre,
        tipo: h.filas === 0 ? 'PLANTILLA' : 'NO_RECONOCIDA',
        dias: 0,
        registros: 0,
        descripcion: h.filas === 0 ? 'Hoja vacía.' : 'No corresponde a ningún formato de operación conocido (hoja auxiliar). No se importa.',
      },
    );
  }
  const conflictos = resolverCandidatos(ctx, opciones);
  return { hojas: resumen, dias: new Map([...ctx.dias].sort(([a], [b]) => a.localeCompare(b))), problemas: ctx.problemas, conflictos };
}
