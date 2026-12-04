// Reprise des données Firestore en deux temps :
//   node scripts/firestore-import.js export [fichier]            (clé de compte de service requise)
//   node scripts/firestore-import.js import [fichier] [--dry-run]  (variables DB_*, après `npm run migrate`)
// L'import n'écrase jamais une ligne déjà présente : on peut le relancer.
const fs = require('fs');
require('dotenv').config();

const COLLECTIONS = ['users', 'categories', 'expenses', 'fixedCharges', 'subscriptions', 'salaries', 'groups', 'sharedExpenses'];

async function exportData(file) {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('GOOGLE_APPLICATION_CREDENTIALS doit pointer vers la clé de compte de service (hors du dépôt).');
  }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
  const firestore = getFirestore();

  const data = {};
  for (const name of COLLECTIONS) {
    const snapshot = await firestore.collection(name).get();
    data[name] = snapshot.docs.map(doc => {
      const fields = Object.entries(doc.data()).map(([k, v]) => [k, v instanceof Timestamp ? v.toDate().toISOString() : v]);
      return { ...Object.fromEntries(fields), id: doc.id };
    });
    console.log(`${name} : ${data[name].length}`);
  }
  fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
  console.log(`Exporté dans ${file} (données personnelles : à supprimer après l'import).`);
}

// Transforme l'export en lignes SQL ; signale tout ce qui est écarté ou modifié.
function toTables(data) {
  const warnings = [];
  const tables = {};

  const add = (table, columns, source, build) => {
    const rows = [];
    for (const doc of data[source] || []) {
      try {
        for (const row of [].concat(build(doc))) rows.push(row);
      } catch (error) {
        warnings.push(`${source}/${doc.id} écarté : ${error.message}`);
      }
    }
    tables[table] = { columns, rows };
  };

  const required = (value, field) => {
    if (value === undefined || value === null || value === '') throw new Error(`${field} manquant`);
    return String(value);
  };
  const number = (value, field) => {
    const n = Number(required(value, field));
    if (!Number.isFinite(n)) throw new Error(`${field} non numérique`);
    return n;
  };
  const date = (value, field) => {
    const d = new Date(required(value, field));
    if (Number.isNaN(d.getTime())) throw new Error(`${field} illisible`);
    return d;
  };
  const cut = (doc, field, max = 500) => {
    const value = String(doc[field] ?? '');
    if (value.length > max) warnings.push(`${doc.id} : ${field} tronqué à ${max} caractères`);
    return value.slice(0, max);
  };
  const unique = list => [...new Set(list || [])];

  add('users', ['uid', 'email', 'display_name'], 'users',
    d => [[d.id, d.email ?? null, d.displayName ?? null]]);
  add('categories', ['id', 'user_id', 'name', 'icon', 'color', 'is_system'], 'categories',
    d => [[d.id, required(d.userId, 'userId'), cut(d, 'name', 255), cut(d, 'icon', 64), cut(d, 'color', 32), !!d.isSystem]]);
  add('expenses', ['id', 'user_id', 'amount', 'description', 'date', 'category_id', 'is_fixed_charge', 'type'], 'expenses',
    d => [[d.id, required(d.userId, 'userId'), number(d.amount, 'amount'), cut(d, 'description'), date(d.date, 'date'),
      d.categoryId || '', !!d.isFixedCharge, d.type || 'expense']]);
  add('fixed_charges', ['id', 'user_id', 'amount', 'description', 'category_id'], 'fixedCharges',
    d => [[d.id, required(d.userId, 'userId'), number(d.amount, 'amount'), cut(d, 'description'), d.categoryId || '']]);
  add('subscriptions', ['id', 'user_id', 'amount', 'description', 'category_id', 'is_paused'], 'subscriptions',
    d => [[d.id, required(d.userId, 'userId'), number(d.amount, 'amount'), cut(d, 'description'), d.categoryId || '', !!d.isPaused]]);

  const months = new Set();
  add('salaries', ['id', 'user_id', 'amount', 'month', 'year'], 'salaries', d => {
    const row = [d.id, required(d.userId, 'userId'), number(d.amount, 'amount'), number(d.month, 'month'), number(d.year, 'year')];
    const key = `${row[1]}/${row[4]}/${row[3]}`;
    if (months.has(key)) throw new Error('second salaire pour le même mois');
    months.add(key);
    return [row];
  });

  const groupIds = new Set();
  add('shared_groups', ['id', 'name', 'created_by', 'created_at'], 'groups', d => {
    const row = [d.id, cut(d, 'name', 255), required(d.createdBy, 'createdBy'), date(d.createdAt, 'createdAt')];
    groupIds.add(d.id);
    return [row];
  });
  const kept = d => groupIds.has(d.id);
  add('group_members', ['group_id', 'user_id'], 'groups', d => (kept(d) ? unique(d.members).map(m => [d.id, m]) : []));
  add('group_archives', ['group_id', 'user_id'], 'groups', d => (kept(d) ? unique(d.archivedBy).map(m => [d.id, m]) : []));

  const expenseIds = new Set();
  add('shared_expenses',
    ['id', 'group_id', 'title', 'amount', 'paid_by', 'date', 'created_at', 'type', 'add_to_personal', 'personal_category_id'],
    'sharedExpenses', d => {
      if (!groupIds.has(d.groupId)) throw new Error('groupe absent');
      if (!d.splitBetween?.length) throw new Error('splitBetween vide');
      const row = [d.id, d.groupId, cut(d, 'title'), number(d.amount, 'amount'), required(d.paidBy, 'paidBy'), date(d.date, 'date'),
        date(d.createdAt || d.date, 'createdAt'), d.type || 'expense', !!d.addToPersonalExpenses, d.personalCategoryId || null];
      expenseIds.add(d.id);
      return [row];
    });
  add('shared_expense_splits', ['expense_id', 'user_id', 'position'], 'sharedExpenses',
    d => (expenseIds.has(d.id) ? unique(d.splitBetween).map((m, i) => [d.id, m, i]) : []));

  return { tables, warnings };
}

