import type { Incidencia } from '@corrales/shared';

const CLAVE_TOKEN = 'corrales.token';

/** En la integración con WorkColbeef, el token lo provee el contenedor; solo cambia este par de funciones. */
export const obtenerToken = () => localStorage.getItem(CLAVE_TOKEN);
export const guardarToken = (token: string | null) =>
  token ? localStorage.setItem(CLAVE_TOKEN, token) : localStorage.removeItem(CLAVE_TOKEN);

export class ApiError extends Error {
  constructor(
    public readonly estado: number,
    public readonly codigo: string,
    mensaje: string,
    public readonly detalles: Incidencia[] = [],
  ) {
    super(mensaje);
  }
  get sinConexion() {
    return this.estado === 0;
  }
}

let alExpirarSesion: () => void = () => {};
export const registrarAlExpirarSesion = (fn: () => void) => {
  alExpirarSesion = fn;
};
let alExigirCambioPassword: () => void = () => {};
export const registrarAlExigirCambioPassword = (fn: () => void) => {
  alExigirCambioPassword = fn;
};

interface OpcionesPeticion {
  metodo?: string;
  cuerpo?: unknown;
  /** Cuerpo binario (p. ej. un archivo Excel); se envía tal cual. */
  binario?: Blob;
  encabezados?: Record<string, string>;
}

async function peticion(ruta: string, opciones: OpcionesPeticion): Promise<Response> {
  const token = obtenerToken();
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: opciones.metodo ?? 'GET',
      headers: {
        ...(opciones.cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opciones.binario ? { 'Content-Type': 'application/octet-stream' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...opciones.encabezados,
      },
      body: opciones.binario ?? (opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined),
    });
  } catch {
    throw new ApiError(0, 'SIN_CONEXION', 'No hay conexión con el servidor. Los cambios se conservan en este equipo.');
  }
  if (!respuesta.ok) {
    const datos = await respuesta.json().catch(() => null);
    if (respuesta.status === 401 && !ruta.startsWith('/auth/login')) alExpirarSesion();
    if (respuesta.status === 403 && datos?.codigo === 'CAMBIO_PASSWORD') alExigirCambioPassword();
    throw new ApiError(
      respuesta.status,
      datos?.codigo ?? 'ERROR',
      datos?.mensaje ?? (respuesta.status === 429 ? 'Demasiadas solicitudes. Espere un momento e intente de nuevo.' : 'Ocurrió un error inesperado.'),
      Array.isArray(datos?.detalles) ? datos.detalles : [],
    );
  }
  return respuesta;
}

export async function api<T>(ruta: string, opciones: OpcionesPeticion = {}): Promise<T> {
  const respuesta = await peticion(ruta, opciones);
  if (respuesta.status === 204) return undefined as T;
  return (await respuesta.json().catch(() => null)) as T;
}

/** Descarga un archivo generado por el servidor (reportes) con el nombre que este indique. */
export async function descargarArchivo(ruta: string, nombrePorDefecto: string): Promise<void> {
  const respuesta = await peticion(ruta, {});
  const disposicion = respuesta.headers.get('Content-Disposition') ?? '';
  const nombre = /filename="?([^";]+)"?/.exec(disposicion)?.[1] ?? nombrePorDefecto;
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = decodeURIComponent(nombre);
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
