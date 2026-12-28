import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { PERMISOS, PERMISOS_VER_JORNADA, type Permiso } from '@corrales/shared';
import { useSesion } from './auth/Sesion';
import { Layout, SECCIONES_DIA } from './componentes/Layout';
import { CambioPasswordObligatorio, CuentaPage } from './paginas/CuentaPage';
import { EntradaWorkColbeefPage, RUTA_ENTRADA_WORKCOLBEEF } from './paginas/EntradaWorkColbeefPage';
import { JornadaPage } from './paginas/JornadaPage';
import { LoginPage } from './paginas/LoginPage';

const InicioPage = lazy(() => import('./paginas/InicioPage').then((m) => ({ default: m.InicioPage })));
const IndicadoresPage = lazy(() => import('./paginas/IndicadoresPage').then((m) => ({ default: m.IndicadoresPage })));
const CorralesPage = lazy(() => import('./paginas/CorralesPage').then((m) => ({ default: m.CorralesPage })));
const PermanenciaPage = lazy(() => import('./paginas/PermanenciaPage').then((m) => ({ default: m.PermanenciaPage })));
const CorralerosPage = lazy(() => import('./paginas/CorralerosPage').then((m) => ({ default: m.CorralerosPage })));
const HistorialPage = lazy(() => import('./paginas/HistorialPage').then((m) => ({ default: m.HistorialPage })));
const ReportesPage = lazy(() => import('./paginas/ReportesPage').then((m) => ({ default: m.ReportesPage })));
const ConfiguracionPage = lazy(() => import('./paginas/ConfiguracionPage').then((m) => ({ default: m.ConfiguracionPage })));
const UsuariosPage = lazy(() => import('./paginas/UsuariosPage').then((m) => ({ default: m.UsuariosPage })));
const ImportacionPage = lazy(() => import('./paginas/ImportacionPage').then((m) => ({ default: m.ImportacionPage })));
const AuditoriaPage = lazy(() => import('./paginas/AuditoriaPage').then((m) => ({ default: m.AuditoriaPage })));

/** Enlaces guardados con la estructura anterior (/jornada/:fecha/:seccion). */
function RedireccionJornada() {
  const { fecha, seccion } = useParams();
  const destino = SECCIONES_DIA.find((s) => s === seccion) ?? 'cierre';
  return <Navigate to={`/${destino}${fecha ? `/${fecha}` : ''}`} replace />;
}

const conCarga = (pagina: ReactNode) => <Suspense fallback={<p className="cargando">Cargando…</p>}>{pagina}</Suspense>;

/** Muestra la página solo si el rol tiene alguno de los permisos; si no, explica por qué. */
function ConPermiso({ permisos, children }: { permisos: Permiso[]; children: ReactNode }) {
  const { puede } = useSesion();
  if (permisos.some(puede)) return conCarga(children);
  return (
    <div className="banner banner--error" role="alert">
      Su rol no tiene permiso para ver esta sección. Solicite el acceso a un administrador.
    </div>
  );
}

export function App() {
  const { usuario, cargando } = useSesion();
  const { pathname } = useLocation();
  if (pathname === RUTA_ENTRADA_WORKCOLBEEF) return <EntradaWorkColbeefPage />;
  if (cargando) return <p className="cargando cargando--pantalla">Cargando…</p>;
  if (!usuario) return <LoginPage />;
  if (usuario.debeCambiarPassword) return <CambioPasswordObligatorio />;
  const admin = [PERMISOS.CONFIGURACION_ADMIN];
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={conCarga(<InicioPage />)} />
        {SECCIONES_DIA.map((s) => (
          <Route key={s} path={`/${s}/:fecha?`} element={<ConPermiso permisos={PERMISOS_VER_JORNADA}><JornadaPage seccion={s} /></ConPermiso>} />
        ))}
        <Route path="/corrales" element={<ConPermiso permisos={PERMISOS_VER_JORNADA}><CorralesPage /></ConPermiso>} />
        <Route path="/permanencia" element={<ConPermiso permisos={PERMISOS_VER_JORNADA}><PermanenciaPage /></ConPermiso>} />
        <Route path="/corraleros" element={<ConPermiso permisos={PERMISOS_VER_JORNADA}><CorralerosPage /></ConPermiso>} />
        <Route path="/indicadores" element={<ConPermiso permisos={[PERMISOS.INDICADORES_VER]}><IndicadoresPage /></ConPermiso>} />
        <Route path="/historial" element={<ConPermiso permisos={[PERMISOS.HISTORIAL_VER]}><HistorialPage /></ConPermiso>} />
        <Route path="/reportes" element={<ConPermiso permisos={[PERMISOS.REPORTES_DESCARGAR]}><ReportesPage /></ConPermiso>} />
        <Route path="/configuracion" element={<ConPermiso permisos={admin}><ConfiguracionPage /></ConPermiso>} />
        <Route path="/usuarios" element={<ConPermiso permisos={admin}><UsuariosPage /></ConPermiso>} />
        <Route path="/importacion" element={<ConPermiso permisos={admin}><ImportacionPage /></ConPermiso>} />
        <Route path="/auditoria" element={<ConPermiso permisos={admin}><AuditoriaPage /></ConPermiso>} />
        <Route path="/cuenta" element={<CuentaPage />} />
        <Route path="/jornada/:fecha?/:seccion?" element={<RedireccionJornada />} />
        <Route path="/calendario" element={<Navigate to="/historial" replace />} />
        <Route path="/consolidado" element={<Navigate to="/reportes" replace />} />
        <Route path="/novedades" element={<Navigate to="/reportes?vista=novedades" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
