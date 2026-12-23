import { useState, type FormEvent } from 'react';
import { DESCRIPCION_PERMISOS, POLITICA_PASSWORD, validarPoliticaPassword, type UsuarioSesion } from '@corrales/shared';
import { api, ApiError } from '../api/cliente';
import { MINUTOS_INACTIVIDAD, useSesion } from '../auth/Sesion';
import { useAvisos } from '../componentes/Avisos';
import { Campo } from '../componentes/Campos';
import { Marca } from '../componentes/Layout';

function FormularioPassword({ alCambiar }: { alCambiar(): void }) {
  const { renovar } = useSesion();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!actual) err.actual = 'Ingrese la contraseña actual.';
    const politica = validarPoliticaPassword(nueva);
    if (politica) err.nueva = politica;
    else if (nueva === actual) err.nueva = 'La nueva contraseña debe ser distinta de la actual.';
    if (confirmacion !== nueva) err.confirmacion = 'Las contraseñas no coinciden.';
    setErrores(err);
    if (Object.keys(err).length) return;
    setEnviando(true);
    try {
      const r = await api<{ token: string; usuario: UsuarioSesion }>('/auth/password', { metodo: 'POST', cuerpo: { actual, nueva } });
      renovar(r.token, r.usuario);
      setActual('');
      setNueva('');
      setConfirmacion('');
      alCambiar();
    } catch (error) {
      if (error instanceof ApiError && error.detalles.length) setErrores(Object.fromEntries(error.detalles.map((d) => [d.campo, d.mensaje])));
      else setErrores({ general: error instanceof Error ? error.message : 'No se pudo cambiar la contraseña.' });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="pila" onSubmit={enviar} noValidate>
      <Campo etiqueta="Contraseña actual" htmlFor="pw-actual" obligatorio error={errores.actual}>
        <input id="pw-actual" type="password" className="entrada" value={actual} onChange={(e) => setActual(e.target.value)} autoComplete="current-password" />
      </Campo>
      <Campo etiqueta="Nueva contraseña" htmlFor="pw-nueva" obligatorio error={errores.nueva} ayuda={POLITICA_PASSWORD.descripcion}>
        <input id="pw-nueva" type="password" className="entrada" value={nueva} onChange={(e) => setNueva(e.target.value)} autoComplete="new-password" maxLength={72} />
      </Campo>
      <Campo etiqueta="Confirmar nueva contraseña" htmlFor="pw-confirmacion" obligatorio error={errores.confirmacion}>
        <input id="pw-confirmacion" type="password" className="entrada" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} autoComplete="new-password" maxLength={72} />
      </Campo>
      {errores.general && (
        <p className="campo__mensaje campo__mensaje--error" role="alert">
          {errores.general}
        </p>
      )}
      <button type="submit" className="boton boton--primario" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Cambiar contraseña'}
      </button>
      <p className="nota">Al cambiarla se cierran las sesiones abiertas en otros equipos.</p>
    </form>
  );
}

/** Pantalla obligatoria cuando el administrador creó o restableció la contraseña. */
export function CambioPasswordObligatorio() {
  const { usuario, salir } = useSesion();
  return (
    <main className="login">
      <div className="login__tarjeta">
        <Marca />
        <div>
          <h1 className="login__titulo">Cambie su contraseña</h1>
          <p className="login__subtitulo">
            Hola {usuario?.nombre}. Su contraseña fue asignada por un administrador; debe cambiarla antes de continuar.
          </p>
        </div>
        <FormularioPassword alCambiar={() => {}} />
        <button type="button" className="boton boton--texto" onClick={() => salir()}>
          Cerrar sesión
        </button>
      </div>
    </main>
  );
}

export function CuentaPage() {
  const { usuario } = useSesion();
  const avisos = useAvisos();
  if (!usuario) return null;
  return (
    <div className="analisis">
      <header className="pagina__cabecera">
        <div className="pagina__titulos">
          <p className="pagina__antetitulo">Mi cuenta</p>
          <h1 className="pagina__titulo">{usuario.nombre}</h1>
        </div>
      </header>
      <div className="rejilla-reporte">
        <section className="tarjeta">
          <h3 className="tarjeta__titulo">Datos de acceso</h3>
          <dl className="resumen__lista">
            <div>
              <dt>Usuario</dt>
              <dd>{usuario.usuario}</dd>
            </div>
            <div>
              <dt>Rol</dt>
              <dd>{usuario.rol}</dd>
            </div>
            <div>
              <dt>Cierre por inactividad</dt>
              <dd>{MINUTOS_INACTIVIDAD} minutos</dd>
            </div>
          </dl>
          <h4 className="tarjeta__subtitulo">Permisos de su rol</h4>
          <ul className="lista-permisos">
            {usuario.permisos.map((p) => (
              <li key={p}>{DESCRIPCION_PERMISOS[p]}</li>
            ))}
          </ul>
        </section>
        <section className="tarjeta">
          <h3 className="tarjeta__titulo">Cambiar contraseña</h3>
          <FormularioPassword alCambiar={() => avisos.exito('Contraseña actualizada.')} />
        </section>
      </div>
    </div>
  );
}