async function importData(file, dryRun) {
  const { tables, warnings } = toTables(JSON.parse(fs.readFileSync(file, 'utf8')));
  warnings.forEach(w => console.warn(`! ${w}`));
  for (const [table, { rows }] of Object.entries(tables)) console.log(`${table} : ${rows.length} ligne(s)`);
  if (dryRun) return console.log('Essai à blanc : rien écrit.');

  const mysql = require('mysql2/promise');
  const conn = await mysql.createConnection({
    // Socket Unix si DB_SOCKET est défini (évite l'échange RSA/TLS de caching_sha2_password), sinon TCP.
    ...(process.env.DB_SOCKET
      ? { socketPath: process.env.DB_SOCKET }
      : { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306) }),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    timezone: 'Z',
  });
  try {
    await conn.beginTransaction();
    for (const [table, { columns, rows }] of Object.entries(tables)) {
      let added = 0;
      for (let i = 0; i < rows.length; i += 500) {
        // Ligne déjà présente : laissée telle quelle (INSERT IGNORE masquerait aussi les vraies erreurs).
        const [result] = await conn.query(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES ? ON DUPLICATE KEY UPDATE ${columns[0]} = ${columns[0]}`,
          [rows.slice(i, i + 500)],
        );
        added += result.affectedRows;
      }
      const [[{ total }]] = await conn.query(`SELECT COUNT(*) AS total FROM ${table}`);
      console.log(`${table} : ${total} en base après import (affectedRows ${added})`);
    }
    await conn.commit();
    console.log('Import terminé.');
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  const [command, ...args] = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--')) || 'firestore-export.json';
  const run = { export: () => exportData(file), import: () => importData(file, args.includes('--dry-run')) }[command];
  if (!run) {
    console.error('Usage : node scripts/firestore-import.js export|import [fichier] [--dry-run]');
    process.exit(1);
  }
  run().catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { toTables };
