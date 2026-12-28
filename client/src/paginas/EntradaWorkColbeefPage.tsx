import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { guardarToken } from '../api/cliente';
import { useSesion } from '../auth/Sesion';
import { Marca } from '../componentes/Layout';
import { useUrlWorkColbeef } from '../hooks/workcolbeef';
import { hoyISO } from '../utilidades/formato';

export const RUTA_ENTRADA_WORKCOLBEEF = '/auth/sso/workcolbeef';

/** Destino del botón «Control Diario» de WorkColbeef: canjea el código y abre el cierre del día. */
export function EntradaWorkColbeefPage() {
  const { iniciarConWorkColbeef } = useSesion();
  const navegar = useNavigate();
  const portal = useUrlWorkColbeef();
  const [error, setError] = useState<string | null>(null);
  const procesado = useRef(false);

  useEffect(() => {
    if (procesado.current) return;
    procesado.current = true;
    const codigo = new URLSearchParams(window.location.search).get('sso_code')?.trim() ?? '';
    window.history.replaceState(null, '', window.location.pathname);
    // Este efecto corre antes que el de la sesión: sin token previo, la sesión anterior no se revalida ni pisa la nueva.
    guardarToken(null);
    if (!/^[A-Za-z0-9]{32,200}$/.test(codigo)) {
      setError('El enlace de ingreso no es válido o ya se usó. Vuelva a abrir Control Diario desde WorkColbeef.');
      return;
    }
    iniciarConWorkColbeef(codigo)
      .then(() => navegar(`/cierre/${hoyISO()}`, { replace: true }))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo ingresar desde WorkColbeef.'));
  }, [iniciarConWorkColbeef, navegar]);

  return (
    <main className="login">
      <div className="login__tarjeta">
        <Marca />
        <h1 className="login__titulo">Control Operativo de Báscula y Corrales</h1>
        {error ? (
          <>
            <div className="banner banner--error" role="alert">
              {error}
            </div>
            {portal && (
              <a className="boton boton--primario boton--bloque" href={portal}>
                Volver a WorkColbeef
              </a>
            )}
            <button type="button" className="boton boton--secundario boton--bloque" onClick={() => navegar('/', { replace: true })}>
              Ingresar con usuario y contraseña
            </button>
          </>
        ) : (
          <p className="cargando">Ingresando desde WorkColbeef…</p>
        )}
      </div>
    </main>
  );
}
