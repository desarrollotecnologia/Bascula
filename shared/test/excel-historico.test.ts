/**
 * Regresión contra el Excel histórico «CIERRE DIARIO OPERACION BASCULA CORRALES».
 * Los datos y resultados se extrajeron con _analisis/xl_fixtures.py.
 *
 * Toda diferencia entre el motor y el Excel debe quedar explicada por un error conocido del Excel
 * (rango incompleto, referencia cruzada, celda vacía tratada como cero, valor digitado sobre la fórmula…).
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { calcularNovedad, diasDelMes, resumenTiempos, type PesoMedido, type TiempoFranja } from '../src/index';

interface Fixture {
  tiempos: {
    hoja: string;
    fecha: string;
    franjas: { pesados: number | null; minPesaje: number | null; minNoPesaje: number | null }[];
    excel: {
      pesados: number | null;
      minPesaje: number | null;
      minNoPesaje: number | null;
      minTotal: number | null;
      porMinuto: number | null;
      velocidad: number | null;
      formulaPorMinuto: string | null;
    };
  }[];
  apartados: { hoja: string; filas: { caliente: number; cava: number }[]; formula: string; excel: number | null }[];
  mensual: { hoja: string; concepto: string; formula: string; excel: number | null; dias: { fecha: string; valor: number | null }[] }[];
  novedades: {
    fila: number;
    camionero: { estado: string; valor: number | null; detalle?: string | null };
    cbf: { estado: string; valor: number | null; detalle?: string | null };
    repesaje: { estado: string; valor: number | null; detalle?: string | null };
    animales: number | null;
    formulaDif: string | null;
    excelDif: number | string | null;
    excelProm: number | string | null;
  }[];
}

const fixture: Fixture = JSON.parse(readFileSync(new URL('./fixtures/excel-historico.json', import.meta.url), 'utf8'));
const iguales = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-6);

const columna = (n: number) => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const indiceColumna = (letras: string) => [...letras].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);

/** Acumula diferencias por categoría para el reporte. */
class Reporte {
  coincidencias = 0;
  categorias = new Map<string, string[]>();
  agregar(categoria: string, detalle: string) {
    const lista = this.categorias.get(categoria) ?? [];
    lista.push(detalle);
    this.categorias.set(categoria, lista);
  }
  imprimir(titulo: string) {
    const lineas = [`\n=== ${titulo}: ${this.coincidencias} coincidencias exactas ===`];
    for (const [c, l] of this.categorias) lineas.push(`  ${c}: ${l.length}  (ej. ${l.slice(0, 4).join(' | ')})`);
    console.log(lineas.join('\n'));
  }
  sinExplicar() {
    return this.categorias.get('SIN EXPLICAR') ?? [];
  }
}

