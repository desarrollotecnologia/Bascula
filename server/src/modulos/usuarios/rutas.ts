import bcrypt from 'bcryptjs';
import { Router, type Request } from 'express';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import {
  PERMISOS,
  restablecerPasswordSchema,
  rolPermisosSchema,
  rolSchema,
  usuarioActualizarSchema,
  usuarioCrearSchema,
  type Permiso,
  type RolResumen,
  type UsuarioAdmin,
} from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { consultar, ejecutar, enTransaccion, type Ejecutor } from '../../db/pool';
import { HttpError, validar } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';

export const rutasUsuarios = Router();
rutasUsuarios.use(requierePermiso(PERMISOS.CONFIGURACION_ADMIN));

const idDe = (req: Request) => validar(z.coerce.number().int().positive(), req.params.id);

interface FilaUsuarioAdmin extends RowDataPacket {
  id: number;
  usuario: string;
  nombre: string;
  rol_id: number;
  rol: string;
  activo: number;
  debe_cambiar_password: number;
  ultimo_acceso: string | null;
  creado_en: string;
}

const aUsuario = (f: FilaUsuarioAdmin): UsuarioAdmin => ({
  id: f.id,
  usuario: f.usuario,
  nombre: f.nombre,
  rolId: f.rol_id,
  rol: f.rol,
  activo: !!f.activo,
  debeCambiarPassword: !!f.debe_cambiar_password,
  ultimoAcceso: f.ultimo_acceso,
  creadoEn: f.creado_en,
});

const SELECT_USUARIOS = `SELECT u.id, u.usuario, u.nombre, u.rol_id, r.nombre AS rol, u.activo, u.debe_cambiar_password,
  u.ultimo_acceso, u.creado_en FROM usuarios u JOIN roles r ON r.id = u.rol_id`;

async function obtenerUsuario(id: number, ejecutor: Ejecutor): Promise<UsuarioAdmin> {
  const [fila] = await consultar<FilaUsuarioAdmin>(`${SELECT_USUARIOS} WHERE u.id = ? FOR UPDATE`, [id], ejecutor);
  if (!fila) throw new HttpError(404, 'NO_ENCONTRADO', 'El usuario no existe.');
  return aUsuario(fila);
}

/** Impide dejar la aplicación sin ningún usuario activo capaz de administrarla. */
export async function asegurarAdministrador(conn: PoolConnection) {
  const [conteo] = await consultar<RowDataPacket & { n: number }>(
    `SELECT COUNT(*) AS n FROM usuarios u JOIN rol_permisos rp ON rp.rol_id = u.rol_id
     WHERE u.activo = 1 AND rp.permiso_codigo = ?`,
    [PERMISOS.CONFIGURACION_ADMIN],
    conn,
  );
  if (Number(conteo?.n ?? 0) === 0) {
    throw new HttpError(409, 'CONFLICTO', 'Debe quedar al menos un usuario activo con permiso para administrar la configuración.');
  }
}

async function rolExiste(rolId: number, ejecutor: Ejecutor) {
  const [rol] = await consultar<RowDataPacket>('SELECT id FROM roles WHERE id = ?', [rolId], ejecutor);
  if (!rol) throw new HttpError(400, 'VALIDACION', 'El rol no existe.', [{ campo: 'rolId', mensaje: 'El rol no existe.' }]);
}

rutasUsuarios.get('/usuarios', async (_req, res) => {
  res.json((await consultar<FilaUsuarioAdmin>(`${SELECT_USUARIOS} ORDER BY u.activo DESC, u.nombre`)).map(aUsuario));
});

rutasUsuarios.post('/usuarios', async (req, res) => {
  const datos = validar(usuarioCrearSchema, req.body);
  const usuario = await enTransaccion(async (conn) => {
    await rolExiste(datos.rolId, conn);
    const [existe] = await consultar<RowDataPacket>('SELECT id FROM usuarios WHERE usuario = ?', [datos.usuario], conn);
    if (existe) throw new HttpError(409, 'DUPLICADO', `Ya existe el usuario «${datos.usuario}».`);
    const r = await ejecutar(
      'INSERT INTO usuarios (usuario, nombre, password_hash, rol_id, debe_cambiar_password) VALUES (?, ?, ?, ?, 1)',
      [datos.usuario, datos.nombre, await bcrypt.hash(datos.password, 10), datos.rolId],
      conn,
    );
    const creado = await obtenerUsuario(r.insertId, conn);
    await registrarAuditoria(
      { entidad: 'usuario', entidadId: creado.id, accion: 'CREAR', actor: req.usuario!, antes: null, despues: { usuario: creado.usuario, nombre: creado.nombre, rol: creado.rol, activo: true } },
      conn,
    );
    return creado;
  });
  res.status(201).json(usuario);
});

rutasUsuarios.put('/usuarios/:id', async (req, res) => {
  const id = idDe(req);
  const datos = validar(usuarioActualizarSchema, req.body);
  if (id === req.usuario!.id && !datos.activo) throw new HttpError(409, 'CONFLICTO', 'No puede desactivar su propio usuario.');
  const usuario = await enTransaccion(async (conn) => {
    await rolExiste(datos.rolId, conn);
    const antes = await obtenerUsuario(id, conn);
    await ejecutar(
      // MySQL asigna de izquierda a derecha: token_version debe compararse antes de actualizar rol y estado.
      `UPDATE usuarios SET token_version = token_version + IF(activo <> ? OR rol_id <> ?, 1, 0),
         nombre = ?, rol_id = ?, activo = ? WHERE id = ?`,
      [datos.activo, datos.rolId, datos.nombre, datos.rolId, datos.activo, id],
      conn,
    );
    await asegurarAdministrador(conn);
    const despues = await obtenerUsuario(id, conn);
    const vista = (u: UsuarioAdmin) => ({ nombre: u.nombre, rol: u.rol, activo: u.activo });
    await registrarAuditoria({ entidad: 'usuario', entidadId: id, accion: 'ACTUALIZAR', actor: req.usuario!, antes: vista(antes), despues: vista(despues), detalle: { usuario: antes.usuario } }, conn);
    return despues;
  });
  res.json(usuario);
});

