import type { EstadoGuardado } from '../hooks/useAutoguardado';

const TEXTOS: Record<EstadoGuardado, string> = {
  inactivo: 'Sin cambios',
  pendiente: 'Cambios sin guardar…',
  guardando: 'Guardando…',
  guardado: 'Guardado',
  'sin-conexion': 'Sin conexión · borrador en este equipo',
  error: 'No se pudo guardar',
};

export function IndicadorGuardado({ estado, ultimo, error }: { estado: EstadoGuardado; ultimo: Date | null; error: string | null }) {
  const hora = ultimo?.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
  return (
    <span className={`guardado guardado--${estado}`} title={error ?? undefined} aria-live="polite">
      <span className="guardado__punto" aria-hidden />
      {TEXTOS[estado]}
      {estado === 'guardado' && hora ? ` a las ${hora}` : ''}
      {estado === 'error' && error ? `: ${error}` : ''}
    </span>
  );
}
