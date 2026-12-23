import jwt from 'jsonwebtoken';
import { config } from '../config';
import type { AdaptadorAuth } from './tipos';
import { aSesion, buscarPorIdExterno } from './usuariosRepositorio';

/**
 * Valida el token emitido por WorkColbeef y lo asocia al usuario local por `usuarios.external_id`.
 * Los roles y permisos de este módulo se siguen administrando en las tablas locales hasta que
 * WorkColbeef exponga los suyos; en ese momento solo cambia `aSesion`.
 */
export const adaptadorWorkColbeef: AdaptadorAuth = {
  nombre: 'workcolbeef',

  async autenticar(token) {
    const { secreto, emisor, claimUsuario } = config.auth.workcolbeef;
    if (!secreto) throw new Error('WORKCOLBEEF_JWT_SECRET no está configurado.');
    try {
      const datos = jwt.verify(token, secreto, emisor ? { issuer: emisor } : undefined);
      if (typeof datos !== 'object') return null;
      const externo = datos[claimUsuario];
      if (typeof externo !== 'string' && typeof externo !== 'number') return null;
      const fila = await buscarPorIdExterno(String(externo));
      return fila ? aSesion(fila) : null;
    } catch {
      return null;
    }
  },
};
