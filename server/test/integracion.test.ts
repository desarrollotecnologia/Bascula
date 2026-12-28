/**
 * Pruebas de integración contra una base MySQL real y temporal (mysql-memory-server).
 * Recorren la API completa: autenticación, sesiones, usuarios y roles, los 9 permisos, el cierre diario,
 * la persistencia de cada módulo, la auditoría, los 8 reportes en Excel y PDF y la importación del Excel histórico.
 */
import { strict as assert } from 'node:assert';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { createDB } from 'mysql-memory-server';
import request from 'supertest';
import type { Express } from 'express';
import { PERMISOS, TIPOS_REPORTE, type Permiso } from '@corrales/shared';

const PASSWORD_ADMIN = 'Admin-Pruebas-2026';
const SECRETO_CLIENTE_SSO = 'secreto-cliente-sso-de-las-pruebas';
const SECRETO_APROVISIONAMIENTO = 'secreto-de-aprovisionamiento-de-las-pruebas-0123456789';
let app: Express;
let detener: () => Promise<void>;

/** Códigos de un solo uso que el portal simulado acepta, con la identidad que devuelve cada uno. */
const codigosPortal = new Map<string, { sub: string; username: string; name: string; email: string | null }>();

/** Simula `POST /api/sso/exchange` de WorkColbeef: valida el cliente, la audiencia y consume el código. */
function portalSimulado(): Promise<http.Server> {
  const servidor = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (parte) => (cuerpo += parte));
    req.on('end', () => {
      const { code, audience } = JSON.parse(cuerpo || '{}') as { code?: string; audience?: string };
      const identidad = code ? codigosPortal.get(code) : undefined;
      const clienteValido = req.headers['x-sso-client-id'] === 'bascula-pruebas' && req.headers['x-sso-client-secret'] === SECRETO_CLIENTE_SSO;
      if (req.url !== '/api/sso/exchange' || !clienteValido || audience !== 'bascula-pruebas' || !identidad) {
        res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"active":false}');
        return;
      }
      codigosPortal.delete(code!);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ active: true, ...identidad }));
    });
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => resolver(servidor)));
}

before(async () => {
  const db = await createDB({ dbName: 'corrales_pruebas', username: 'root', logLevel: 'ERROR' });
  const portal = await portalSimulado();
  Object.assign(process.env, {
    DB_HOST: '127.0.0.1',
    DB_PORT: String(db.port),
    DB_USER: 'root',
    DB_PASSWORD: '',
    DB_NAME: db.dbName,
    JWT_SECRET: 'secreto-exclusivo-de-las-pruebas',
    WORKCOLBEEF_SSO_ENABLED: 'true',
    WORKCOLBEEF_BASE_URL: `http://127.0.0.1:${(portal.address() as AddressInfo).port}`,
    WORKCOLBEEF_SSO_CLIENT_ID: 'bascula-pruebas',
    WORKCOLBEEF_SSO_CLIENT_SECRET: SECRETO_CLIENTE_SSO,
    WORKCOLBEEF_SSO_AUDIENCE: 'bascula-pruebas',
    WORKCOLBEEF_PROVISIONING_SECRET: SECRETO_APROVISIONAMIENTO,
  });
  // La configuración se lee al importar los módulos: deben cargarse después de definir las variables.
  const { migrar } = await import('../src/db/migrar');
  await migrar({ silencioso: true });
  const { sembrarAdmin } = await import('../src/db/sembrar');
  await sembrarAdmin('admin', 'Administrador', PASSWORD_ADMIN);
  const { crearApp } = await import('../src/app');
  const { pool } = await import('../src/db/pool');
  app = crearApp();
  detener = async () => {
    portal.close();
    await pool.end();
    await db.stop();
  };
});

after(async () => {
  await detener?.();
});

// ---------------------------------------------------------------- utilidades
type Metodo = 'get' | 'post' | 'put' | 'delete';
function api(token: string | null, metodo: Metodo, ruta: string, cuerpo?: unknown) {
  let r = request(app)[metodo](`/api${ruta}`);
  if (token) r = r.set('authorization', `Bearer ${token}`);
  return cuerpo === undefined ? r : r.send(cuerpo as object);
}

async function iniciarSesion(usuario: string, password: string): Promise<string> {
  const r = await api(null, 'post', '/auth/login', { usuario, password });
  assert.equal(r.status, 200, r.text);
  return r.body.token as string;
}

let tokenAdmin = '';
async function admin() {
  return (tokenAdmin ||= await iniciarSesion('admin', PASSWORD_ADMIN));
}

let consecutivoRol = 0;
/** Crea un rol con exactamente los permisos indicados y un usuario con contraseña ya cambiada. */
async function usuarioCon(permisos: Permiso[]): Promise<{ id: number; token: string; usuario: string }> {
  const t = await admin();
  consecutivoRol++;
  const rol = await api(t, 'post', '/administracion/roles', { codigo: `PRUEBA_${consecutivoRol}`, nombre: `Rol de prueba ${consecutivoRol}` });
  assert.equal(rol.status, 201, rol.text);
  const p = await api(t, 'put', `/administracion/roles/${rol.body.id}/permisos`, { permisos });
  assert.equal(p.status, 200, p.text);
  const usuario = `prueba${consecutivoRol}`;
  const temporal = 'Temporal-2026-x';
  const u = await api(t, 'post', '/administracion/usuarios', { usuario, nombre: `Usuario ${consecutivoRol}`, rolId: rol.body.id, password: temporal });
  assert.equal(u.status, 201, u.text);
  const inicial = await iniciarSesion(usuario, temporal);
  const definitiva = 'Definitiva-2026-x';
  const c = await api(inicial, 'post', '/auth/password', { actual: temporal, nueva: definitiva });
  assert.equal(c.status, 200, c.text);
  return { id: u.body.id, token: c.body.token, usuario };
}

