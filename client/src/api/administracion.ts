import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  PaginaAuditoria,
  Permiso,
  RolResumen,
  UsuarioAdmin,
} from '@corrales/shared';
import { api } from './cliente';

export const clavesAdmin = {
  usuarios: ['admin', 'usuarios'] as const,
  roles: ['admin', 'roles'] as const,
  auditoria: (f: Record<string, string>) => ['admin', 'auditoria', f] as const,
};

export const useUsuarios = () => useQuery({ queryKey: clavesAdmin.usuarios, queryFn: () => api<UsuarioAdmin[]>('/administracion/usuarios') });
export const useRoles = () => useQuery({ queryKey: clavesAdmin.roles, queryFn: () => api<RolResumen[]>('/administracion/roles') });

export const crearUsuario = (d: { usuario: string; nombre: string; rolId: number; password: string }) =>
  api<UsuarioAdmin>('/administracion/usuarios', { metodo: 'POST', cuerpo: d });
export const actualizarUsuario = (id: number, d: { nombre: string; rolId: number; activo: boolean }) =>
  api<UsuarioAdmin>(`/administracion/usuarios/${id}`, { metodo: 'PUT', cuerpo: d });
export const restablecerPassword = (id: number, password: string) =>
  api<void>(`/administracion/usuarios/${id}/password`, { metodo: 'POST', cuerpo: { password } });

export const crearRol = (d: { codigo: string; nombre: string }) => api<RolResumen>('/administracion/roles', { metodo: 'POST', cuerpo: d });
export const guardarPermisosRol = (id: number, permisos: Permiso[]) =>
  api<RolResumen>(`/administracion/roles/${id}/permisos`, { metodo: 'PUT', cuerpo: { permisos } });
export const eliminarRol = (id: number) => api<void>(`/administracion/roles/${id}`, { metodo: 'DELETE' });

export const useAuditoria = (f: Record<string, string>) =>
  useQuery({
    queryKey: clavesAdmin.auditoria(f),
    queryFn: () => api<PaginaAuditoria>(`/auditoria?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`),
    placeholderData: keepPreviousData,
  });
