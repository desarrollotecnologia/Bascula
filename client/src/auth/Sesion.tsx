import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Permiso, UsuarioSesion } from '@corrales/shared';
import { api, guardarToken, obtenerToken, registrarAlExigirCambioPassword, registrarAlExpirarSesion } from '../api/cliente';

/** Minutos sin actividad tras los cuales se cierra la sesión. */
export const MINUTOS_INACTIVIDAD = 30;
const CLAVE_ACTIVIDAD = 'corrales.ultimaActividad';
const EVENTOS_ACTIVIDAD = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

interface ContextoSesion {
  usuario: UsuarioSesion | null;
  cargando: boolean;
  /** Motivo del último cierre de sesión automático (se muestra en el inicio de sesión). */
  motivoSalida: string | null;
  iniciar(usuario: string, password: string): Promise<void>;
  /** Abre la sesión con el código de un solo uso que envía WorkColbeef. */
  iniciarConWorkColbeef(codigo: string): Promise<void>;
  /** Reemplaza la sesión tras cambiar la contraseña (el servidor emite un token nuevo). */
  renovar(token: string, usuario: UsuarioSesion): void;
  salir(motivo?: string): void;
  puede(permiso: Permiso): boolean;
}

const Contexto = createContext<ContextoSesion | null>(null);

const marcarActividad = () => localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now()));
const inactivo = () => Date.now() - Number(localStorage.getItem(CLAVE_ACTIVIDAD) ?? Date.now()) > MINUTOS_INACTIVIDAD * 60_000;

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [motivoSalida, setMotivoSalida] = useState<string | null>(null);

  const salir = useCallback((motivo?: string) => {
    guardarToken(null);
    localStorage.removeItem(CLAVE_ACTIVIDAD);
    setUsuario(null);
    setMotivoSalida(motivo ?? null);
  }, []);

  useEffect(() => {
    registrarAlExpirarSesion(() => salir('Su sesión venció o fue cerrada. Inicie sesión de nuevo.'));
    registrarAlExigirCambioPassword(() => setUsuario((u) => (u ? { ...u, debeCambiarPassword: true } : u)));
    if (!obtenerToken()) {
      setCargando(false);
      return;
    }
    if (inactivo()) {
      salir(`La sesión se cerró tras ${MINUTOS_INACTIVIDAD} minutos sin actividad.`);
      setCargando(false);
      return;
    }
    api<{ usuario: UsuarioSesion }>('/auth/me')
      .then((r) => {
        marcarActividad();
        setUsuario(r.usuario);
      })
      .catch(() => salir())
      .finally(() => setCargando(false));
  }, [salir]);

  // Cierre por inactividad: la última actividad se comparte entre pestañas por localStorage.
  useEffect(() => {
    if (!usuario) return;
    let ultima = 0;
    const alActuar = () => {
      if (Date.now() - ultima < 5_000) return;
      ultima = Date.now();
      marcarActividad();
    };
    for (const e of EVENTOS_ACTIVIDAD) window.addEventListener(e, alActuar, { passive: true });
    const revisar = window.setInterval(() => {
      if (inactivo()) salir(`La sesión se cerró tras ${MINUTOS_INACTIVIDAD} minutos sin actividad.`);
    }, 30_000);
    const alCambiarAlmacen = (e: StorageEvent) => {
      if (e.key === 'corrales.token' && !e.newValue) salir();
    };
    window.addEventListener('storage', alCambiarAlmacen);
    return () => {
      for (const e of EVENTOS_ACTIVIDAD) window.removeEventListener(e, alActuar);
      window.clearInterval(revisar);
      window.removeEventListener('storage', alCambiarAlmacen);
    };
  }, [usuario, salir]);

  const abrir = useCallback((r: { token: string; usuario: UsuarioSesion }) => {
    guardarToken(r.token);
    marcarActividad();
    setMotivoSalida(null);
    setUsuario(r.usuario);
  }, []);

  const iniciar = useCallback(
    async (u: string, password: string) => abrir(await api('/auth/login', { metodo: 'POST', cuerpo: { usuario: u, password } })),
    [abrir],
  );

  const iniciarConWorkColbeef = useCallback(
    async (codigo: string) => abrir(await api('/auth/sso/workcolbeef', { metodo: 'POST', cuerpo: { code: codigo } })),
    [abrir],
  );

  const renovar = useCallback((token: string, u: UsuarioSesion) => {
    guardarToken(token);
    marcarActividad();
    setUsuario(u);
  }, []);

  const valor = useMemo<ContextoSesion>(
    () => ({ usuario, cargando, motivoSalida, iniciar, iniciarConWorkColbeef, renovar, salir, puede: (p) => !!usuario?.permisos.includes(p) }),
    [usuario, cargando, motivoSalida, iniciar, iniciarConWorkColbeef, renovar, salir],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useSesion debe usarse dentro de ProveedorSesion');
  return c;
}