const CIERRE_COMPLETO = {
  codInicial: 1,
  codFinal: 600,
  pesadosFicho: 100,
  pesadosTotal: 600,
  dineroCaja: 1_500_000,
  animalesMas24h: 3,
  animalesMas48h: 1,
  pesadosAutorizados: 2,
  totalBeneficio: 580,
  cambiosPesos: 0,
  minutosCalibracion: 10,
  observaciones: null,
};
const CIERRE_VACIO = Object.fromEntries(Object.keys(CIERRE_COMPLETO).map((k) => [k, null]));

async function guardarCierre(token: string, fecha: string, datos: Record<string, unknown>) {
  const actual = await api(await admin(), 'get', `/jornadas/${fecha}`);
  return api(token, 'put', `/jornadas/${fecha}/cierre`, { ...CIERRE_VACIO, ...datos, version: actual.body.jornada?.version ?? 0 });
}

const NOVEDAD = {
  propietario: 'GANADERIA PRUEBA',
  cuarentena: 'NO',
  camionero: { estado: 'VALOR', valor: 5000, detalle: null },
  cbf: { estado: 'VALOR', valor: 4980, detalle: null },
  repesaje: { estado: 'NO', valor: null, detalle: null },
  numAnimales: 10,
  observaciones: null,
};

// ---------------------------------------------------------------- pruebas
describe('autenticación y sesiones', () => {
  it('rechaza credenciales incorrectas y peticiones sin token, y audita el intento fallido', async () => {
    const mala = await api(null, 'post', '/auth/login', { usuario: 'admin', password: 'Incorrecta-123' });
    assert.equal(mala.status, 401);
    assert.equal((await api(null, 'get', '/catalogos')).status, 401);
    assert.equal((await api('token-falso', 'get', '/catalogos')).status, 401);

    const hoy = new Date().toISOString().slice(0, 10);
    const aud = await api(await admin(), 'get', `/auditoria?desde=${hoy}&hasta=${hoy}&entidad=sesion`);
    assert.equal(aud.status, 200, aud.text);
    assert.ok(aud.body.registros.some((r: { accion: string }) => r.accion === 'LOGIN_FALLIDO'));
  });

  it('obliga a cambiar la contraseña asignada por el administrador antes de usar la aplicación', async () => {
    const t = await admin();
    const roles = await api(t, 'get', '/administracion/roles');
    const operador = roles.body.find((r: { codigo: string }) => r.codigo === 'OPERADOR');
    const u = await api(t, 'post', '/administracion/usuarios', { usuario: 'nuevo.operador', nombre: 'Nuevo operador', rolId: operador.id, password: 'Temporal-2026-x' });
    assert.equal(u.status, 201, u.text);
    const token = await iniciarSesion('nuevo.operador', 'Temporal-2026-x');
    const bloqueado = await api(token, 'get', '/catalogos');
    assert.equal(bloqueado.status, 403);
    assert.equal(bloqueado.body.codigo, 'CAMBIO_PASSWORD');
    assert.equal((await api(token, 'get', '/auth/me')).status, 200);

    const debil = await api(token, 'post', '/auth/password', { actual: 'Temporal-2026-x', nueva: '123' });
    assert.equal(debil.status, 400);
    const cambio = await api(token, 'post', '/auth/password', { actual: 'Temporal-2026-x', nueva: 'Definitiva-2026-x' });
    assert.equal(cambio.status, 200, cambio.text);
    assert.equal((await api(cambio.body.token, 'get', '/catalogos')).status, 200);
    assert.equal((await api(token, 'get', '/auth/me')).status, 401, 'el token anterior queda invalidado');
  });

  it('invalida las sesiones abiertas al desactivar el usuario o cambiarle el rol', async () => {
    const u = await usuarioCon([PERMISOS.HISTORIAL_VER]);
    assert.equal((await api(u.token, 'get', '/jornadas?mes=2025-01')).status, 200);
    const t = await admin();
    const roles = await api(t, 'get', '/administracion/roles');
    const supervisor = roles.body.find((r: { codigo: string }) => r.codigo === 'SUPERVISOR');
    const cambio = await api(t, 'put', `/administracion/usuarios/${u.id}`, { nombre: 'Usuario movido', rolId: supervisor.id, activo: true });
    assert.equal(cambio.status, 200, cambio.text);
    assert.equal((await api(u.token, 'get', '/jornadas?mes=2025-01')).status, 401);

    const nuevo = await iniciarSesion(u.usuario, 'Definitiva-2026-x');
    await api(t, 'put', `/administracion/usuarios/${u.id}`, { nombre: 'Usuario movido', rolId: supervisor.id, activo: false });
    assert.equal((await api(nuevo, 'get', '/jornadas?mes=2025-01')).status, 401);
    assert.equal((await api(null, 'post', '/auth/login', { usuario: u.usuario, password: 'Definitiva-2026-x' })).status, 401);
  });
});

