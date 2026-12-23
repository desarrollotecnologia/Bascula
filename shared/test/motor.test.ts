import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  CIERRE_VACIO,
  CONFIGURACION_POR_DEFECTO,
  calcularIndicadoresDia,
  calcularNovedad,
  consolidarMes,
  dividir,
  evaluarJornada,
  leerPeso,
  novedadSchema,
  resolverConfiguracion,
  tiempoFranjaSchema,
  validarJornada,
  type CierreDiario,
  type ConfiguracionOperativa,
  type DiaConsolidado,
  type FranjaHoraria,
  type PesoMedido,
  type TiempoFranja,
} from '../src/index';

const franjas: FranjaHoraria[] = [
  { id: 1, horaInicio: '07:00', horaFin: '08:00', duracionMin: 60, orden: 1 },
  { id: 2, horaInicio: '08:00', horaFin: '09:00', duracionMin: 60, orden: 2 },
  { id: 3, horaInicio: '09:00', horaFin: '09:30', duracionMin: 30, orden: 3 },
];
const config = CONFIGURACION_POR_DEFECTO;
const fila = (franjaId: number, animalesPesados: number | null, minutosPesaje: number | null, minutosNoPesaje: number | null): TiempoFranja => ({
  franjaId,
  animalesDia: null,
  animalesPesados,
  minutosPesaje,
  minutosNoPesaje,
  observaciones: null,
});
const cierre = (c: Partial<CierreDiario>): CierreDiario => ({ ...CIERRE_VACIO, ...c });
const peso = (estado: PesoMedido['estado'], valor: number | null = null): PesoMedido => ({ estado, valor, detalle: null });
const dia = (c: Partial<Parameters<typeof calcularIndicadoresDia>[0]> = {}) =>
  calcularIndicadoresDia({
    cierre: null,
    estado: 'BORRADOR',
    apartados: [],
    tiempos: [],
    franjas,
    paradas: [],
    novedades: [],
    config,
    ...c,
  });

describe('divisiones protegidas', () => {
  it('nunca divide entre cero ni entre valores ausentes', () => {
    assert.equal(dividir(10, 0), null);
    assert.equal(dividir(10, null), null);
    assert.equal(dividir(null, 5), null);
    assert.equal(dividir(10, -2), null);
    assert.equal(dividir(10, Number.NaN), null);
    assert.equal(dividir(10, 4), 2.5);
  });

  it('una franja registrada con 0 minutos da velocidad «no aplica», no Infinity ni NaN', () => {
    const r = dia({ tiempos: [fila(1, 0, 0, 0)] });
    assert.equal(r.animalesPorMinuto.estado, 'NO_APLICA');
    assert.equal(r.velocidadHora.valor, null);
    assert.equal(r.operatividadPct.estado, 'NO_APLICA');
  });
});

describe('pendiente frente a cero', () => {
  it('sin registros los indicadores quedan pendientes, no en cero', () => {
    const r = dia();
    for (const k of ['animalesPesados', 'animalesApartados', 'minutosOperativos', 'velocidadHora', 'dineroCaja'] as const) {
      assert.equal(r[k].estado, 'PENDIENTE', k);
      assert.equal(r[k].valor, null, k);
    }
  });

  it('un cero digitado es un valor calculado', () => {
    const r = dia({ cierre: cierre({ pesadosTotal: 0, dineroCaja: 0 }) });
    assert.deepEqual([r.animalesPesados.valor, r.animalesPesados.estado], [0, 'CALCULADO']);
    assert.deepEqual([r.dineroCaja.valor, r.dineroCaja.estado], [0, 'CALCULADO']);
  });

  it('el apartado sin registros pasa a cero solo al cerrar la jornada', () => {
    assert.equal(dia().animalesApartados.estado, 'PENDIENTE');
    assert.deepEqual(dia({ estado: 'CERRADO' }).animalesApartados, { valor: 0, estado: 'CALCULADO' });
  });

  it('distingue franjas pendientes, en cero y con actividad', () => {
    const r = dia({ tiempos: [fila(1, 0, 0, 0), fila(2, 40, 45, 15)] });
    assert.deepEqual(
      r.franjas.map((f) => f.estado),
      ['CERO', 'REGISTRADA', 'PENDIENTE'],
    );
  });
});

