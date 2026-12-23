import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { config } from '../config';
import { ejecutar } from '../db/pool';
import type { AdaptadorAuth } from './tipos';
import { aSesion, buscarPorId, buscarPorUsuario } from './usuariosRepositorio';

/** Hash de referencia para que el tiempo de respuesta no revele si el usuario existe. */
const HASH_FICTICIO = bcrypt.hashSync('usuario-inexistente', 10);

export const adaptadorLocal: AdaptadorAuth = {
  nombre: 'local',

  async login(usuario, password) {
    const fila = await buscarPorUsuario(usuario);
    const valida = await bcrypt.compare(password, fila?.password_hash ?? HASH_FICTICIO);
    if (!fila?.password_hash || !valida) return null;
    const token = jwt.sign({ sub: String(fila.id), tv: fila.token_version }, config.auth.jwtSecreto, {
      expiresIn: config.auth.jwtExpira as SignOptions['expiresIn'],
    });
    await ejecutar('UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = ?', [fila.id]);
    return { token, usuario: await aSesion(fila) };
  },

  async autenticar(token) {
    try {
      const datos = jwt.verify(token, config.auth.jwtSecreto);
      const id = typeof datos === 'object' ? Number(datos.sub) : NaN;
      if (!Number.isInteger(id)) return null;
      const fila = await buscarPorId(id);
      // Cambiar la contraseña, el rol o desactivar al usuario invalida los tokens emitidos antes.
      if (!fila || typeof datos !== 'object' || datos.tv !== fila.token_version) return null;
      return aSesion(fila);
    } catch {
      return null;
    }
  },
};