describe('usuarios y roles', () => {
  it('impide quitar al último administrador, modificar el rol ADMIN o eliminar roles con usuarios', async () => {
    const t = await admin();
    const roles = await api(t, 'get', '/administracion/roles');
    const adminRol = roles.body.find((r: { codigo: string }) => r.codigo === 'ADMIN');
    assert.equal((await api(t, 'put', `/administracion/roles/${adminRol.id}/permisos`, { permisos: [] })).status, 409);
    assert.equal((await api(t, 'delete', `/administracion/roles/${adminRol.id}`)).status, 409);
    const usuarios = await api(t, 'get', '/administracion/usuarios');
    const yo = usuarios.body.find((u: { usuario: string }) => u.usuario === 'admin');
    assert.equal((await api(t, 'put', `/administracion/usuarios/${yo.id}`, { nombre: 'Administrador', rolId: adminRol.id, activo: false })).status, 409);
    const operador = roles.body.find((r: { codigo: string }) => r.codigo === 'OPERADOR');
    assert.equal((await api(t, 'put', `/administracion/usuarios/${yo.id}`, { nombre: 'Administrador', rolId: operador.id, activo: true })).status, 409);
  });

  it('los roles iniciales tienen los permisos acordados', async () => {
    const roles = (await api(await admin(), 'get', '/administracion/roles')).body as { codigo: string; permisos: string[] }[];
    const de = (codigo: string) => [...roles.find((r) => r.codigo === codigo)!.permisos].sort();
    const operador = [PERMISOS.OPERACION_REGISTRAR, PERMISOS.OPERACION_EDITAR, PERMISOS.NOVEDADES_REGISTRAR, PERMISOS.INDICADORES_VER, PERMISOS.HISTORIAL_VER];
    assert.deepEqual(de('OPERADOR'), [...operador].sort());
    assert.deepEqual(de('SUPERVISOR'), [...operador, PERMISOS.CIERRE_CONFIRMAR, PERMISOS.REPORTES_DESCARGAR].sort());
    assert.equal(de('ADMIN').length, 10);
    assert.ok(de('ADMIN').includes(PERMISOS.CIERRE_EDITAR_CONFIRMADO));
  });
});

describe('permisos independientes', () => {
  it('registrar permite diligenciar datos vacíos pero no cambiar los ya guardados', async () => {
    const u = await usuarioCon([PERMISOS.OPERACION_REGISTRAR]);
    const fecha = '2025-02-03';
    const r1 = await guardarCierre(u.token, fecha, { pesadosFicho: 100 });
    assert.equal(r1.status, 200, r1.text);
    const r2 = await guardarCierre(u.token, fecha, { pesadosFicho: 100, pesadosTotal: 600 });
    assert.equal(r2.status, 200, 'agregar un dato nuevo sí está permitido');
    const r3 = await guardarCierre(u.token, fecha, { pesadosFicho: 120, pesadosTotal: 600 });
    assert.equal(r3.status, 403, 'cambiar un dato guardado exige operacion.editar');
    const r4 = await guardarCierre(u.token, fecha, { pesadosFicho: null, pesadosTotal: 600 });
    assert.equal(r4.status, 403, 'borrar un dato guardado exige operacion.editar');

    const apartado = await api(u.token, 'post', `/jornadas/${fecha}/apartados`, { hora: '09:30', caliente: 20, cava: 30, observacion: null });
    assert.equal(apartado.status, 201, apartado.text);
    assert.equal((await api(u.token, 'put', `/jornadas/${fecha}/apartados/${apartado.body.id}`, { hora: '09:30', caliente: 25, cava: 30, observacion: null })).status, 403);
    assert.equal((await api(u.token, 'delete', `/jornadas/${fecha}/apartados/${apartado.body.id}`)).status, 403);
    assert.equal((await api(u.token, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD)).status, 403, 'novedades exige su propio permiso');
  });

  it('editar permite corregir datos guardados pero no diligenciar datos nuevos', async () => {
    const fecha = '2025-02-04';
    assert.equal((await guardarCierre(await admin(), fecha, { pesadosFicho: 100 })).status, 200);
    const u = await usuarioCon([PERMISOS.OPERACION_EDITAR]);
    assert.equal((await guardarCierre(u.token, fecha, { pesadosFicho: 110 })).status, 200);
    assert.equal((await guardarCierre(u.token, fecha, { pesadosFicho: 110, pesadosTotal: 600 })).status, 403);
    assert.equal((await api(u.token, 'post', `/jornadas/${fecha}/paradas`, { tipo: 'MANTENIMIENTO', motivo: 'Ajuste', horaInicio: '10:00', duracionMin: 15, observaciones: null })).status, 403);
  });

  it('novedades.registrar permite registrar novedades sin acceso a la operación', async () => {
    const u = await usuarioCon([PERMISOS.NOVEDADES_REGISTRAR]);
    const fecha = '2025-02-05';
    const r = await api(u.token, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD);
    assert.equal(r.status, 201, r.text);
    assert.equal((await guardarCierre(u.token, fecha, { pesadosFicho: 100 })).status, 403);
    assert.equal((await api(u.token, 'get', `/jornadas/${fecha}`)).status, 200);
  });

  it('cada módulo exige su permiso', async () => {
    const sinNada = await usuarioCon([]);
    const casos: [string, Metodo, string, unknown?][] = [
      ['ver un día', 'get', '/jornadas/2025-02-03'],
      ['historial', 'get', '/jornadas?mes=2025-02'],
      ['indicadores', 'get', '/indicadores/periodo?desde=2025-02-01&hasta=2025-02-28'],
      ['reportes', 'get', '/reportes/cierre-diario?desde=2025-02-01&hasta=2025-02-28&formato=xlsx'],
      ['confirmar', 'post', '/jornadas/2025-02-03/cerrar', { justificacion: null }],
      ['reabrir', 'post', '/jornadas/2025-02-03/reabrir', { motivo: 'Motivo de prueba' }],
      ['configuración', 'get', '/configuracion'],
      ['usuarios', 'get', '/administracion/usuarios'],
      ['auditoría', 'get', '/auditoria?desde=2025-01-01&hasta=2025-12-31'],
      ['importación', 'get', '/importacion'],
    ];
    for (const [nombre, metodo, ruta, cuerpo] of casos) {
      assert.equal((await api(sinNada.token, metodo, ruta, cuerpo)).status, 403, nombre);
    }
    assert.equal((await api(sinNada.token, 'get', '/catalogos')).status, 200);

    const historial = await usuarioCon([PERMISOS.HISTORIAL_VER]);
    assert.equal((await api(historial.token, 'get', '/jornadas?mes=2025-02')).status, 200);
    assert.equal((await api(historial.token, 'get', '/indicadores/periodo?desde=2025-02-01&hasta=2025-02-28')).status, 200, 'el historial mensual y anual usa los totales del periodo');
    assert.equal((await guardarCierre(historial.token, '2025-02-06', { pesadosFicho: 1 })).status, 403);
    assert.equal((await api(historial.token, 'get', '/reportes/cierre-diario?desde=2025-02-01&hasta=2025-02-28&formato=pdf')).status, 403);

    const indicadores = await usuarioCon([PERMISOS.INDICADORES_VER]);
    assert.equal((await api(indicadores.token, 'get', '/indicadores/periodo?desde=2025-02-01&hasta=2025-02-28')).status, 200);
    assert.equal((await api(indicadores.token, 'get', '/jornadas/2025-02-03')).status, 403);
  });
});