describe('regresión contra el Excel histórico', () => {
  it('control de tiempos: totales, animales por minuto y velocidad por hora', () => {
    const rep = new Reporte();
    fixture.tiempos.forEach((d) => {
      const filas: TiempoFranja[] = d.franjas.map((f, i) => ({
        franjaId: i + 1,
        animalesDia: null,
        animalesPesados: f.pesados,
        minutosPesaje: f.minPesaje,
        minutosNoPesaje: f.minNoPesaje,
        observaciones: null,
      }));
      const r = resumenTiempos(filas);
      const id = `${d.hoja} ${d.fecha}`;
      const componentesOk =
        iguales(r.animalesPesados, d.excel.pesados ?? 0) &&
        iguales(r.minutosPesaje, d.excel.minPesaje ?? 0) &&
        iguales(r.minutosNoPesaje, d.excel.minNoPesaje ?? 0);
      if (!componentesOk) return rep.agregar('SIN EXPLICAR', `${id} totales`);
      if (!iguales(r.minutosTotales, d.excel.minTotal ?? 0)) {
        return rep.agregar(
          'Excel: TOTAL MINUTOS ≠ pesaje + no pesaje (valor digitado sobre la fórmula o columna sin fórmula)',
          `${id} motor=${r.minutosTotales} excel=${d.excel.minTotal}`,
        );
      }

      const ok = iguales(r.animalesPorMinuto, d.excel.porMinuto) && iguales(r.velocidadPorHora, d.excel.velocidad);
      if (ok) return rep.coincidencias++;

      // El resumen del día k está en la columna F+2k y debe dividir por el total de minutos de su bloque (G+4k).
      const formula = d.excel.formulaPorMinuto ?? '';
      const m = /^=([A-Z]+)22\/([A-Z]+)17$/.exec(formula);
      const k = m ? (indiceColumna(m[1]!) - indiceColumna('F')) / 2 : -1;
      if (m && m[2] !== columna(indiceColumna('G') + 4 * k)) return rep.agregar('Excel: referencia cruzada a otro día', `${id} ${formula}`);
      if (d.excel.porMinuto === null && r.animalesPorMinuto === null) return rep.coincidencias++;
      rep.agregar('SIN EXPLICAR', `${id} motor=${r.animalesPorMinuto} excel=${d.excel.porMinuto}`);
    });
    rep.imprimir('Control de tiempos (días)');
    assert.deepEqual(rep.sinExplicar(), []);
    assert.ok(rep.coincidencias >= fixture.tiempos.length * 0.9, 'al menos el 90 % de los días coincide exactamente');
  });

  it('apartado: total = caliente + cava de todos los registros', () => {
    const rep = new Reporte();
    for (const a of fixture.apartados) {
      const motor = a.filas.reduce((s, f) => s + f.caliente + f.cava, 0);
      if (iguales(motor, a.excel)) {
        rep.coincidencias++;
        continue;
      }
      const soloCava = a.filas.reduce((s, f) => s + f.cava, 0);
      const m = /^=SUM\(([A-Z])3:[A-Z](\d+)\)$/.exec(a.formula);
      if (m?.[1] === 'F' && iguales(soloCava, a.excel)) rep.agregar('Excel: suma solo la columna CAVA', `${a.hoja} ${a.formula}`);
      else if (m && Number(m[2]) < a.filas.length + 2) rep.agregar('Excel: rango que omite registros', `${a.hoja} ${a.formula}`);
      else rep.agregar('SIN EXPLICAR', `${a.hoja} motor=${motor} excel=${a.excel} ${a.formula}`);
    }
    rep.imprimir('Apartado (meses)');
    assert.deepEqual(rep.sinExplicar(), []);
  });

  it('totales mensuales: suma de todos los días del mes', () => {
    const rep = new Reporte();
    for (const t of fixture.mensual) {
      const mes = t.dias[0]?.fecha.slice(0, 7);
      if (!mes) continue;
      const delMes = new Set(diasDelMes(mes));
      const motor = t.dias.filter((d) => delMes.has(d.fecha)).reduce((s, d) => s + (d.valor ?? 0), 0);
      if (iguales(motor, t.excel)) {
        rep.coincidencias++;
        continue;
      }
      const id = `${t.hoja} «${t.concepto}» ${t.formula}`;
      const m = /^=SUM\(H\d+:([A-Z]+)\d+\)$/.exec(t.formula);
      if (m) {
        const columnas = t.dias.slice(0, indiceColumna(m[1]!) - indiceColumna('H') + 1);
        const sumaExcel = columnas.reduce((s, d) => s + (d.valor ?? 0), 0);
        if (iguales(sumaExcel, t.excel)) {
          const ajenos = columnas.filter((d) => !delMes.has(d.fecha)).length;
          const fechas = new Set(columnas.map((d) => d.fecha).filter((f) => delMes.has(f)));
          const repetidas = columnas.length - ajenos - fechas.size;
          if (ajenos) rep.agregar('Excel: el total incluye días de otro mes', `${id} (${ajenos} día(s) ajenos)`);
          else if (repetidas) rep.agregar('Excel: fecha repetida en el encabezado; el total omite el último día', id);
          else rep.agregar(`Excel: el total omite días (suma ${fechas.size} de ${delMes.size})`, id);
          continue;
        }
      }
      if (/^=G\d+\+G\d+$/.test(t.formula)) {
        rep.agregar('Excel: total calculado desde otras filas con rango incompleto', id);
        continue;
      }
      rep.agregar('SIN EXPLICAR', `${id} motor=${motor} excel=${t.excel}`);
    }
    rep.imprimir('Totales mensuales (filas de indicadores)');
    assert.deepEqual(rep.sinExplicar(), []);
  });

  it('novedades de báscula: diferencia y promedio por bovino', () => {
    const rep = new Reporte();
    const promedios = new Reporte();
    const config = { comparacionPrincipal: 'CAMIONERO' as const, limiteDiferenciaKgBovino: null, limiteDiferenciaKgTotal: null };
    const aPeso = (p: Fixture['novedades'][number]['cbf']): PesoMedido | null => {
      if (p.estado === 'VALOR') return { estado: 'VALOR', valor: p.valor, detalle: p.detalle ?? null };
      if (p.estado === 'ND' || p.estado === 'NO') return { estado: p.estado, valor: null, detalle: null };
      if (p.estado === 'VACIO') return { estado: 'PENDIENTE', valor: null, detalle: null };
      return null;
    };

    for (const n of fixture.novedades) {
      const id = `fila ${n.fila}`;
      const [camionero, cbf, repesaje] = [aPeso(n.camionero), aPeso(n.cbf), aPeso(n.repesaje)];
      if (!camionero || !cbf || !repesaje) {
        rep.agregar('Excel: texto no reconocido en un peso (p. ej. «SI»)', `${id} ${n.camionero.estado}/${n.cbf.estado}/${n.repesaje.estado}`);
        continue;
      }
      const r = calcularNovedad({ camionero, cbf, repesaje, numAnimales: n.animales }, config);
      const excelDif = typeof n.excelDif === 'number' ? n.excelDif : null;
      const formula = n.formulaDif ?? '';

      if (iguales(r.diferenciaKg, excelDif)) {
        rep.coincidencias++;
        if (r.promedioPorBovino !== null) {
          const excelProm = typeof n.excelProm === 'number' ? n.excelProm : null;
          if (iguales(r.promedioPorBovino, excelProm)) promedios.coincidencias++;
          else if (typeof n.excelProm === 'string') promedios.agregar('Excel: promedio digitado como texto', `${id} «${n.excelProm}»`);
          else promedios.agregar('Excel: divide entre un número fijo distinto de # animales', `${id} motor=${r.promedioPorBovino.toFixed(3)} excel=${excelProm}`);
        }
        continue;
      }
      if (!formula.startsWith('=')) {
        rep.agregar('Excel: diferencia digitada a mano (no es fórmula)', `${id} «${n.excelDif}»`);
      } else if (r.tipoComparacion === 'AMBAS') {
        rep.agregar('Camionero y repesaje presentes: Excel usó repesaje − CBF, el motor usa la principal configurada', `${id} ${formula}`);
      } else if (
        (formula.includes('F') && camionero.estado === 'PENDIENTE') ||
        (formula.includes('G') && cbf.estado === 'PENDIENTE') ||
        (formula.includes('H') && repesaje.estado === 'PENDIENTE')
      ) {
        rep.agregar('Excel: celda vacía tratada como cero', `${id} ${formula} = ${excelDif}`);
      } else if (formula.includes('H') && repesaje.estado !== 'VALOR') {
        rep.agregar('Excel: resta un repesaje que no es un peso', `${id} ${formula}`);
      } else if (/[A-Z](\d+)/g.test(formula) && [...formula.matchAll(/[A-Z](\d+)/g)].some((m) => Number(m[1]) !== n.fila)) {
        rep.agregar('Excel: referencia a otra fila', `${id} ${formula}`);
      } else if (/^=G\d+-H\d+$/.test(formula)) {
        rep.agregar('Excel: resta invertida (CBF − repesaje)', `${id} ${formula}`);
      } else if (formula.startsWith('=CONCATENATE')) {
        rep.agregar('Excel: concatena dos diferencias en texto', `${id} ${formula}`);
      } else {
        rep.agregar('SIN EXPLICAR', `${id} ${formula} motor=${r.diferenciaKg} excel=${excelDif}`);
      }
    }
    rep.imprimir('Novedades de báscula (diferencia kg)');
    promedios.imprimir('Novedades de báscula (promedio por bovino, filas con diferencia coincidente)');
    assert.deepEqual(rep.sinExplicar(), []);
    assert.deepEqual(promedios.sinExplicar(), []);
    assert.ok(rep.coincidencias >= fixture.novedades.length * 0.9, 'al menos el 90 % de las filas coincide exactamente');
  });
});
