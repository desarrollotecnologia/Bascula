import type { RowDataPacket } from 'mysql2/promise';
import type { Permiso, UsuarioSesion } from '@corrales/shared';
import { consultar } from '../db/pool';

export interface FilaUsuario extends RowDataPacket {
  id: number;
  usuario: string;
  nombre: string;
  password_hash: string | null;
  rol: string;
  rol_id: number;
  activo: number;
  token_version: number;
  debe_cambiar_password: number;
}

const SELECT_USUARIO = `
  SELECT u.id, u.usuario, u.nombre, u.password_hash, u.activo, u.rol_id, u.token_version, u.debe_cambiar_password,
         r.codigo AS rol
  FROM usuarios u JOIN roles r ON r.id = u.rol_id`;

/** Solo devuelve usuarios activos: un usuario desactivado no puede iniciar sesión ni usar un token vigente. */
async function buscarUno(condicion: string, valor: unknown): Promise<FilaUsuario | null> {
  const [fila] = await consultar<FilaUsuario>(`${SELECT_USUARIO} WHERE ${condicion} LIMIT 1`, [valor]);
  return fila && fila.activo ? fila : null;
}

export const buscarPorUsuario = (usuario: string) => buscarUno('u.usuario = ?', usuario.trim().toLowerCase());
export const buscarPorId = (id: number) => buscarUno('u.id = ?', id);
export const buscarPorIdExterno = (externo: string) => buscarUno('u.external_id = ?', externo);

export async function aSesion(fila: FilaUsuario): Promise<UsuarioSesion> {
  const permisos = await consultar<RowDataPacket & { permiso_codigo: Permiso }>(
    'SELECT permiso_codigo FROM rol_permisos WHERE rol_id = ? ORDER BY permiso_codigo',
    [fila.rol_id],
  );
  return {
    id: fila.id,
    usuario: fila.usuario,
    nombre: fila.nombre,
    rol: fila.rol,
    permisos: permisos.map((p) => p.permiso_codigo),
    debeCambiarPassword: !!fila.debe_cambiar_password,
  };
}
