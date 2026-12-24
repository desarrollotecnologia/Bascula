function requerida(nombre: string, porDefecto?: string): string {
  const valor = process.env[nombre] ?? porDefecto;
  if (valor === undefined || valor === '') throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

function horaOpcional(nombre: string): string | null {
  const valor = process.env[nombre]?.trim();
  if (!valor) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) throw new Error(`${nombre} debe tener el formato HH:MM (24 horas)`);
  return valor;
}

const sso = {
  habilitado: process.env.WORKCOLBEEF_SSO_ENABLED === 'true',
  urlPortal: (process.env.WORKCOLBEEF_BASE_URL ?? '').replace(/\/+$/, ''),
  rutaCanje: process.env.WORKCOLBEEF_SSO_EXCHANGE_PATH || '/api/sso/exchange',
  clienteId: process.env.WORKCOLBEEF_SSO_CLIENT_ID ?? '',
  clienteSecreto: process.env.WORKCOLBEEF_SSO_CLIENT_SECRET ?? '',
  audiencia: process.env.WORKCOLBEEF_SSO_AUDIENCE ?? '',
  timeoutSegundos: Math.min(Math.max(Number(process.env.WORKCOLBEEF_SSO_TIMEOUT_SECONDS ?? 5) || 5, 1), 5),
};

export const config = {
  puerto: Number(process.env.PORT ?? 4000),
  corsOrigen: process.env.CORS_ORIGIN ?? 'http://localhost:5174',
  /** Número de proxies de confianza (IIS/ARR, nginx) para obtener la IP real del cliente. 0 = sin proxy. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  db: {
    host: requerida('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT ?? 3306),
    user: requerida('DB_USER', 'root'),
    password: process.env.DB_PASSWORD ?? '',
    database: requerida('DB_NAME', 'control_bascula_corrales'),
    timezone: process.env.DB_TIMEZONE ?? '-05:00',
  },
  auth: {
    jwtSecreto: requerida('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-secret'),
    jwtExpira: process.env.JWT_EXPIRES_IN ?? '12h',
  },
  /** Ingreso desde el portal WorkColbeef: código de un solo uso canjeado servidor a servidor. */
  workcolbeef: {
    sso: {
      ...sso,
      completo: sso.habilitado && /^https?:\/\//.test(sso.urlPortal) && !!sso.clienteId && !!sso.clienteSecreto && !!sso.audiencia,
    },
    /** Secreto HMAC con el que el portal firma el alta, cambio y baja de usuarios (mínimo 32 caracteres). */
    secretoAprovisionamiento: process.env.WORKCOLBEEF_PROVISIONING_SECRET ?? '',
  },
  /** Hora de Bogotá (HH:MM) a la que se confirma automáticamente el día en curso; sin valor = desactivado. */
  cierreAutomatico: {
    hora: horaOpcional('CIERRE_AUTOMATICO_HORA'),
  },
  sirt: {
    habilitado: Boolean(process.env.POSTGRES_HOST && process.env.POSTGRES_DB && process.env.POSTGRES_USER),
    host: process.env.POSTGRES_HOST ?? '',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    database: process.env.POSTGRES_DB ?? '',
    user: process.env.POSTGRES_USER ?? '',
    password: process.env.POSTGRES_PASSWORD ?? '',
  },
} as const;
