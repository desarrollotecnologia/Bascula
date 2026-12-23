// Borra y vuelve a crear la base de desarrollo (solo para la MySQL temporal de desarrollo).
import mysql from 'mysql2/promise';
import { config } from '../src/config';

if (process.env.NODE_ENV === 'production' || config.db.port === 3306) {
  console.error('Este script solo se usa con la base temporal de desarrollo (DB_PORT distinto de 3306).');
  process.exit(1);
}
const conn = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password });
await conn.query(`DROP DATABASE IF EXISTS \`${config.db.database}\``);
await conn.end();
console.log(`✔ Base «${config.db.database}» eliminada. Ejecute npm run db:migrate y npm run db:seed.`);
