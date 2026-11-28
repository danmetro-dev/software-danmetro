import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const UF_SET = new Set([
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
  'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
]);

function cleanTrade(str) {
  let s = (str || '').trim();
  s = s.replace(/\s*-\s*$/g, '').trim();
  // Remove trailing " - PE" / " - AL" etc.
  const trailingUf = s.match(/^(.*?)\s*-\s*([A-Z]{2})$/);
  if (trailingUf && UF_SET.has(trailingUf[2])) {
    s = trailingUf[1].trim();
  }
  s = s.replace(/^-\s*/, '').replace(/\s*-$/, '').trim();
  if (!s || UF_SET.has(s) || s === '-') return null;
  return s;
}

function cleanLegal(str) {
  return (str || '').replace(/^-\s*/, '').replace(/\s+/g, ' ').trim();
}

function parseSivsName(rawName) {
  const raw = (rawName || '').replace(/\s+/g, ' ').trim();
  if (!raw) return { trade_name: null, legal_name: 'Sem nome' };

  // Pattern 1: "... - - LEGAL NAME"
  if (raw.includes(' - - ')) {
    const idx = raw.indexOf(' - - ');
    const left = raw.slice(0, idx);
    const right = cleanLegal(raw.slice(idx + 5));
    const trade = cleanTrade(left);
    return {
      trade_name: trade,
      legal_name: right || trade || raw,
    };
  }

  // Pattern 2: "TRADE - UF - LEGAL NAME" (greedy before last - UF -)
  const ufMid = raw.match(/^(.+)\s*-\s*([A-Z]{2})\s*-\s*(.+)$/);
  if (ufMid && UF_SET.has(ufMid[2])) {
    const trade = cleanTrade(ufMid[1]);
    return {
      trade_name: trade,
      legal_name: cleanLegal(ufMid[3]),
    };
  }

  // Pattern 3: "UF - LEGAL NAME"
  const ufStart = raw.match(/^([A-Z]{2})\s*-\s*(.+)$/);
  if (ufStart && UF_SET.has(ufStart[1])) {
    return {
      trade_name: null,
      legal_name: cleanLegal(ufStart[2]),
    };
  }

  // Pattern 4: "TRADE - LEGAL NAME"
  const dashIdx = raw.indexOf(' - ');
  if (dashIdx > 2 && raw.length - dashIdx > 5) {
    const left = cleanTrade(raw.slice(0, dashIdx));
    const right = cleanLegal(raw.slice(dashIdx + 3));
    return {
      trade_name: left,
      legal_name: right,
    };
  }

  return { trade_name: null, legal_name: cleanLegal(raw) };
}

const inputFiles = process.argv.slice(2);
if (inputFiles.length === 0) {
  console.error('Uso: node scripts/import-sivs-customers.mjs <arquivo1.json> [arquivo2.json ...]');
  process.exit(1);
}

const rawRows = [];
for (const f of inputFiles) {
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  const rows = Array.isArray(data) ? data : (data.value?.rows || data.rows || []);
  rawRows.push(...rows);
}

// Deduplicate by SIVS code
const uniqueByCode = new Map();
for (const r of rawRows) {
  const code = String(r.code || '').trim();
  if (!code) continue;
  if (!uniqueByCode.has(code)) {
    uniqueByCode.set(code, r);
  }
}

const dbPath = path.join(process.cwd(), 'data', 'danmetro.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Ensure contact_type column exists
const cols = db.prepare('PRAGMA table_info(customers)').all();
if (!cols.some((c) => c.name === 'contact_type')) {
  db.exec("ALTER TABLE customers ADD COLUMN contact_type TEXT NOT NULL DEFAULT 'Cliente';");
}

const findByCode = db.prepare('SELECT id, email, ie, address FROM customers WHERE code = ?');
const insertStmt = db.prepare(`
  INSERT INTO customers (
    code, legal_name, trade_name, cnpj, category, contact_type, phone, city, state, seller_name, status
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ATIVO')
`);
const updateStmt = db.prepare(`
  UPDATE customers SET
    legal_name = ?,
    trade_name = COALESCE(?, trade_name),
    cnpj = COALESCE(?, cnpj),
    category = COALESCE(?, category),
    contact_type = ?,
    phone = COALESCE(?, phone),
    city = COALESCE(?, city),
    state = COALESCE(?, state),
    seller_name = COALESCE(?, seller_name),
    updated_at = datetime('now')
  WHERE id = ?
`);

let inserted = 0;
let updated = 0;

db.exec('BEGIN');
try {
  for (const r of uniqueByCode.values()) {
    const code = String(r.code).trim();
    const { trade_name, legal_name } = parseSivsName(r.raw_name);
    const cnpj = (r.cnpj || '').trim() || null;
    const phone = (r.phone || '').trim() || null;
    const city = (r.city || '').trim() || null;
    const state = (r.state || '').trim().toUpperCase() || null;
    const category = (r.category || '').trim() || 'Serviço';
    const contactType = (r.type || '').trim() || 'Cliente';
    const seller = (r.seller || '').trim() || 'Mayara Mascarenhas';

    const existing = findByCode.get(code);
    if (existing) {
      updateStmt.run(legal_name, trade_name, cnpj, category, contactType, phone, city, state, seller, existing.id);
      updated++;
    } else {
      insertStmt.run(code, legal_name, trade_name, cnpj, category, contactType, phone, city, state, seller);
      inserted++;
    }
  }

  // Record audit event
  db.prepare(`
    INSERT INTO audit_logs (entity_type, entity_id, entity_code, action, actor_name, summary, created_at)
    VALUES ('CUSTOMER', 0, 'IMPORT-SIVS', 'CREATED', 'Sistema / SIVS Sync', ?, ?)
  `).run(
    `Importação em massa do SIVS concluída: ${uniqueByCode.size} contatos sincronizados (${inserted} novos + ${updated} atualizados).`,
    new Date().toISOString()
  );

  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

const totalAfter = db.prepare('SELECT COUNT(*) as c FROM customers').get().c;
console.log(JSON.stringify({ uniqueProcessed: uniqueByCode.size, inserted, updated, totalInDb: totalAfter }, null, 2));
