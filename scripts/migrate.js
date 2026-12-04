// Applique dans l'ordre les fichiers db/migrations/*.sql pas encore passés.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

async function main() {
  const conn = await mysql.createConnection({
    // Socket Unix si DB_SOCKET est défini (évite l'échange RSA/TLS de caching_sha2_password), sinon TCP.
    ...(process.env.DB_SOCKET
      ? { socketPath: process.env.DB_SOCKET }
      : { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306) }),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
  });
  try {
    await conn.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) PRIMARY KEY, applied_at DATETIME NOT NULL)');
    const [done] = await conn.query('SELECT name FROM schema_migrations');
    const applied = new Set(done.map(row => row.name));
    const dir = path.join(__dirname, '../db/migrations');
    for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      if (applied.has(name)) continue;
      await conn.query(fs.readFileSync(path.join(dir, name), 'utf8'));
      await conn.query('INSERT INTO schema_migrations VALUES (?, NOW())', [name]);
      console.log(`Migration appliquée : ${name}`);
    }
  } finally {
    await conn.end();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