describe('cierre diario', () => {
  const fecha = '2025-03-10';

  it('no confirma un día con campos obligatorios pendientes', async () => {
    const t = await admin();
    assert.equal((await guardarCierre(t, fecha, { pesadosFicho: 100 })).status, 200);
    const r = await api(t, 'post', `/jornadas/${fecha}/cerrar`, { justificacion: null });
    assert.equal(r.status, 422);
    assert.equal(r.body.codigo, 'CIERRE_INCOMPLETO');
  });

  it('exige justificación escrita cuando hay inconsistencias y la guarda al confirmar', async () => {
    const t = await admin();
    assert.equal((await guardarCierre(t, fecha, { ...CIERRE_COMPLETO, pesadosTotal: 590 })).status, 200);
    const detalle = await api(t, 'get', `/jornadas/${fecha}`);
    assert.equal(detalle.body.validacion.errores.length, 0);
    assert.ok(detalle.body.validacion.advertencias.some((a: { mensaje: string }) => a.mensaje.includes('rango de codificación (600)')));

    const sin = await api(t, 'post', `/jornadas/${fecha}/cerrar`, { justificacion: 'corta' });
    assert.equal(sin.status, 422);
    assert.equal(sin.body.codigo, 'JUSTIFICACION_REQUERIDA');

    const ok = await api(t, 'post', `/jornadas/${fecha}/cerrar`, { justificacion: 'Diez códigos anulados por falla de impresora.' });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.jornada.estado, 'CERRADO');
    assert.equal(ok.body.jornada.justificacionCierre, 'Diez códigos anulados por falla de impresora.');
  });

  it('bloquea cualquier cambio sobre un día confirmado hasta reabrirlo', async () => {
    const t = await admin();
    const operador = await usuarioCon([PERMISOS.OPERACION_REGISTRAR, PERMISOS.OPERACION_EDITAR, PERMISOS.NOVEDADES_REGISTRAR, PERMISOS.HISTORIAL_VER]);
    const r = await guardarCierre(operador.token, fecha, { ...CIERRE_COMPLETO, pesadosTotal: 600 });
    assert.equal(r.status, 409);
    assert.equal(r.body.codigo, 'JORNADA_CERRADA');
    assert.equal((await api(operador.token, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD)).status, 409);

    const supervisor = await usuarioCon([PERMISOS.CIERRE_CONFIRMAR, PERMISOS.HISTORIAL_VER]);
    assert.equal((await api(supervisor.token, 'post', `/jornadas/${fecha}/reabrir`, { motivo: 'Corrección del total' })).status, 403);

    const reabierto = await api(t, 'post', `/jornadas/${fecha}/reabrir`, { motivo: 'Corrección del total pesado.' });
    assert.equal(reabierto.status, 200, reabierto.text);
    assert.equal(reabierto.body.jornada.estado, 'BORRADOR');
    assert.equal((await guardarCierre(t, fecha, CIERRE_COMPLETO)).status, 200);
    const final = await api(t, 'post', `/jornadas/${fecha}/cerrar`, { justificacion: null });
    assert.equal(final.status, 200, 'sin inconsistencias no se pide justificación');
    assert.equal(final.body.jornada.justificacionCierre, null);
  });

  it('con cierre.editar_confirmado se editan los datos de un día confirmado sin reabrirlo y sin dejar obligatorios vacíos', async () => {
    const t = await admin();
    const editado = await guardarCierre(t, fecha, { ...CIERRE_COMPLETO, dineroCaja: 1_600_000 });
    assert.equal(editado.status, 200, editado.text);
    assert.equal(editado.body.jornada.estado, 'CERRADO');
    assert.equal(editado.body.jornada.dineroCaja, 1_600_000);

    const vacio = await guardarCierre(t, fecha, { ...CIERRE_COMPLETO, dineroCaja: null });
    assert.equal(vacio.status, 422);
    assert.equal(vacio.body.codigo, 'CIERRE_INCOMPLETO');
    assert.equal((await api(t, 'get', `/jornadas/${fecha}`)).body.jornada.dineroCaja, 1_600_000, 'el cambio rechazado no se guarda');

    const novedad = await api(t, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD);
    assert.equal(novedad.status, 201, novedad.text);
    assert.equal((await api(t, 'delete', `/jornadas/${fecha}/novedades/${novedad.body.id}`)).status, 204);
    assert.equal((await api(t, 'post', `/jornadas/${fecha}/cerrar`, { justificacion: null })).body.codigo, 'JORNADA_CERRADA', 'no se confirma dos veces');

    const aud = await api(t, 'get', `/jornadas/${fecha}/auditoria`);
    const marcados = aud.body.filter((r: { detalle: { diaConfirmado?: boolean } | null }) => r.detalle?.diaConfirmado);
    assert.deepEqual(marcados.map((r: { accion: string }) => r.accion).sort(), ['ACTUALIZAR', 'CREAR', 'ELIMINAR']);
  });

  it('audita cada cambio con el valor anterior y el nuevo', async () => {
    const aud = await api(await admin(), 'get', `/jornadas/${fecha}/auditoria`);
    assert.equal(aud.status, 200);
    const acciones = aud.body.map((r: { accion: string }) => r.accion);
    for (const a of ['ACTUALIZAR', 'CONFIRMAR', 'REABRIR']) assert.ok(acciones.includes(a), a);
    const cambioTotal = aud.body
      .flatMap((r: { cambios: { campo: string; antes: unknown; despues: unknown }[] }) => r.cambios)
      .find((c: { campo: string; antes: unknown; despues: unknown }) => c.campo === 'pesadosTotal' && c.antes === 590 && c.despues === 600);
    assert.ok(cambioTotal, 'registra pesadosTotal 590 → 600');
  });

  it('sugiere la codificación inicial a partir del día anterior y advierte si no coincide', async () => {
    const t = await admin();
    const siguiente = '2025-03-11';
    const d = await api(t, 'get', `/jornadas/${siguiente}`);
    assert.equal(d.body.sugerencias.codInicial, 601);
    await guardarCierre(t, siguiente, { ...CIERRE_COMPLETO, codInicial: 700, codFinal: 1299 });
    const d2 = await api(t, 'get', `/jornadas/${siguiente}`);
    assert.ok(d2.body.validacion.advertencias.some((a: { mensaje: string }) => a.mensaje.includes('601')));
  });
});

