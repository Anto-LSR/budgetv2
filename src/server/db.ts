import mysql, { Pool, PoolConnection } from 'mysql2/promise';

let pool: Pool | undefined;

// Créé à la première requête : le build Angular charge ce module sans base disponible.
export function db(): Pool {
  return (pool ??= mysql.createPool({
    // Socket Unix si DB_SOCKET est défini (évite l'échange RSA/TLS de caching_sha2_password), sinon TCP.
    ...(process.env['DB_SOCKET']
      ? { socketPath: process.env['DB_SOCKET'] }
      : { host: process.env['DB_HOST'] || '127.0.0.1', port: Number(process.env['DB_PORT'] || 3306) }),
    user: process.env['DB_USER'],
    password: process.env['DB_PASSWORD'],
    database: process.env['DB_NAME'],
    charset: 'utf8mb4',
    timezone: 'Z',
    decimalNumbers: true,
    connectionLimit: 10,
  }));
}

export async function rows<T = any>(sql: string, params: unknown[] = [], conn?: PoolConnection): Promise<T[]> {
  const [result] = await (conn ?? db()).query(sql, params);
  return result as T[];
}

export async function transaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
