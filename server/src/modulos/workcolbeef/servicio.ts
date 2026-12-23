import crypto from 'node:crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { SELECT_USUARIO, type FilaUsuario } from '../../auth/usuariosRepositorio';
import { config } from '../../config';
import { consultar, ejecutar, enTransaccion } from '../../db/pool';
import { HttpError } from '../../http/errores';
import { registrarAuditoria } from '../auditoria/repositorio';
import { asegurarAdministrador } from '../usuarios/rutas';

export interface IdentidadWorkColbeef {
  sub: string;
  usuario: string;
  nombre: string;
  email: string | null;
}

/** Canjea el código de un solo uso con el portal (servidor a servidor) y devuelve la identidad del usuario. */
export async function canjearCodigo(codigo: string): Promise<IdentidadWorkColbeef> {
  const sso = config.workcolbeef.sso;
  if (!sso.completo) throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'El ingreso desde WorkColbeef no está habilitado en este servidor.');
  let respuesta: Response;
  try {
    respuesta = await fetch(`${sso.urlPortal}${sso.rutaCanje}`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(sso.timeoutSegundos * 1000),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-SSO-Client-Id': sso.clienteId,
        'X-SSO-Client-Secret': sso.clienteSecreto,
      },
      body: JSON.stringify({ code: codigo, audience: sso.audiencia }),
    });
  } catch {
    throw new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'WorkColbeef no está disponible. Intente de nuevo en unos minutos.');
  }
  const datos = (await respuesta.json().catch(() => null)) as Record<string, unknown> | null;
  if (!respuesta.ok || !datos || datos.active !== true || !['string', 'number'].includes(typeof datos.sub) || typeof datos.username !== 'string') {
    throw new HttpError(401, 'NO_AUTENTICADO', 'WorkColbeef no autorizó el ingreso. Vuelva a abrir la aplicación desde el portal.');
  }
  const sub = String(datos.sub).trim();
  const usuario = datos.username.trim().toLowerCase();
  if (!sub || sub.length > 100 || !usuario || usuario.length > 255) {
    throw new HttpError(401, 'NO_AUTENTICADO', 'La identidad recibida de WorkColbeef no es válida.');
  }
  const nombre = typeof datos.name === 'string' && datos.name.trim() ? datos.name.trim() : usuario;
  const email = typeof datos.email === 'string' && datos.email.trim() ? datos.email.trim().toLowerCase() : null;
  return { sub, usuario, nombre, email };
}

/** Usuarios locales que coinciden por nombre de usuario o correo (como máximo 2, para detectar ambigüedad). */
const candidatos = (usuario: string, email: string | null, conn: PoolConnection, soloActivos: boolean) =>
  consultar<FilaUsuario>(
    `${SELECT_USUARIO} WHERE u.usuario IN (?, ?) ${soloActivos ? 'AND u.activo = 1' : ''} LIMIT 2 FOR UPDATE`,
    [usuario, email ?? usuario],
    conn,
  );

/**
 * Ubica al usuario local de la identidad: primero por el vínculo `external_id`; si aún no existe,
 * por coincidencia única de usuario o correo, y en ese caso guarda el vínculo. El ingreso no crea usuarios:
 * las altas llegan por el aprovisionamiento del portal.
 */
export function resolverUsuario(identidad: IdentidadWorkColbeef): Promise<FilaUsuario | null> {
  return enTransaccion(async (conn) => {
    const [vinculado] = await consultar<FilaUsuario>(`${SELECT_USUARIO} WHERE u.external_id = ? FOR UPDATE`, [identidad.sub], conn);
    if (vinculado) return vinculado.activo ? vinculado : null;
    const encontrados = await candidatos(identidad.usuario, identidad.email, conn, true);
    const [unico] = encontrados;
    if (encontrados.length !== 1 || !unico || (unico.external_id && unico.external_id !== identidad.sub)) return null;
    const r = await ejecutar('UPDATE usuarios SET external_id = ? WHERE id = ? AND (external_id IS NULL OR external_id = ?)', [identidad.sub, unico.id, identidad.sub], conn);
    return r.affectedRows === 1 ? { ...unico, external_id: identidad.sub } : null;
  });
}