describe('cierre automático del día', () => {
  it('confirma solo los días completos; los incompletos quedan en proceso con la constancia en la auditoría', async () => {
    const { cerrarAutomaticamente } = await import('../src/modulos/jornadas/servicio');
    const t = await admin();
    assert.equal(await cerrarAutomaticamente('2025-04-01'), 'SIN_REGISTRO');

    assert.equal((await guardarCierre(t, '2025-04-02', { pesadosFicho: 100 })).status, 200);
    assert.equal(await cerrarAutomaticamente('2025-04-02'), 'PENDIENTE');
    assert.equal((await api(t, 'get', '/jornadas/2025-04-02')).body.jornada.estado, 'BORRADOR');
    const aud = await api(t, 'get', '/jornadas/2025-04-02/auditoria');
    const pendiente = aud.body.find((r: { accion: string }) => r.accion === 'CIERRE_AUTOMATICO_PENDIENTE');
    assert.ok(pendiente?.detalle.pendientes.length > 0);
    assert.equal(pendiente.usuario, null, 'el actor es el sistema');

    assert.equal((await guardarCierre(t, '2025-04-03', { ...CIERRE_COMPLETO, pesadosTotal: 590 })).status, 200);
    assert.equal(await cerrarAutomaticamente('2025-04-03'), 'CONFIRMADO');
    const confirmado = (await api(t, 'get', '/jornadas/2025-04-03')).body.jornada;
    assert.equal(confirmado.estado, 'CERRADO');
    assert.equal(confirmado.cerradoPor, null);
    assert.match(confirmado.justificacionCierre, /automáticamente/);
    assert.equal(await cerrarAutomaticamente('2025-04-03'), 'YA_CONFIRMADO');
  });

  it('calcula la próxima ejecución con la hora de Bogotá', async () => {
    const { msHastaProximaEjecucion } = await import('../src/modulos/jornadas/cierreAutomatico');
    const minuto = 60_000;
    assert.equal(msHastaProximaEjecucion('23:59', Date.parse('2026-12-23T23:00:00-05:00')), 59 * minuto);
    assert.equal(msHastaProximaEjecucion('23:59', Date.parse('2026-12-23T23:59:00-05:00')), 24 * 60 * minuto, 'recién ejecutado: mañana');
    assert.equal(msHastaProximaEjecucion('23:59', Date.parse('2026-12-24T00:10:00-05:00')), (23 * 60 + 49) * minuto);
  });
});

describe('persistencia de los módulos operativos', () => {
  const fecha = '2025-04-07';

  it('guarda y devuelve tiempos, apartados, paradas y novedades, y los refleja en los indicadores', async () => {
    const t = await admin();
    const cat = await api(t, 'get', '/catalogos');
    const franjas = cat.body.franjas.slice(0, 3) as { id: number }[];
    const tiempos = await api(t, 'put', `/jornadas/${fecha}/tiempos`, {
      filas: franjas.map((f) => ({ franjaId: f.id, animalesDia: null, animalesPesados: 60, minutosPesaje: 45, minutosNoPesaje: 15, observaciones: null })),
    });
    assert.equal(tiempos.status, 200, tiempos.text);
    const excedida = await api(t, 'put', `/jornadas/${fecha}/tiempos`, {
      filas: [{ franjaId: franjas[0]!.id, animalesDia: null, animalesPesados: 60, minutosPesaje: 50, minutosNoPesaje: 20, observaciones: null }],
    });
    assert.equal(excedida.status, 400, 'una franja no puede sumar más minutos que su duración');

    assert.equal((await guardarCierre(t, fecha, CIERRE_COMPLETO)).status, 200);
    assert.equal((await api(t, 'post', `/jornadas/${fecha}/apartados`, { hora: '09:30', caliente: 20, cava: 30, observacion: null })).status, 201);
    assert.equal((await api(t, 'post', `/jornadas/${fecha}/paradas`, { tipo: 'MANTENIMIENTO', motivo: 'Ajuste báscula', horaInicio: '10:00', duracionMin: 15, observaciones: null })).status, 201);
    const nov = await api(t, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD);
    assert.equal(nov.status, 201);
    const duplicada = await api(t, 'post', `/jornadas/${fecha}/novedades`, NOVEDAD);
    assert.equal(duplicada.status, 409, 'advierte la novedad duplicada');
    assert.equal((await api(t, 'post', `/jornadas/${fecha}/novedades?forzar=1`, NOVEDAD)).status, 201);

    const d = await api(t, 'get', `/jornadas/${fecha}`);
    assert.equal(d.body.tiempos.filter((x: { animalesPesados: number | null }) => x.animalesPesados !== null).length, 3);
    assert.equal(d.body.apartados.length, 1);
    assert.equal(d.body.paradas.length, 1);
    assert.equal(d.body.novedades.length, 2);
    assert.equal(d.body.jornada.pesadosTotal, 600);

    const periodo = await api(t, 'get', `/indicadores/periodo?desde=${fecha}&hasta=${fecha}`);
    assert.equal(periodo.status, 200, periodo.text);
    assert.equal(periodo.body.totales.animalesPesados, 600, 'animales pesados = total en pie del cierre');
    assert.equal(periodo.body.diasConRegistro, 1);

    const mes = await api(t, 'get', '/jornadas?mes=2025-04');
    assert.equal(mes.status, 200);
    assert.ok(JSON.stringify(mes.body).includes(fecha));

    const novedades = await api(t, 'get', `/novedades?desde=${fecha}&hasta=${fecha}`);
    assert.equal(novedades.body.registros.length, 2);
    assert.equal(novedades.body.resumen.diferenciaKgTotal, -40, 'CBF 4980 − camionero 5000 en cada novedad');
  });

  it('elimina registros de detalle con permiso de edición y lo audita', async () => {
    const t = await admin();
    const d = await api(t, 'get', `/jornadas/${fecha}`);
    const parada = d.body.paradas[0];
    assert.equal((await api(t, 'delete', `/jornadas/${fecha}/paradas/${parada.id}`)).status, 204);
    assert.equal((await api(t, 'get', `/jornadas/${fecha}`)).body.paradas.length, 0);
    const aud = await api(t, 'get', `/jornadas/${fecha}/auditoria`);
    assert.ok(aud.body.some((r: { entidad: string; accion: string }) => r.entidad === 'parada' && r.accion === 'ELIMINAR'));
  });
});

