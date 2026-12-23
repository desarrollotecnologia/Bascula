import { fileURLToPath } from 'node:url';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2/promise';
import { validarPoliticaPassword } from '@corrales/shared';
import { consultar, ejecutar, pool } from './pool';

/** Crea (o restablece) el usuario administrador inicial con rol ADMIN. */
export async function sembrarAdmin(usuario: string, nombre: string, password: string) {
  const error = validarPoliticaPassword(password);
  if (error) throw new Error(`ADMIN_PASSWORD no cumple la política: ${error}`);
  const [rol] = await consultar<RowDataPacket & { id: number }>("SELECT id FROM roles WHERE codigo = 'ADMIN'");
  if (!rol) throw new Error('No existe el rol ADMIN. Ejecute primero npm run db:migrate.');

  const hash = await bcrypt.hash(password, 10);
  await ejecutar(
    `INSERT INTO usuarios (usuario, nombre, password_hash, rol_id) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), password_hash = VALUES(password_hash), rol_id = VALUES(rol_id),
       activo = 1, token_version = token_version + 1`,
    [usuario.toLowerCase(), nombre, hash, rol.id],
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const usuario = process.env.ADMIN_USUARIO ?? 'admin';
  const password = process.env.ADMIN_PASSWORD;
  (password ? sembrarAdmin(usuario, process.env.ADMIN_NOMBRE ?? 'Administrador', password) : Promise.reject(new Error('Defina ADMIN_PASSWORD para crear el usuario administrador.')))
    .then(() => console.log(`✔ Usuario administrador "${usuario}" listo.`))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
