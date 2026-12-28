import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { PERMISOS, PERMISOS_VER_JORNADA, type DetalleJornada, type Permiso } from '@corrales/shared';
import { useJornada } from '../api/jornadas';
import { useSesion } from '../auth/Sesion';
import { useFechaTrabajo } from '../hooks/fechaTrabajo';
import { Icono, type NombreIcono } from './Icono';

export const SECCIONES_DIA = ['cierre', 'apartado', 'tiempos', 'paradas', 'novedades'] as const;
export type SeccionDia = (typeof SECCIONES_DIA)[number];

interface ItemMenu {
  id: string;
  titulo: string;
  icono: NombreIcono;
  ruta: (fecha: string) => string;
  contador?: (d: DetalleJornada) => { valor: string; tipo: 'ok' | 'pendiente' | 'neutro' } | null;
  /** Permisos que dan acceso (cualquiera de ellos). Sin permisos = visible para todos. */
  permisos?: Permiso[];
}

const GRUPOS: { titulo?: string; items: ItemMenu[] }[] = [
  { items: [{ id: '', titulo: 'Inicio', icono: 'inicio', ruta: () => '/' }] },
  {
    titulo: 'Operación del día',
    items: [
      {
        id: 'cierre',
        titulo: 'Cierre diario',
        icono: 'cierre',
        ruta: (f) => `/cierre/${f}`,
        permisos: PERMISOS_VER_JORNADA,
        contador: (d) =>
          d.jornada?.estado === 'CERRADO'
            ? { valor: '✓', tipo: 'ok' }
            : d.validacion.errores.length
              ? { valor: String(d.validacion.errores.length), tipo: 'pendiente' }
              : { valor: '✓', tipo: 'ok' },
      },
      { id: 'apartado', titulo: 'Apartado de corrales', icono: 'apartado', ruta: (f) => `/apartado/${f}`, permisos: PERMISOS_VER_JORNADA, contador: (d) => (d.apartados.length ? { valor: String(d.apartados.length), tipo: 'neutro' } : null) },
      { id: 'corrales', titulo: 'Corrales actuales', icono: 'corrales', ruta: () => '/corrales', permisos: PERMISOS_VER_JORNADA },
      { id: 'corraleros', titulo: 'Lotes por pesar', icono: 'bovino', ruta: () => '/corraleros', permisos: PERMISOS_VER_JORNADA },
      { id: 'permanencia', titulo: 'Permanencia en corrales', icono: 'tiempos', ruta: () => '/permanencia', permisos: PERMISOS_VER_JORNADA },
      { id: 'tiempos', titulo: 'Control de tiempos', icono: 'tiempos', ruta: (f) => `/tiempos/${f}`, permisos: PERMISOS_VER_JORNADA, contador: (d) => (d.tiempos.length ? { valor: String(d.tiempos.length), tipo: 'neutro' } : null) },
      { id: 'paradas', titulo: 'Paradas operativas', icono: 'paradas', ruta: (f) => `/paradas/${f}`, permisos: PERMISOS_VER_JORNADA, contador: (d) => (d.paradas.length ? { valor: String(d.paradas.length), tipo: 'neutro' } : null) },
      {
        id: 'novedades',
        titulo: 'Novedades de báscula',
        icono: 'novedades',
        ruta: (f) => `/novedades/${f}`,
        permisos: PERMISOS_VER_JORNADA,
        contador: (d) =>
          d.indicadores.novedades.pendientes || d.indicadores.novedades.fueraDeLimite
            ? { valor: String(d.indicadores.novedades.pendientes + d.indicadores.novedades.fueraDeLimite), tipo: 'pendiente' }
            : d.novedades.length
              ? { valor: String(d.novedades.length), tipo: 'neutro' }
              : null,
      },
    ],
  },
  {
    titulo: 'Análisis',
    items: [
      { id: 'indicadores', titulo: 'Indicadores', icono: 'indicadores', ruta: () => '/indicadores', permisos: [PERMISOS.INDICADORES_VER] },
      { id: 'historial', titulo: 'Historial', icono: 'historial', ruta: () => '/historial', permisos: [PERMISOS.HISTORIAL_VER] },
      { id: 'reportes', titulo: 'Reportes', icono: 'reportes', ruta: () => '/reportes', permisos: [PERMISOS.REPORTES_DESCARGAR] },
    ],
  },
  {
    titulo: 'Administración',
    items: [
      { id: 'configuracion', titulo: 'Configuración', icono: 'configuracion', ruta: () => '/configuracion', permisos: [PERMISOS.CONFIGURACION_ADMIN] },
      { id: 'usuarios', titulo: 'Usuarios y roles', icono: 'usuarios', ruta: () => '/usuarios', permisos: [PERMISOS.CONFIGURACION_ADMIN] },
      { id: 'importacion', titulo: 'Importar Excel', icono: 'importar', ruta: () => '/importacion', permisos: [PERMISOS.CONFIGURACION_ADMIN] },
      { id: 'auditoria', titulo: 'Auditoría', icono: 'auditoria', ruta: () => '/auditoria', permisos: [PERMISOS.CONFIGURACION_ADMIN] },
    ],
  },
];

