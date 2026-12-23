import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';

/** Dirección del portal WorkColbeef, o `null` si este servidor no tiene habilitado el ingreso desde el portal. */
export function useUrlWorkColbeef(): string | null {
  const { data } = useQuery({
    queryKey: ['workcolbeef-opciones'],
    queryFn: () => api<{ workcolbeef: string | null }>('/auth/sso/opciones'),
    staleTime: Infinity,
  });
  return data?.workcolbeef ?? null;
}
