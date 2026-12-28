import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSesion } from '../auth/Sesion';
import { Marca } from '../componentes/Layout';
import { useUrlWorkColbeef } from '../hooks/workcolbeef';

export function LoginPage() {
  const { iniciar, motivoSalida } = useSesion();
  const navegar = useNavigate();
  const portal = useUrlWorkColbeef();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await iniciar(usuario, password);
      navegar('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="login">
      <form className="login__tarjeta" onSubmit={enviar}>
        <Marca />
        <div>
          <h1 className="login__titulo">Control Operativo de Báscula y Corrales</h1>
          <p className="login__subtitulo">Ingresa con tu usuario para registrar y consultar la operación diaria.</p>
        </div>
        {motivoSalida && !error && <div className="banner banner--info">{motivoSalida}</div>}
        <label className="campo">
          <span className="campo__etiqueta">Usuario</span>
          <input className="entrada" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus autoComplete="username" />
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Contraseña</span>
          <input className="entrada" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {error && (
          <p className="campo__mensaje campo__mensaje--error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="boton boton--primario boton--bloque" disabled={enviando || !usuario || !password}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
        {portal && (
          <a className="boton boton--secundario boton--bloque" href={portal}>
            Ingresar desde WorkColbeef
          </a>
        )}
      </form>
    </main>
  );
}