describe('indicadores del día', () => {
  const tiempos = [fila(1, 50, 45, 15), fila(2, 70, 60, 0)];
  const r = dia({
    cierre: cierre({ pesadosTotal: 120, pesadosFicho: 20, dineroCaja: 155_000, minutosCalibracion: 10 }),
    apartados: [
      { caliente: 3, cava: 26 },
      { caliente: 0, cava: 28 },
    ],
    tiempos,
    paradas: [
      { tipo: 'CORRALES', duracionMin: 10 },
      { tipo: 'MANTENIMIENTO', duracionMin: 5 },
    ],
  });

  it('totaliza pesaje, apartado, tiempos, paradas y caja', () => {
    assert.equal(r.animalesPesados.valor, 120);
    assert.equal(r.pesadosLlegados.valor, 100);
    assert.equal(r.animalesCaliente.valor, 3);
    assert.equal(r.animalesCava.valor, 54);
    assert.equal(r.animalesApartados.valor, 57);
    assert.equal(r.minutosPesaje.valor, 105);
    assert.equal(r.minutosNoPesaje.valor, 15);
    assert.equal(r.minutosOperativos.valor, 120);
    assert.equal(r.minutosParadas.valor, 15);
    assert.equal(r.paradasPorTipo.CORRALES, 10);
    assert.equal(r.dineroCaja.valor, 155_000);
  });

  it('calcula velocidad, operatividad y cumplimiento con la meta configurada', () => {
    assert.equal(r.animalesPorMinuto.valor, 1);
    assert.equal(r.velocidadHora.valor, 60);
    assert.equal(r.operatividadPct.valor, 87.5);
    assert.equal(r.cumplimientoPct.valor, 80);
    assert.equal(r.franjas[0]!.cumplimientoPct!.toFixed(4), (50 / 75 * 100).toFixed(4));
  });

  it('respeta los modos de fórmula configurables', () => {
    const otra: ConfiguracionOperativa = { ...config, modoOperatividad: 'DESCONTANDO_PARADAS', modoCumplimiento: 'PROMEDIO_FRANJAS' };
    const x = dia({ tiempos, paradas: [{ tipo: 'OTROS', duracionMin: 30 }], config: otra });
    assert.equal(x.operatividadPct.valor, 75);
    assert.equal(x.cumplimientoPct.valor, (50 / 75 + 70 / 75) / 2 * 100);
    const diaria = dia({ cierre: cierre({ pesadosTotal: 300 }), config: { ...config, modoCumplimiento: 'META_DIARIA', metaAnimalesDia: 400 } });
    assert.equal(diaria.cumplimientoPct.valor, 75);
    assert.equal(dia({ config: { ...config, modoCumplimiento: 'META_DIARIA' } }).cumplimientoPct.estado, 'NO_APLICA');
  });

  it('la meta de una franja de 30 minutos es la mitad de la meta por hora', () => {
    const x = dia({ tiempos: [fila(3, 30, 30, 0)] });
    assert.equal(x.franjas[2]!.cumplimientoPct, 80);
  });

  it('detecta inconsistencias entre registros', () => {
    const x = dia({
      cierre: cierre({ pesadosTotal: 100, minutosCalibracion: 0 }),
      tiempos: [fila(1, 20, 0, 60), fila(2, null, 30, 30)],
      paradas: [{ tipo: 'BENEFICIO', duracionMin: 200 }],
    });
    const m = x.inconsistencias.map((i) => i.mensaje).join('\n');
    assert.match(m, /07:00-08:00 registra 20 animales pesados sin minutos de pesaje/);
    assert.match(m, /08:00-09:00 tiene minutos de pesaje pero no registra animales/);
    assert.match(m, /suma 20 animales pesados y el cierre registra 100/);
    assert.match(m, /paradas suman 200 min/);
  });
});

describe('validación de franjas y cantidades', () => {
  it('rechaza franjas que superan su duración y franjas inexistentes', () => {
    const v = validarJornada({
      cierre: CIERRE_VACIO,
      tiempos: [fila(3, 10, 25, 10), fila(9, 1, 1, 1), fila(1, 5, 61, null)],
      franjas,
      codFinalDiaAnterior: null,
    });
    const m = v.errores.map((e) => e.mensaje).join('\n');
    assert.match(m, /09:00-09:30 suma 35 min y supera su duración de 30 min/);
    assert.match(m, /franja 9 no existe/);
    assert.match(m, /registra 61 minutos de pesaje, más que su duración/);
  });

  it('rechaza cantidades negativas en los esquemas', () => {
    assert.equal(tiempoFranjaSchema.safeParse({ ...fila(1, -1, 10, 10) }).success, false);
    assert.equal(tiempoFranjaSchema.safeParse({ ...fila(1, 5, 10, -10) }).success, false);
  });

  it('el total en pie no puede ser menor que el ficho', () => {
    const v = validarJornada({ cierre: cierre({ pesadosTotal: 5, pesadosFicho: 9 }), tiempos: [], franjas, codFinalDiaAnterior: null });
    assert.ok(v.errores.some((e) => e.campo === 'pesadosTotal' && /menor que los pesados de ficho/.test(e.mensaje)));
  });
});

