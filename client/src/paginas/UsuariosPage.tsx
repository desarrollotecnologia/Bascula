import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DESCRIPCION_PERMISOS,
  LISTA_PERMISOS,
  POLITICA_PASSWORD,
  rolSchema,
  usuarioActualizarSchema,
  usuarioCrearSchema,
  validarPoliticaPassword,
  type Permiso,
  type RolResumen,
  type UsuarioAdmin,
} from '@corrales/shared';
import {
  actualizarUsuario,
  clavesAdmin,
  crearRol,
  crearUsuario,
  eliminarRol,
  guardarPermisosRol,
  restablecerPassword,
  useRoles,
  useUsuarios,
} from '../api/administracion';
import { ApiError } from '../api/cliente';
import { useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { Campo } from '../componentes/Campos';
import { Dialogo, useConfirmar } from '../componentes/Dialogo';
import { Icono } from '../componentes/Icono';

type Errores = Record<string, string>;

const erroresDe = (issues: { path: PropertyKey[]; message: string }[]): Errores => {
  const e: Errores = {};
  for (const i of issues) e[String(i.path[0])] ??= i.message;
  return e;
};

function useManejarError(setErrores: (e: Errores) => void) {
  const avisos = useAvisos();
  return (err: unknown) => {
    if (err instanceof ApiError && err.detalles.length) setErrores(Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje])));
    avisos.error(err instanceof Error ? err.message : 'No se pudo guardar.');
  };
}

// ---------------------------------------------------------------- Usuario: crear / editar
interface EdicionUsuario {
  id: number | null;
  usuario: string;
  nombre: string;
  rolId: number;
  activo: boolean;
  password: string;
}