/** Verifica la firma HMAC-SHA256 de `"<timestamp>.<cuerpo>"` con una tolerancia de 5 minutos. */
export function firmaValida(cuerpo: string, timestamp: string, firma: string, ahora = Math.floor(Date.now() / 1000)): boolean {
  const secreto = config.workcolbeef.secretoAprovisionamiento;
  if (secreto.length < 32 || !/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(firma) || Math.abs(ahora - Number(timestamp)) > 300) {
    return false;
  }
  const esperada = crypto.createHmac('sha256', secreto).update(`${timestamp}.${cuerpo}`).digest();
  const recibida = Buffer.from(firma, 'hex');
  return recibida.length === esperada.length && crypto.timingSafeEqual(recibida, esperada);
}

export const aprovisionamientoSchema = z.strictObject({
  workcolbeef_user_id: z.string().trim().min(1).max(100),
  username: z.string().trim().toLowerCase().min(3).max(60),
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().toLowerCase().max(255).nullable(),
  role: z.string().trim().min(1).max(30),
  permissions: z.strictObject({}),
  active: z.boolean(),
});
export type DatosAprovisionamiento = z.infer<typeof aprovisionamientoSchema>;

const conflicto = () => new HttpError(409, 'CONFLICTO', 'El usuario o correo ya pertenece a otra cuenta de Báscula.');

/**
 * Alta, cambio o baja de un usuario ordenada por WorkColbeef. Es idempotente: el vínculo es `external_id`.
 * Los permisos efectivos salen del rol local (OPERADOR, SUPERVISOR, ADMIN…), igual que para los usuarios locales.
 */
export function aprovisionar(datos: DatosAprovisionamiento, ip: string | null) {
  return enTransaccion(async (conn) => {
    const [rol] = await consultar<RowDataPacket & { id: number; codigo: string; nombre: string }>(
      'SELECT id, codigo, nombre FROM roles WHERE codigo = ?',
      [datos.role.toUpperCase()],
      conn,
    );
    if (!rol) throw new HttpError(422, 'VALIDACION', `El rol «${datos.role}» no existe en Báscula.`);

    let [local] = await consultar<FilaUsuario>(`${SELECT_USUARIO} WHERE u.external_id = ? FOR UPDATE`, [datos.workcolbeef_user_id], conn);
    if (!local) {
      const encontrados = await candidatos(datos.username, datos.email, conn, false);
      if (encontrados.length > 1) throw conflicto();
      local = encontrados[0];
    }
    if (local?.external_id && local.external_id !== datos.workcolbeef_user_id) throw conflicto();

    let id: number;
    try {
      if (local) {
        id = local.id;
        await ejecutar(
          // MySQL asigna de izquierda a derecha: token_version debe compararse antes de actualizar rol y estado.
          `UPDATE usuarios SET token_version = token_version + IF(activo <> ? OR rol_id <> ?, 1, 0),
             usuario = ?, nombre = ?, rol_id = ?, activo = ?, external_id = ?, debe_cambiar_password = 0 WHERE id = ?`,
          [datos.active, rol.id, datos.username, datos.name, rol.id, datos.active, datos.workcolbeef_user_id, id],
          conn,
        );
        await asegurarAdministrador(conn);
      } else {
        const r = await ejecutar(
          'INSERT INTO usuarios (usuario, nombre, password_hash, external_id, rol_id, activo, debe_cambiar_password) VALUES (?, ?, NULL, ?, ?, ?, 0)',
          [datos.username, datos.name, datos.workcolbeef_user_id, rol.id, datos.active],
          conn,
        );
        id = r.insertId;
      }
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw conflicto();
      throw err;
    }

    await registrarAuditoria(
      {
        entidad: 'usuario',
        entidadId: id,
        accion: 'APROVISIONAR',
        actor: { id: null, ip },
        antes: local ? { usuario: local.usuario, nombre: local.nombre, rol: local.rol, activo: !!local.activo } : null,
        despues: { usuario: datos.username, nombre: datos.name, rol: rol.codigo, activo: datos.active },
        detalle: { fuente: 'WorkColbeef', workcolbeefUserId: datos.workcolbeef_user_id },
      },
      conn,
    );
    return { ok: true, local_user_id: id, role: rol.codigo, active: datos.active };
  });
}