describe('novedades de báscula', () => {
  const base = { comparacionPrincipal: 'CAMIONERO' as const, limiteDiferenciaKgBovino: null, limiteDiferenciaKgTotal: null };

  it('camionero ND → repesaje − CBF (Excel fila 4)', () => {
    const r = calcularNovedad({ camionero: peso('ND'), cbf: peso('VALOR', 4885), repesaje: peso('VALOR', 4859), numAnimales: 10 }, base);
    assert.deepEqual([r.diferenciaKg, r.promedioPorBovino, r.tipoComparacion, r.estado], [-26, -2.6, 'CBF_REPESAJE', 'CALCULADA']);
  });

  it('repesaje ND o NO → CBF − camionero (Excel fila 6)', () => {
    for (const estado of ['ND', 'NO'] as const) {
      const r = calcularNovedad({ camionero: peso('VALOR', 7630), cbf: peso('VALOR', 7563), repesaje: peso(estado), numAnimales: 15 }, base);
      assert.equal(r.diferenciaKg, -67);
      assert.equal(r.promedioPorBovino, -67 / 15);
    }
  });

  it('ND, NO y pendiente nunca se interpretan como cero', () => {
    const vacio = calcularNovedad({ camionero: peso('PENDIENTE'), cbf: peso('VALOR', 5870), repesaje: peso('NO'), numAnimales: 12 }, base);
    assert.equal(vacio.diferenciaKg, null, 'el Excel devolvía 5870 (CBF − celda vacía)');
    assert.equal(vacio.estado, 'PENDIENTE');
    const sinComparar = calcularNovedad({ camionero: peso('ND'), cbf: peso('VALOR', 7126), repesaje: peso('NO'), numAnimales: 12 }, base);
    assert.deepEqual([sinComparar.diferenciaKg, sinComparar.estado], [null, 'SIN_COMPARACION']);
  });

  it('con camionero y repesaje calcula ambas y usa la principal configurada', () => {
    const e = { camionero: peso('VALOR', 7020), cbf: peso('VALOR', 6810), repesaje: peso('VALOR', 6816), numAnimales: 14 };
    const a = calcularNovedad(e, base);
    assert.deepEqual([a.difCamioneroKg, a.difRepesajeKg, a.diferenciaKg, a.tipoComparacion], [-210, 6, -210, 'AMBAS']);
    assert.equal(calcularNovedad(e, { ...base, comparacionPrincipal: 'REPESAJE' }).diferenciaKg, 6);
  });

  it('sin animales no divide', () => {
    const r = calcularNovedad({ camionero: peso('VALOR', 100), cbf: peso('VALOR', 90), repesaje: peso('NO'), numAnimales: 0 }, base);
    assert.deepEqual([r.diferenciaKg, r.promedioPorBovino], [-10, null]);
  });

  it('alerta cuando se supera un límite configurado', () => {
    const e = { camionero: peso('VALOR', 1000), cbf: peso('VALOR', 940), repesaje: peso('NO'), numAnimales: 4 };
    assert.equal(calcularNovedad(e, base).fueraDeLimite, false);
    assert.equal(calcularNovedad(e, { ...base, limiteDiferenciaKgBovino: 10 }).fueraDeLimite, true);
    assert.equal(calcularNovedad(e, { ...base, limiteDiferenciaKgTotal: 100 }).fueraDeLimite, false);
  });

  it('lee pesos digitados: número, miles, parciales, ND, NO y vacío', () => {
    assert.deepEqual(leerPeso('4885'), { ok: true, peso: { estado: 'VALOR', valor: 4885, detalle: null } });
    assert.deepEqual(leerPeso('4.885'), { ok: true, peso: { estado: 'VALOR', valor: 4885, detalle: null } });
    assert.deepEqual(leerPeso(' 4533 + 2253 '), { ok: true, peso: { estado: 'VALOR', valor: 6786, detalle: '4533+2253' } });
    assert.deepEqual(leerPeso('nd'), { ok: true, peso: { estado: 'ND', valor: null, detalle: null } });
    assert.deepEqual(leerPeso('NO'), { ok: true, peso: { estado: 'NO', valor: null, detalle: null } });
    assert.deepEqual(leerPeso(''), { ok: true, peso: { estado: 'PENDIENTE', valor: null, detalle: null } });
    for (const malo of ['-5', '12,5', 'abc', '0', '4533+', '4.8']) assert.equal(leerPeso(malo).ok, false, malo);
  });

  it('el esquema exige CBF, coherencia estado/valor y parciales que sumen', () => {
    const ok = {
      propietario: 'colbeef',
      cuarentena: null,
      camionero: peso('ND'),
      cbf: { estado: 'VALOR', valor: 6786, detalle: '4533+2253' },
      repesaje: peso('NO'),
      numAnimales: 10,
    };
    const r = novedadSchema.safeParse(ok);
    assert.ok(r.success);
    assert.equal(r.data.propietario, 'COLBEEF');
    assert.equal(novedadSchema.safeParse({ ...ok, cbf: peso('ND') }).success, false);
    assert.equal(novedadSchema.safeParse({ ...ok, camionero: peso('ND', 500) }).success, false);
    assert.equal(novedadSchema.safeParse({ ...ok, cbf: { estado: 'VALOR', valor: 6000, detalle: '4533+2253' } }).success, false);
  });
});

