import type { UsuarioSesion } from '@corrales/shared';

/**
 * Punto de integración con WorkColbeef: cada proveedor de identidad implementa este contrato
 * y el resto de la aplicación solo trabaja con `UsuarioSesion` y sus permisos.
 */
export interface AdaptadorAuth {
  readonly nombre: string;
  /** Solo los proveedores que gestionan credenciales propias exponen login. */
  login?(usuario: string, password: string): Promise<{ token: string; usuario: UsuarioSesion } | null>;
  autenticar(token: string): Promise<UsuarioSesion | null>;
}

/** Usuario autenticado de la petición, con la IP de origen para la auditoría. */
export type UsuarioPeticion = UsuarioSesion & { ip: string | null };

declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioPeticion;
      /** Cuerpo JSON tal como llegó: la firma HMAC de WorkColbeef se calcula sobre estos bytes. */
      cuerpoCrudo?: string;
    }
  }
}