export function Marca({ compacta }: { compacta?: boolean }) {
  return (
    <div className={`marca ${compacta ? 'marca--compacta' : ''}`}>
      <span className="marca__logo" aria-hidden>
        <Icono nombre="bovino" tamano={compacta ? 18 : 22} />
      </span>
      <div>
        <p className="marca__empresa">Colbeef</p>
        <p className="marca__producto">Báscula y Corrales</p>
      </div>
    </div>
  );
}

export function Layout() {
  const { usuario, salir, puede } = useSesion();
  const verJornada = PERMISOS_VER_JORNADA.some(puede);
  const { fecha } = useFechaTrabajo();
  const { pathname } = useLocation();
  const jornada = useJornada(fecha, verJornada);
  const [abierto, setAbierto] = useState(false);
  const actual = pathname.split('/')[1] ?? '';

  useEffect(() => setAbierto(false), [pathname]);

  return (
    <div className={`app ${abierto ? 'app--menu-abierto' : ''}`}>
      <header className="barra-movil">
        <button type="button" className="boton boton--icono boton--plano" onClick={() => setAbierto(true)} aria-label="Abrir menú">
          <Icono nombre="menu" />
        </button>
        <Marca compacta />
      </header>

      <aside className="lateral" aria-label="Menú principal">
        <div className="lateral__cabecera">
          <Marca />
          <button type="button" className="boton boton--icono boton--plano lateral__cerrar" onClick={() => setAbierto(false)} aria-label="Cerrar menú">
            <Icono nombre="cerrar" />
          </button>
        </div>
        <nav className="lateral__nav">
          {GRUPOS.map((g) => ({ ...g, items: g.items.filter((it) => !it.permisos || it.permisos.some(puede)) }))
            .filter((g) => g.items.length)
            .map((g, i) => (
            <div key={i} className="lateral__grupo">
              {g.titulo && <p className="lateral__titulo">{g.titulo}</p>}
              {g.items.map((item) => {
                const c = jornada.data && item.contador ? item.contador(jornada.data) : null;
                return (
                  <NavLink key={item.id} to={item.ruta(fecha)} className={`lateral__enlace ${actual === item.id ? 'lateral__enlace--activo' : ''}`} end={item.id === ''}>
                    <Icono nombre={item.icono} />
                    <span>{item.titulo}</span>
                    {c && <span className={`insignia insignia--${c.tipo}`}>{c.valor}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="lateral__usuario">
          <span className="avatar" aria-hidden>
            {usuario?.nombre.slice(0, 1).toUpperCase()}
          </span>
          <span className="lateral__nombre">
            {usuario?.nombre}
            <small>{usuario?.rol}</small>
          </span>
          <NavLink to="/cuenta" className="boton boton--icono boton--plano" title="Mi cuenta y contraseña" aria-label="Mi cuenta y contraseña">
            <Icono nombre="llave" />
          </NavLink>
          <button type="button" className="boton boton--icono boton--plano" onClick={() => salir()} title="Cerrar sesión" aria-label="Cerrar sesión">
            <Icono nombre="salir" />
          </button>
        </div>
      </aside>
      <div className="velo" onClick={() => setAbierto(false)} aria-hidden />

      <main className="contenido">
        <Outlet />
      </main>
    </div>
  );
}