rutasUsuarios.post('/usuarios/:id/password', async (req, res) => {
  const id = idDe(req);
  const { password } = validar(restablecerPasswordSchema, req.body);
  await enTransaccion(async (conn) => {
    const u = await obtenerUsuario(id, conn);
    await ejecutar(
      'UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 1, token_version = token_version + 1 WHERE id = ?',
      [await bcrypt.hash(password, 10), id],
      conn,
    );
    await registrarAuditoria({ entidad: 'usuario', entidadId: id, accion: 'RESTABLECER_PASSWORD', actor: req.usuario!, detalle: { usuario: u.usuario } }, conn);
  });
  res.status(204).end();
});

// ---------------------------------------------------------------- Roles y matriz de permisos
async function listarRoles(ejecutor?: Ejecutor): Promise<RolResumen[]> {
  const roles = await consultar<RowDataPacket & { id: number; codigo: string; nombre: string; usuarios: number }>(
    `SELECT r.id, r.codigo, r.nombre, (SELECT COUNT(*) FROM usuarios u WHERE u.rol_id = r.id) AS usuarios FROM roles r ORDER BY r.id`,
    [],
    ejecutor,
  );
  const permisos = await consultar<RowDataPacket & { rol_id: number; permiso_codigo: Permiso }>('SELECT rol_id, permiso_codigo FROM rol_permisos', [], ejecutor);
  return roles.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    nombre: r.nombre,
    usuarios: Number(r.usuarios),
    permisos: permisos.filter((p) => p.rol_id === r.id).map((p) => p.permiso_codigo),
  }));
}

rutasUsuarios.get('/roles', async (_req, res) => {
  res.json(await listarRoles());
});

rutasUsuarios.post('/roles', async (req, res) => {
  const datos = validar(rolSchema, req.body);
  const rol = await enTransaccion(async (conn) => {
    const [existe] = await consultar<RowDataPacket>('SELECT id FROM roles WHERE codigo = ?', [datos.codigo], conn);
    if (existe) throw new HttpError(409, 'DUPLICADO', `Ya existe el rol ${datos.codigo}.`);
    const r = await ejecutar('INSERT INTO roles (codigo, nombre) VALUES (?, ?)', [datos.codigo, datos.nombre], conn);
    await registrarAuditoria({ entidad: 'rol', entidadId: r.insertId, accion: 'CREAR', actor: req.usuario!, antes: null, despues: datos }, conn);
    return (await listarRoles(conn)).find((x) => x.id === r.insertId)!;
  });
  res.status(201).json(rol);
});

rutasUsuarios.put('/roles/:id/permisos', async (req, res) => {
  const id = idDe(req);
  const { permisos } = validar(rolPermisosSchema, req.body);
  const rol = await enTransaccion(async (conn) => {
    const antes = (await listarRoles(conn)).find((r) => r.id === id);
    if (!antes) throw new HttpError(404, 'NO_ENCONTRADO', 'El rol no existe.');
    if (antes.codigo === 'ADMIN') throw new HttpError(409, 'CONFLICTO', 'El rol Administrador siempre conserva todos los permisos.');
    await ejecutar('DELETE FROM rol_permisos WHERE rol_id = ?', [id], conn);
    const unicos = [...new Set(permisos)];
    if (unicos.length) {
      await ejecutar('INSERT INTO rol_permisos (rol_id, permiso_codigo) VALUES ?', [unicos.map((p) => [id, p])], conn);
    }
    await asegurarAdministrador(conn);
    const despues = (await listarRoles(conn)).find((r) => r.id === id)!;
    await registrarAuditoria(
      {
        entidad: 'rol',
        entidadId: id,
        accion: 'ACTUALIZAR_PERMISOS',
        actor: req.usuario!,
        antes: { permisos: [...antes.permisos].sort() },
        despues: { permisos: [...despues.permisos].sort() },
        detalle: { rol: antes.codigo },
      },
      conn,
    );
    return despues;
  });
  res.json(rol);
});

rutasUsuarios.delete('/roles/:id', async (req, res) => {
  const id = idDe(req);
  await enTransaccion(async (conn) => {
    const rol = (await listarRoles(conn)).find((r) => r.id === id);
    if (!rol) throw new HttpError(404, 'NO_ENCONTRADO', 'El rol no existe.');
    if (rol.usuarios > 0) throw new HttpError(409, 'CONFLICTO', `El rol tiene ${rol.usuarios} usuario(s) asignado(s). Reasígnelos antes de eliminarlo.`);
    if (rol.codigo === 'ADMIN') throw new HttpError(409, 'CONFLICTO', 'El rol Administrador no se puede eliminar.');
    await ejecutar('DELETE FROM roles WHERE id = ?', [id], conn);
    await registrarAuditoria({ entidad: 'rol', entidadId: id, accion: 'ELIMINAR', actor: req.usuario!, antes: { codigo: rol.codigo, nombre: rol.nombre, permisos: rol.permisos }, despues: null }, conn);
  });
  res.status(204).end();
});
