function requerida(nombre: string, porDefecto?: string): string {
  const valor = process.env[nombre] ?? porDefecto;
  if (valor === undefined || valor === '') throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

const modoAuth = (process.env.AUTH_MODE ?? 'local') as 'local' | 'workcolbeef';
if (modoAuth !== 'local' && modoAuth !== 'workcolbeef') {
  throw new Error(`AUTH_MODE inválido: ${modoAuth as string}`);
}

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
    modo: modoAuth,
    jwtSecreto: modoAuth === 'local' ? requerida('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-secret') : '',
    jwtExpira: process.env.JWT_EXPIRES_IN ?? '12h',
    workcolbeef: {
      secreto: process.env.WORKCOLBEEF_JWT_SECRET ?? '',
      emisor: process.env.WORKCOLBEEF_JWT_ISSUER || undefined,
      claimUsuario: process.env.WORKCOLBEEF_CLAIM_USUARIO ?? 'sub',
    },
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