describe('consolidado mensual', () => {
  const mkDia = (fecha: string, c: Partial<CierreDiario>, tiempos: TiempoFranja[], estado: 'BORRADOR' | 'CERRADO' = 'CERRADO'): DiaConsolidado => {
    const cc = cierre(c);
    return { fecha, estado, cierre: cc, indicadores: dia({ cierre: cc, estado, tiempos }) };
  };
  const dias = [
    mkDia('2026-08-01', { pesadosTotal: 120, pesadosFicho: 20, dineroCaja: 15_500, codInicial: 1, codFinal: 120 }, [fila(1, 120, 60, 0)]),
    mkDia('2026-08-02', { pesadosTotal: 60, pesadosFicho: 0, dineroCaja: 0, codInicial: 130, codFinal: 189 }, [fila(1, 60, 30, 30)], 'BORRADOR'),
    mkDia('2026-08-31', { pesadosTotal: 10, pesadosFicho: 0, dineroCaja: 31_000 }, []),
  ];
  const m = consolidarMes('2026-08', dias, config, '2026-08-31');

  it('suma todos los días del mes, incluido el 31', () => {
    assert.equal(m.diasDelMes, 31);
    assert.equal(m.totales.animalesPesados, 190);
    assert.equal(m.totales.dineroCaja, 46_500);
    assert.equal(m.totales.pesadosLlegados, 170);
  });

  it('recalcula los porcentajes con los totales del mes', () => {
    assert.equal(m.totales.minutosOperativos, 120);
    assert.equal(m.velocidadHora.valor, 90);
    assert.equal(m.operatividadPct.valor, 75);
    assert.equal(m.cumplimientoPct.valor, 120);
  });

  it('informa días sin registro, días abiertos y saltos de codificación', () => {
    assert.equal(m.diasSinRegistro.length, 28);
    assert.deepEqual(m.diasAbiertos, ['2026-08-02']);
    assert.ok(m.inconsistencias.some((i) => /Salto de codificación: el 01 terminó en 120 y el 02 inició en 130/.test(i.mensaje)));
  });

  it('febrero de un año bisiesto tiene 29 días', () => {
    assert.equal(consolidarMes('2028-02', [], config, '2028-03-01').diasDelMes, 29);
  });
});

describe('configuración', () => {
  it('combina valores guardados con los valores por defecto y descarta los inválidos', () => {
    const c = resolverConfiguracion({ metaAnimalesHora: 80, modoOperatividad: 'NO_EXISTE', limiteDiferenciaKgBovino: -5, otra: 1 });
    assert.equal(c.metaAnimalesHora, 80);
    assert.equal(c.modoOperatividad, CONFIGURACION_POR_DEFECTO.modoOperatividad);
    assert.equal(c.limiteDiferenciaKgBovino, null);
  });

  it('evaluarJornada combina errores de cierre e inconsistencias de indicadores', () => {
    const r = evaluarJornada({
      cierre: cierre({ pesadosTotal: 10 }),
      estado: 'BORRADOR',
      apartados: [],
      tiempos: [fila(1, 4, 10, 50)],
      paradas: [],
      novedades: [],
      franjas,
      codFinalDiaAnterior: null,
      configuracion: config,
    });
    assert.ok(r.validacion.errores.some((e) => e.campo === 'dineroCaja'));
    assert.ok(r.validacion.advertencias.some((a) => /suma 4 animales pesados y el cierre registra 10/.test(a.mensaje)));
  });
});
