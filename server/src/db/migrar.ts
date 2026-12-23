import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mysql, { type RowDataPacket } from 'mysql2/promise';
import { config } from '../config';

const carpetaDb = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database');

/**
 * Crea la base, aplica el esquema base (idempotente), las migraciones pendientes de
 * database/migraciones (en orden alfabético, una sola vez cada una) y los datos base.
 */
export async function migrar(opciones: { silencioso?: boolean } = {}) {
  const log = (m: string) => !opciones.silencioso && console.log(m);
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    await conn.query(`USE \`${config.db.database}\``);
    await conn.query(await readFile(path.join(carpetaDb, 'schema.sql'), 'utf8'));
    log('✔ schema.sql');

    const carpetaMigraciones = path.join(carpetaDb, 'migraciones');
    const archivos = (await readdir(carpetaMigraciones).catch(() => [] as string[])).filter((a) => a.endsWith('.sql')).sort();
    const [aplicadas] = await conn.query<RowDataPacket[]>('SELECT archivo FROM migraciones_aplicadas');
    const yaAplicadas = new Set(aplicadas.map((f) => f.archivo as string));
    for (const archivo of archivos.filter((a) => !yaAplicadas.has(a))) {
      await conn.query(await readFile(path.join(carpetaMigraciones, archivo), 'utf8'));
      await conn.query('INSERT INTO migraciones_aplicadas (archivo) VALUES (?)', [archivo]);
      log(`✔ migración ${archivo}`);
    }

    await conn.query(await readFile(path.join(carpetaDb, 'seed.sql'), 'utf8'));
    log('✔ seed.sql');
  } finally {
    await conn.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrar().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
