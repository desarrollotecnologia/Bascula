import mysql, { type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { config } from '../config';

export const pool = mysql.createPool({
  ...config.db,
  connectionLimit: 10,
  dateStrings: true,
  decimalNumbers: true,
  namedPlaceholders: false,
});

export type Ejecutor = Pick<PoolConnection, 'query'>;

export async function consultar<T extends RowDataPacket>(sql: string, params: unknown[] = [], ejecutor: Ejecutor = pool): Promise<T[]> {
  const [filas] = await ejecutor.query<T[]>(sql, params);
  return filas;
}

export async function ejecutar(sql: string, params: unknown[] = [], ejecutor: Ejecutor = pool): Promise<ResultSetHeader> {
  const [resultado] = await ejecutor.query<ResultSetHeader>(sql, params);
  return resultado;
}

export async function enTransaccion<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** MySQL devuelve TIME como 'HH:MM:SS'; la aplicación trabaja con 'HH:MM'. */
export const horaCorta = (valor: string | null): string | null => (valor ? valor.slice(0, 5) : null);