describe('reportes', () => {
  it('genera los 8 reportes en Excel y PDF con contenido válido', async () => {
    const t = await admin();
    assert.equal(TIPOS_REPORTE.length, 8);
    for (const { codigo } of TIPOS_REPORTE) {
      for (const formato of ['xlsx', 'pdf'] as const) {
        const r = await api(t, 'get', `/reportes/${codigo}?desde=2025-03-01&hasta=2025-04-30&formato=${formato}`)
          .buffer(true)
          .parse((res, cb) => {
            const partes: Buffer[] = [];
            res.on('data', (c: Buffer) => partes.push(c));
            res.on('end', () => cb(null, Buffer.concat(partes)));
          });
        assert.equal(r.status, 200, `${codigo} ${formato}`);
        const cuerpo = r.body as Buffer;
        const firma = formato === 'xlsx' ? 'PK' : '%PDF';
        assert.equal(cuerpo.subarray(0, firma.length).toString('latin1'), firma, `${codigo} ${formato}: firma del archivo`);
        assert.match(String(r.headers['content-disposition']), new RegExp(`\\.${formato}"$`));
        if (formato === 'xlsx') {
          const libro = new ExcelJS.Workbook();
          await libro.xlsx.load(cuerpo as unknown as ArrayBuffer);
          assert.ok(libro.worksheets.length > 0, `${codigo}: el libro tiene hojas`);
        }
      }
    }
  });

  it('el cierre diario en Excel contiene los valores registrados', async () => {
    const r = await api(await admin(), 'get', '/reportes/cierre-diario?desde=2025-04-07&hasta=2025-04-07&formato=xlsx')
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (c: Buffer) => partes.push(c));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(r.body as unknown as ArrayBuffer);
    const valores: unknown[] = [];
    libro.eachSheet((ws) => ws.eachRow((fila) => fila.eachCell((c) => valores.push(c.value))));
    assert.ok(valores.includes(1_500_000), 'dinero en caja');
    assert.ok(valores.includes(580), 'total beneficio');
  });

  it('rechaza rangos inválidos y registra la descarga en la auditoría', async () => {
    const t = await admin();
    assert.equal((await api(t, 'get', '/reportes/cierre-diario?desde=2025-05-01&hasta=2025-04-01&formato=pdf')).status, 400);
    assert.equal((await api(t, 'get', '/reportes/inexistente?desde=2025-04-01&hasta=2025-04-30&formato=pdf')).status, 400);
    const hoy = new Date().toISOString().slice(0, 10);
    const aud = await api(t, 'get', `/auditoria?desde=${hoy}&hasta=${hoy}&entidad=reporte`);
    assert.ok(aud.body.total >= 16);
  });
});

