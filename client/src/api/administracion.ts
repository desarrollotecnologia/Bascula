import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  AnalisisImportacion,
  ImportacionRegistrada,
  OpcionesAnalisis,
  PaginaAuditoria,
  Permiso,
  ResultadoImportacion,
  RolResumen,
  UsuarioAdmin,
} from '@corrales/shared';
import { api } from './cliente';

export const clavesAdmin = {
  usuarios: ['admin', 'usuarios'] as const,
  roles: ['admin', 'roles'] as const,
  importaciones: ['admin', 'importaciones'] as const,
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

export const useImportaciones = () =>
  useQuery({ queryKey: clavesAdmin.importaciones, queryFn: () => api<ImportacionRegistrada[]>('/importacion') });

export const analizarExcel = (archivo: File, opciones: OpcionesAnalisis) =>
  api<AnalisisImportacion>(`/importacion/analizar?opciones=${encodeURIComponent(JSON.stringify(opciones))}`, {
    metodo: 'POST',
    binario: archivo,
    encabezados: { 'x-nombre-archivo': encodeURIComponent(archivo.name) },
  });

export const confirmarImportacion = (token: string) => api<ResultadoImportacion>('/importacion/confirmar', { metodo: 'POST', cuerpo: { token } });
