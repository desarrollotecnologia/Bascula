import { etiquetaCampo, type RegistroAuditoria } from '@corrales/shared';

const ACCIONES: Record<string, string> = {
  CREAR: 'Creó',
  ACTUALIZAR: 'Modificó',
  ELIMINAR: 'Eliminó',
  CONFIRMAR: 'Confirmó el cierre',
  REABRIR: 'Reabrió el cierre',
  CIERRE_AUTOMATICO_PENDIENTE: 'No pudo confirmar automáticamente el cierre (faltan datos)',
  IMPORTAR: 'Importó',
  DESCARGAR: 'Descargó',
  LOGIN: 'Inició sesión',
  LOGIN_FALLIDO: 'Intento de inicio de sesión fallido',
  CAMBIAR_PASSWORD: 'Cambió su contraseña',
  RESTABLECER_PASSWORD: 'Restableció la contraseña',
  ACTUALIZAR_PERMISOS: 'Cambió los permisos',
};

export const ENTIDADES_AUDITADAS: Record<string, string> = {
  jornada: 'Jornada',
  cierre: 'Cierre diario',
  apartado: 'Apartado de corrales',
  tiempos: 'Control de tiempos',
  parada: 'Parada',
  novedad: 'Novedad de báscula',
  configuracion: 'Configuración',
  usuario: 'Usuario',
  rol: 'Rol',
  sesion: 'Sesión',
  importacion: 'Importación',
  reporte: 'Reporte',
};

export function textoValor(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vacío';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (Array.isArray(v)) return v.length ? v.map(textoValor).join(', ') : 'ninguno';
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('estado' in o) return o.estado === 'VALOR' ? textoValor(o.valor) : String(o.estado);
    return Object.entries(o)
      .map(([k, x]) => `${etiquetaCampo(k)}: ${textoValor(x)}`)
      .join(' · ');
  }
  return String(v);
}

const CONTEXTO_OMITIDO = new Set(['cambios']);

function Contexto({ detalle }: { detalle: Record<string, unknown> | null }) {
  if (!detalle) return null;
  const partes = Object.entries(detalle).filter(([k, v]) => !CONTEXTO_OMITIDO.has(k) && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
  if (!partes.length) return null;
  return (
    <ul className="auditoria__contexto">
      {partes.map(([k, v]) => (
        <li key={k}>
          <strong>{etiquetaCampo(k)}:</strong> {textoValor(v)}
        </li>
      ))}
    </ul>
  );
}

export function TablaAuditoria({ registros, conFecha = false }: { registros: RegistroAuditoria[]; conFecha?: boolean }) {
  if (!registros.length) return <p className="vacio">No hay cambios registrados.</p>;
  return (
    <div className="tabla-contenedor">
      <table className="tabla tabla--tarjetas tabla--auditoria">
        <thead>
          <tr>
            <th>Fecha y hora</th>
            <th>Usuario</th>
            <th>Acción</th>
            {conFecha && <th>Día operativo</th>}
            <th>Cambios</th>
          </tr>
        </thead>
        <tbody>
          {registros.map((r) => (
            <tr key={r.id}>
              <td data-etiqueta="Fecha y hora" className="nowrap">{r.creadoEn.slice(0, 19)}</td>
              <td data-etiqueta="Usuario">
                {r.usuario ?? 'Sistema'}
                {r.ip && <small className="auditoria__ip">{r.ip}</small>}
              </td>
              <td data-etiqueta="Acción">
                {ACCIONES[r.accion] ?? r.accion} · {ENTIDADES_AUDITADAS[r.entidad] ?? r.entidad}
                {r.entidadId ? ` #${r.entidadId}` : ''}
              </td>
              {conFecha && <td data-etiqueta="Día operativo">{r.fechaJornada ?? '—'}</td>}
              <td data-etiqueta="Cambios">
                {r.cambios.length > 0 && (
                  <ul className="auditoria__cambios">
                    {r.cambios.map((c) => (
                      <li key={c.campo}>
                        <strong>{etiquetaCampo(c.campo)}</strong>: <span className="auditoria__antes">{textoValor(c.antes)}</span> →{' '}
                        <span className="auditoria__despues">{textoValor(c.despues)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Contexto detalle={r.detalle} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