describe('importación del Excel histórico', () => {
  /** Hoja con el formato «OP.CORRALES»: fila ACTIVIDADES con TOTAL y una columna por día. */
  async function libroHistorico(): Promise<Buffer> {
    const libro = new ExcelJS.Workbook();
    const ws = libro.addWorksheet('OP.CORRALES06-24');
    const dias = [3, 4, 5, 6].map((d) => new Date(Date.UTC(2024, 5, d)));
    ws.getRow(2).values = ['ACTIVIDADES', 'TOTAL', ...dias];
    const conceptos: [string, number[]][] = [
      ['CODIFICACION INICIAL', [1, 601, 1201, 1801]],
      ['CODIFICACION FINAL', [600, 1200, 1800, 2400]],
      ['PESADOS DE FICHO', [100, 100, 100, 100]],
      ['PESADOS EN PIE TOTAL', [600, 590, 50, 600]],
      ['DINERO EN CAJA', [1_500_000, 1_400_000, 1_300_000, 1_200_000]],
      ['ANIMALES CON MAS DE 24 HORAS', [3, 2, 1, 0]],
      ['ANIMALES CON MAS DE 48 HORAS', [1, 0, 0, 0]],
      ['CAMBIOS DE PESO', [0, 1, 0, 0]],
      ['PESADOS AUTORIZADOS', [2, 2, 2, 2]],
      ['TOTAL BENEFICIO', [580, 570, 560, 550]],
      ['TIEMPO DE CALIBRACION', [10, 10, 10, 10]],
      ['PARADA MTO', [15, 0, 0, 0]],
    ];
    conceptos.forEach(([etiqueta, valores], i) => {
      ws.getRow(3 + i).values = [etiqueta, valores.reduce((a, b) => a + b, 0), ...valores];
    });
    return Buffer.from(await libro.xlsx.writeBuffer());
  }

  it('analiza, clasifica cada día y lo importa con su estado y origen', async () => {
    const t = await admin();
    // Un día ya registrado en la plataforma no se sobrescribe.
    assert.equal((await guardarCierre(t, '2024-06-06', { pesadosFicho: 7 })).status, 200);

    const archivo = await libroHistorico();
    const analisis = await api(t, 'post', '/importacion/analizar')
      .set('content-type', 'application/octet-stream')
      .set('x-nombre-archivo', encodeURIComponent('CIERRE DIARIO PRUEBA.xlsx'))
      .send(archivo);
    assert.equal(analisis.status, 200, analisis.text);
    const a = analisis.body;
    assert.equal(a.hojas[0].tipo, 'CIERRE');
    const dia = (f: string) => a.dias.find((d: { fecha: string }) => d.fecha === f);
    assert.equal(dia('2024-06-03').estadoResultante, 'CONFIRMADO');
    assert.equal(dia('2024-06-03').paradas, 1);
    assert.equal(dia('2024-06-04').estadoResultante, 'CONFIRMADO', 'inconsistencia histórica sin errores');
    assert.ok(dia('2024-06-04').inconsistencias.length > 0);
    assert.equal(dia('2024-06-05').estadoResultante, 'EN_PROCESO', 'total en pie menor que ficho');
    assert.equal(dia('2024-06-06').accion, 'OMITIR');
    assert.equal(a.resumen.diasImportar, 3);

    const r = await api(t, 'post', '/importacion/confirmar', { token: a.token });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual({ dias: r.body.dias, confirmados: r.body.confirmados, enProceso: r.body.enProceso }, { dias: 3, confirmados: 2, enProceso: 1 });

    const d3 = (await api(t, 'get', '/jornadas/2024-06-03')).body;
    assert.equal(d3.jornada.estado, 'CERRADO');
    assert.equal(d3.jornada.origen.archivo, 'CIERRE DIARIO PRUEBA.xlsx');
    assert.equal(d3.paradas[0].duracionMin, 15);
    const d4 = (await api(t, 'get', '/jornadas/2024-06-04')).body;
    assert.equal(d4.jornada.justificacionCierre, 'Inconsistencia histórica importada del Excel; no se modificó.');
    const d5 = (await api(t, 'get', '/jornadas/2024-06-05')).body;
    assert.equal(d5.jornada.estado, 'BORRADOR');
    assert.ok(d5.validacion.errores.length > 0);
    const d6 = (await api(t, 'get', '/jornadas/2024-06-06')).body;
    assert.equal(d6.jornada.origen, null, 'el día existente conserva sus datos');

    assert.equal((await api(t, 'post', '/importacion/confirmar', { token: a.token })).status, 410, 'un análisis solo se confirma una vez');
    const historial = await api(t, 'get', '/importacion');
    assert.equal(historial.body.length, 1);

    const otraVez = await api(t, 'post', '/importacion/analizar').set('content-type', 'application/octet-stream').send(archivo);
    assert.ok(otraVez.body.importadoAntes, 'avisa que el archivo ya se importó');
    assert.equal(otraVez.body.resumen.diasImportar, 0);
  });

  it('rechaza archivos que no son .xlsx', async () => {
    const r = await api(await admin(), 'post', '/importacion/analizar').set('content-type', 'application/octet-stream').send(Buffer.from('no es excel'));
    assert.equal(r.status, 400);
  });
});