function DialogoUsuario({ edicion, roles, onCerrar }: { edicion: EdicionUsuario; roles: RolResumen[]; onCerrar(): void }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const { usuario: yo } = useSesion();
  const [f, setF] = useState(edicion);
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);
  const manejar = useManejarError(setErrores);
  const nuevo = f.id === null;

  const guardar = async () => {
    const r = nuevo ? usuarioCrearSchema.safeParse(f) : usuarioActualizarSchema.safeParse(f);
    if (!r.success) {
      setErrores(erroresDe(r.error.issues));
      return;
    }
    setGuardando(true);
    try {
      if (nuevo) await crearUsuario(r.data as Parameters<typeof crearUsuario>[0]);
      else await actualizarUsuario(f.id!, r.data as Parameters<typeof actualizarUsuario>[1]);
      await Promise.all([cliente.invalidateQueries({ queryKey: clavesAdmin.usuarios }), cliente.invalidateQueries({ queryKey: clavesAdmin.roles })]);
      avisos.exito(nuevo ? `Usuario ${r.data.nombre} creado. Deberá cambiar la contraseña al ingresar.` : 'Usuario actualizado.');
      onCerrar();
    } catch (err) {
      manejar(err);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialogo
      abierto
      titulo={nuevo ? 'Nuevo usuario' : `Editar usuario ${edicion.usuario}`}
      onCerrar={onCerrar}
      acciones={
        <>
          <button type="button" className="boton boton--secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="button" className="boton boton--primario" onClick={guardar} disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="pila">
        <Campo etiqueta="Usuario" htmlFor="u-usuario" obligatorio error={errores.usuario} ayuda={nuevo ? 'Letras minúsculas, números, punto o guion.' : 'El nombre de usuario no se puede cambiar.'}>
          <input id="u-usuario" className="entrada" value={f.usuario} disabled={!nuevo} maxLength={60} onChange={(e) => setF({ ...f, usuario: e.target.value })} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Nombre completo" htmlFor="u-nombre" obligatorio error={errores.nombre}>
          <input id="u-nombre" className="entrada" value={f.nombre} maxLength={150} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        </Campo>
        <Campo etiqueta="Rol" htmlFor="u-rol" obligatorio error={errores.rolId}>
          <select id="u-rol" className="entrada" value={f.rolId || ''} onChange={(e) => setF({ ...f, rolId: Number(e.target.value) })}>
            <option value="">Seleccione…</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </Campo>
        {nuevo ? (
          <Campo etiqueta="Contraseña inicial" htmlFor="u-password" obligatorio error={errores.password} ayuda={`${POLITICA_PASSWORD.descripcion} El usuario deberá cambiarla al ingresar.`}>
            <input id="u-password" type="password" className="entrada" value={f.password} maxLength={72} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
          </Campo>
        ) : (
          <label className="casilla">
            <input type="checkbox" checked={f.activo} disabled={f.id === yo?.id} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
            Usuario activo {f.id === yo?.id && <small>(no puede desactivar su propio usuario)</small>}
          </label>
        )}
        {!nuevo && <p className="nota">Si cambia el rol o desactiva el usuario, sus sesiones abiertas se cierran.</p>}
      </div>
    </Dialogo>
  );
}

function DialogoPassword({ usuario, onCerrar }: { usuario: UsuarioAdmin; onCerrar(): void }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    const e = validarPoliticaPassword(password);
    setError(e);
    if (e) return;
    setGuardando(true);
    try {
      await restablecerPassword(usuario.id, password);
      await cliente.invalidateQueries({ queryKey: clavesAdmin.usuarios });
      avisos.exito(`Contraseña de ${usuario.nombre} restablecida. Deberá cambiarla al ingresar.`);
      onCerrar();
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo restablecer.');
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Dialogo
      abierto
      titulo={`Restablecer contraseña de ${usuario.nombre}`}
      onCerrar={onCerrar}
      acciones={
        <>
          <button type="button" className="boton boton--secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="button" className="boton boton--primario" onClick={guardar} disabled={guardando}>
            Restablecer
          </button>
        </>
      }
    >
      <Campo etiqueta="Contraseña temporal" htmlFor="pw-temporal" obligatorio error={error} ayuda={POLITICA_PASSWORD.descripcion}>
        <input id="pw-temporal" type="password" className="entrada" value={password} maxLength={72} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </Campo>
      <p className="nota">Se cierran las sesiones abiertas del usuario y se le pedirá cambiarla al ingresar.</p>
    </Dialogo>
  );
}

function Usuarios({ roles }: { roles: RolResumen[] }) {
  const usuarios = useUsuarios();
  const [edicion, setEdicion] = useState<EdicionUsuario | null>(null);
  const [password, setPassword] = useState<UsuarioAdmin | null>(null);
  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">
          Usuarios <span className="contador">{usuarios.data?.length ?? 0}</span>
        </h3>
        <button
          type="button"
          className="boton boton--primario boton--pequeno"
          onClick={() => setEdicion({ id: null, usuario: '', nombre: '', rolId: 0, activo: true, password: '' })}
        >
          <Icono nombre="mas" tamano={16} /> Nuevo usuario
        </button>
      </header>
      {usuarios.isError && <div className="banner banner--error">{(usuarios.error as Error).message}</div>}
      {usuarios.data && (
        <div className="tabla-contenedor">
          <table className="tabla tabla--tarjetas">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Último acceso</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {usuarios.data.map((u) => (
                <tr key={u.id} className={u.activo ? undefined : 'fila--inactiva'}>
                  <td data-etiqueta="Nombre" className="celda-principal">{u.nombre}</td>
                  <td data-etiqueta="Usuario">{u.usuario}</td>
                  <td data-etiqueta="Rol">{u.rol}</td>
                  <td data-etiqueta="Estado">
                    <span className={`estado ${u.activo ? 'estado--cerrado' : 'estado--nueva'}`}>{u.activo ? 'Activo' : 'Inactivo'}</span>
                    {u.debeCambiarPassword && <small className="nota"> · debe cambiar contraseña</small>}
                  </td>
                  <td data-etiqueta="Último acceso">{u.ultimoAcceso?.slice(0, 16) ?? 'Nunca'}</td>
                  <td className="acciones">
                    <button type="button" className="boton boton--texto" onClick={() => setEdicion({ id: u.id, usuario: u.usuario, nombre: u.nombre, rolId: u.rolId, activo: u.activo, password: '' })}>
                      Editar
                    </button>
                    <button type="button" className="boton boton--texto" onClick={() => setPassword(u)}>
                      Restablecer contraseña
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edicion && <DialogoUsuario edicion={edicion} roles={roles} onCerrar={() => setEdicion(null)} />}
      {password && <DialogoPassword usuario={password} onCerrar={() => setPassword(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------- Roles y matriz de permisos
function DialogoRol({ onCerrar }: { onCerrar(): void }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [f, setF] = useState({ codigo: '', nombre: '' });
  const [errores, setErrores] = useState<Errores>({});
  const manejar = useManejarError(setErrores);
  const guardar = async () => {
    const r = rolSchema.safeParse(f);
    if (!r.success) {
      setErrores(erroresDe(r.error.issues));
      return;
    }
    try {
      await crearRol(r.data);
      await cliente.invalidateQueries({ queryKey: clavesAdmin.roles });
      avisos.exito(`Rol ${r.data.nombre} creado sin permisos. Márquelos en la matriz.`);
      onCerrar();
    } catch (err) {
      manejar(err);
    }
  };
  return (
    <Dialogo
      abierto
      titulo="Nuevo rol"
      onCerrar={onCerrar}
      acciones={
        <>
          <button type="button" className="boton boton--secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="button" className="boton boton--primario" onClick={guardar}>
            Crear rol
          </button>
        </>
      }
    >
      <div className="pila">
        <Campo etiqueta="Código" htmlFor="rol-codigo" obligatorio error={errores.codigo} ayuda="Mayúsculas, números o guion bajo. Ej.: AUDITOR">
          <input id="rol-codigo" className="entrada" value={f.codigo} maxLength={40} onChange={(e) => setF({ ...f, codigo: e.target.value.toUpperCase() })} />
        </Campo>
        <Campo etiqueta="Nombre" htmlFor="rol-nombre" obligatorio error={errores.nombre}>
          <input id="rol-nombre" className="entrada" value={f.nombre} maxLength={100} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        </Campo>
      </div>
    </Dialogo>
  );
}

function MatrizPermisos({ roles }: { roles: RolResumen[] }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const [cambios, setCambios] = useState<Record<number, Permiso[]>>({});
  const [guardando, setGuardando] = useState(false);
  const [nuevoRol, setNuevoRol] = useState(false);
  const permisosDe = (r: RolResumen) => cambios[r.id] ?? r.permisos;
  const alternar = (r: RolResumen, p: Permiso) => {
    const actuales = permisosDe(r);
    setCambios({ ...cambios, [r.id]: actuales.includes(p) ? actuales.filter((x) => x !== p) : [...actuales, p] });
  };
  const pendientes = roles.filter((r) => cambios[r.id] && [...cambios[r.id]!].sort().join() !== [...r.permisos].sort().join());

  const guardar = async () => {
    setGuardando(true);
    try {
      for (const r of pendientes) await guardarPermisosRol(r.id, cambios[r.id]!);
      setCambios({});
      avisos.exito('Permisos actualizados. Los usuarios los verán al recargar o iniciar sesión.');
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudieron guardar los permisos.');
    } finally {
      await cliente.invalidateQueries({ queryKey: clavesAdmin.roles });
      setGuardando(false);
    }
  };

  const borrar = async (r: RolResumen) => {
    if (!(await confirmar({ titulo: 'Eliminar rol', mensaje: `¿Eliminar el rol ${r.nombre}? Queda registrado en la auditoría.`, textoConfirmar: 'Eliminar', peligro: true }))) return;
    try {
      await eliminarRol(r.id);
      await cliente.invalidateQueries({ queryKey: clavesAdmin.roles });
      avisos.exito('Rol eliminado.');
    } catch (err) {
      avisos.error(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  return (
    <section className="tarjeta">
      <header className="tarjeta__barra">
        <h3 className="tarjeta__titulo">Roles y permisos</h3>
        <div className="pagina__acciones">
          <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => setNuevoRol(true)}>
            <Icono nombre="mas" tamano={16} /> Nuevo rol
          </button>
          {pendientes.length > 0 && (
            <>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => setCambios({})} disabled={guardando}>
                Descartar
              </button>
              <button type="button" className="boton boton--primario boton--pequeno" onClick={guardar} disabled={guardando}>
                Guardar cambios ({pendientes.length})
              </button>
            </>
          )}
        </div>
      </header>
      <div className="tabla-contenedor">
        <table className="tabla matriz-permisos">
          <thead>
            <tr>
              <th>Permiso</th>
              {roles.map((r) => (
                <th key={r.id} className="centro">
                  {r.nombre}
                  <span className="th-ayuda">
                    {r.usuarios} usuario(s)
                    {r.codigo !== 'ADMIN' && r.usuarios === 0 && (
                      <button type="button" className="boton boton--texto boton--texto-peligro" onClick={() => borrar(r)}>
                        Eliminar
                      </button>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LISTA_PERMISOS.map((p) => (
              <tr key={p}>
                <th scope="row">{DESCRIPCION_PERMISOS[p]}</th>
                {roles.map((r) => (
                  <td key={r.id} className="centro">
                    <input
                      type="checkbox"
                      aria-label={`${DESCRIPCION_PERMISOS[p]} para ${r.nombre}`}
                      checked={permisosDe(r).includes(p)}
                      disabled={r.codigo === 'ADMIN' || guardando}
                      onChange={() => alternar(r, p)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">El rol Administrador siempre conserva todos los permisos. Debe quedar al menos un usuario activo que pueda administrar la configuración.</p>
      {nuevoRol && <DialogoRol onCerrar={() => setNuevoRol(false)} />}
    </section>
  );
}

export function UsuariosPage() {
  const roles = useRoles();
  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Administración</p>
          <h1 className="pagina__titulo">Usuarios y roles</h1>
        </div>
      </header>
      {roles.isError && <div className="banner banner--error">{(roles.error as Error).message}</div>}
      {roles.isPending && <p className="cargando">Cargando…</p>}
      {roles.data && (
        <div className="pila">
          <Usuarios roles={roles.data} />
          <MatrizPermisos roles={roles.data} />
        </div>
      )}
    </div>
  );
}
