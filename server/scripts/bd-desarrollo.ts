/**
 * MySQL temporal para desarrollo y pruebas en equipos sin MySQL instalado.
 * Descarga los binarios oficiales de MySQL la primera vez. Los datos se pierden al detenerlo.
 * En producción se usa el MySQL de la empresa (variables DB_* del archivo .env).
 */
import { createDB } from 'mysql-memory-server';

const puerto = Number(process.env.DB_PORT ?? 3307);
const db = await createDB({ port: puerto, dbName: 'corrales', username: 'root', logLevel: 'ERROR' });
console.log(`MySQL de desarrollo listo en 127.0.0.1:${db.port} (usuario root, sin contraseña, base «${db.dbName}»).`);
console.log('Presione Ctrl+C para detenerlo.');

const detener = async () => {
  await db.stop();
  process.exit(0);
};
process.on('SIGINT', detener);
process.on('SIGTERM', detener);
setInterval(() => {}, 1 << 30);