describe('integración con WorkColbeef', () => {
  /** Envía un aprovisionamiento firmado como lo hace el portal (HMAC-SHA256 de "<timestamp>.<cuerpo>"). */
  function aprovisionar(datos: Record<string, unknown>, secreto = SECRETO_APROVISIONAMIENTO) {
    const cuerpo = JSON.stringify({ permissions: {}, email: null, active: true, ...datos });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const firma = crypto.createHmac('sha256', secreto).update(`${timestamp}.${cuerpo}`).digest('hex');
    return request(app)
      .post('/api/internal/workcolbeef/users/sync')
      .set('content-type', 'application/json')
      .set('x-workcolbeef-timestamp', timestamp)
      .set('x-workcolbeef-signature', firma)
      .send(cuerpo);
  }

  function ingresar(identidad: { sub: string; username: string; name?: string; email?: string | null }) {
    const codigo = crypto.randomBytes(32).toString('hex');
    codigosPortal.set(codigo, { name: identidad.username, email: null, ...identidad });
    return api(null, 'post', '/auth/sso/workcolbeef', { code: codigo });
  }

  it('expone la dirección del portal para volver a ingresar desde WorkColbeef', async () => {
    const r = await api(null, 'get', '/auth/sso/opciones');
    assert.equal(r.status, 200);
    assert.match(r.body.workcolbeef, /^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('rechaza aprovisionamientos sin firma válida, con datos extra o con un rol inexistente', async () => {
    const base = { workcolbeef_user_id: '900', username: 'firma@colbeef.com', name: 'Firma Prueba', role: 'OPERADOR' };
    assert.equal((await aprovisionar(base, 'otro-secreto-que-no-corresponde-0123456789')).status, 401);
    const sinFirma = await request(app).post('/api/internal/workcolbeef/users/sync').send(base);
    assert.equal(sinFirma.status, 401);
    assert.equal((await aprovisionar({ ...base, extra: 1 })).status, 422);
    const rol = await aprovisionar({ ...base, role: 'NO_EXISTE' });
    assert.equal(rol.status, 422);
    assert.match(rol.body.error, /NO_EXISTE/);
  });

  it('crea el usuario con su rol, ingresa desde el portal y abre la sesión con los permisos del rol', async () => {
    const alta = await aprovisionar({ workcolbeef_user_id: '83', username: 'Bascula@Colbeef.com', name: 'Báscula', email: 'bascula@colbeef.com', role: 'OPERADOR' });
    assert.equal(alta.status, 200, alta.text);
    assert.deepEqual({ ...alta.body, local_user_id: typeof alta.body.local_user_id }, { ok: true, local_user_id: 'number', role: 'OPERADOR', active: true });

    const repetido = await aprovisionar({ workcolbeef_user_id: '83', username: 'bascula@colbeef.com', name: 'Báscula', email: 'bascula@colbeef.com', role: 'OPERADOR' });
    assert.equal(repetido.body.local_user_id, alta.body.local_user_id, 'el aprovisionamiento es idempotente');

    const sinPassword = await api(null, 'post', '/auth/login', { usuario: 'bascula@colbeef.com', password: 'Cualquiera-2026' });
    assert.equal(sinPassword.status, 401, 'un usuario del portal no tiene contraseña local');

    const r = await ingresar({ sub: '83', username: 'bascula@colbeef.com' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.usuario.usuario, 'bascula@colbeef.com');
    assert.equal(r.body.usuario.rol, 'OPERADOR');
    assert.equal(r.body.usuario.debeCambiarPassword, false);
    assert.ok(r.body.usuario.permisos.includes(PERMISOS.OPERACION_REGISTRAR));
    assert.ok(!r.body.usuario.permisos.includes(PERMISOS.CONFIGURACION_ADMIN));
    const yo = await api(r.body.token, 'get', '/auth/me');
    assert.equal(yo.status, 200);

    const hoy = new Date().toISOString().slice(0, 10);
    const auditoria = await api(await admin(), 'get', `/auditoria?desde=${hoy}&hasta=${hoy}&entidad=sesion`);
    assert.equal(auditoria.status, 200, auditoria.text);
    assert.ok(auditoria.body.registros.some((x: { accion: string }) => x.accion === 'LOGIN_WORKCOLBEEF'));
  });

  it('un código inválido o ya usado no abre sesión', async () => {
    const codigo = crypto.randomBytes(32).toString('hex');
    codigosPortal.set(codigo, { sub: '83', username: 'bascula@colbeef.com', name: 'Báscula', email: null });
    assert.equal((await api(null, 'post', '/auth/sso/workcolbeef', { code: codigo })).status, 200);
    assert.equal((await api(null, 'post', '/auth/sso/workcolbeef', { code: codigo })).status, 401, 'el código es de un solo uso');
    assert.equal((await api(null, 'post', '/auth/sso/workcolbeef', { code: 'corto' })).status, 400);
  });

  it('un usuario del portal sin acceso aprovisionado no puede ingresar', async () => {
    const r = await ingresar({ sub: '777', username: 'sin.acceso@colbeef.com' });
    assert.equal(r.status, 403);
  });

  it('vincula una cuenta local existente por usuario y conserva su vínculo', async () => {
    const local = await usuarioCon([PERMISOS.HISTORIAL_VER]);
    const r = await ingresar({ sub: '501', username: local.usuario });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.usuario.id, local.id);
    const otro = await ingresar({ sub: '502', username: local.usuario });
    assert.equal(otro.status, 403, 'una cuenta ya vinculada no se entrega a otra identidad del portal');
    const choque = await aprovisionar({ workcolbeef_user_id: '502', username: local.usuario, name: 'Otro', role: 'OPERADOR' });
    assert.equal(choque.status, 409);
  });

  it('cambiar el rol o quitar el acceso desde el portal cierra las sesiones abiertas', async () => {
    const sesion = (await ingresar({ sub: '83', username: 'bascula@colbeef.com' })).body.token as string;
    const supervisor = await aprovisionar({ workcolbeef_user_id: '83', username: 'bascula@colbeef.com', name: 'Báscula', role: 'SUPERVISOR' });
    assert.equal(supervisor.body.role, 'SUPERVISOR');
    assert.equal((await api(sesion, 'get', '/auth/me')).status, 401);

    const nueva = await ingresar({ sub: '83', username: 'bascula@colbeef.com' });
    assert.equal(nueva.body.usuario.rol, 'SUPERVISOR');
    const baja = await aprovisionar({ workcolbeef_user_id: '83', username: 'bascula@colbeef.com', name: 'Báscula', role: 'SUPERVISOR', active: false });
    assert.equal(baja.status, 200, baja.text);
    assert.equal(baja.body.active, false);
    assert.equal((await api(nueva.body.token, 'get', '/auth/me')).status, 401);
    assert.equal((await ingresar({ sub: '83', username: 'bascula@colbeef.com' })).status, 403);
  });

  it('no permite que el portal deje la aplicación sin administrador', async () => {
    const vincular = await aprovisionar({ workcolbeef_user_id: '1', username: 'admin', name: 'Administrador', role: 'ADMIN' });
    assert.equal(vincular.status, 200, vincular.text);
    const bajarAdmin = await aprovisionar({ workcolbeef_user_id: '1', username: 'admin', name: 'Administrador', role: 'OPERADOR' });
    assert.equal(bajarAdmin.status, 409);
    assert.equal((await api(null, 'post', '/auth/login', { usuario: 'admin', password: PASSWORD_ADMIN })).status, 200, 'el respaldo local sigue funcionando');
  });
});
