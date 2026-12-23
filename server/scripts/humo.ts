// Prueba rápida del flujo principal contra el servidor real (npm run dev). Uso: npx tsx scripts/humo.ts
const base = process.env.API ?? 'http://localhost:4000/api';
let token = '';
async function api(metodo: string, ruta: string, cuerpo?: unknown) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (!r.ok) throw new Error(`${metodo} ${ruta} → ${r.status} ${texto}`);
  return datos;
}
const f = process.argv[2] ?? '2026-12-21';
const login = await api('POST', '/auth/login', { usuario: 'admin', password: process.env.ADMIN_PASSWORD ?? 'Colbeef2026*' });
token = login.token;
console.log('login ok', login.usuario.permisos.length, 'permisos');
const d0 = await api('GET', `/jornadas/${f}`);
console.log('jornada', d0.jornada?.estado ?? 'sin registro', 'errores', d0.validacion.errores.length);
const cat = await api('GET', '/catalogos');
const cierre = await api('PUT', `/jornadas/${f}/cierre`, {
  version: d0.jornada?.version ?? 0, codInicial: 1, codFinal: 600, pesadosFicho: 100, pesadosTotal: 600, dineroCaja: 1500000,
  animalesMas24h: 3, animalesMas48h: 1, pesadosAutorizados: 2, totalBeneficio: 580, cambiosPesos: 0, minutosCalibracion: 10, observaciones: null,
});
console.log('cierre ok v', cierre.jornada.version);
const filas = cat.franjas.slice(0, 10).map((fr: { id: number }) => ({ franjaId: fr.id, animalesDia: null, animalesPesados: 60, minutosPesaje: 45, minutosNoPesaje: 15, observaciones: null }));
const t = await api('PUT', `/jornadas/${f}/tiempos`, { filas });
console.log('tiempos ok', t.tiempos.length);
await api('POST', `/jornadas/${f}/apartados`, { hora: '09:30', caliente: 20, cava: 30, observacion: null });
await api('POST', `/jornadas/${f}/paradas`, { tipo: 'MANTENIMIENTO', motivo: 'Ajuste báscula', horaInicio: '10:00', duracionMin: 15, observaciones: null });
await api('POST', `/jornadas/${f}/novedades`, {
  propietario: 'PRUEBA', cuarentena: 'NO', camionero: { estado: 'VALOR', valor: 5000, detalle: null }, cbf: { estado: 'VALOR', valor: 4980, detalle: null },
  repesaje: { estado: 'NO', valor: null, detalle: null }, numAnimales: 10, observaciones: null,
});
const d1 = await api('GET', `/jornadas/${f}`);
console.log('detalle: apartados', d1.apartados.length, 'paradas', d1.paradas.length, 'novedades', d1.novedades.length, 'errores', d1.validacion.errores.map((e: { mensaje: string }) => e.mensaje));
const mes = await api('GET', `/indicadores/periodo?desde=${f.slice(0, 8)}01&hasta=${f}`);
console.log('periodo: pesados', mes.totales.animalesPesados, 'dias', mes.diasConRegistro);
const anio = await api('GET', `/indicadores/anio/${f.slice(0, 4)}`);
console.log('año: meses', anio.meses.length);
const nov = await api('GET', `/novedades?desde=${f}&hasta=${f}`);
console.log('novedades', nov.registros.length);

if (d1.validacion.errores.length === 0) {
  const justificacion = d1.validacion.advertencias.length ? 'Prueba de humo: inconsistencias revisadas.' : '';
  const c = await api('POST', `/jornadas/${f}/cerrar`, { justificacion });
  console.log('cierre confirmado', c.jornada.estado);
  const r = await api('POST', `/jornadas/${f}/reabrir`, { motivo: 'Prueba de humo: reapertura.' });
  console.log('reabierto', r.jornada.estado);
}
const aud = await api('GET', `/jornadas/${f}/auditoria`);
console.log('auditoría del día', aud.length, 'eventos');

for (const tipo of ['cierre-diario', 'consolidado-mensual', 'tiempos-operativos', 'apartado-corrales', 'indicadores', 'novedades-bascula', 'paradas', 'informe-general']) {
  for (const formato of ['xlsx', 'pdf']) {
    const r = await fetch(`${base}/reportes/${tipo}?desde=${f.slice(0, 8)}01&hasta=${f}&formato=${formato}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`reporte ${tipo} ${formato} → ${r.status} ${await r.text()}`);
    const bytes = (await r.arrayBuffer()).byteLength;
    console.log('reporte', tipo, formato, bytes, 'bytes');
  }
}

export {};
