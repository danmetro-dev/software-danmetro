import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'danmetro.db');

declare global {
  // eslint-disable-next-line no-var
  var __danmetroDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (globalThis.__danmetroDb) {
    return globalThis.__danmetroDb;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initSchema(db);
  seedIfEmpty(db);

  globalThis.__danmetroDb = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'TECNICO', -- ADMIN, COMERCIAL, TECNICO, QUALIDADE
      sector TEXT,
      phone TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      legal_name TEXT NOT NULL,
      trade_name TEXT,
      cnpj TEXT,
      ie TEXT,
      category TEXT DEFAULT 'Serviço',
      phone TEXT,
      email TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      seller_name TEXT,
      status TEXT NOT NULL DEFAULT 'ATIVO', -- ATIVO, BLOQUEADO
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      department TEXT,
      phone TEXT,
      email TEXT,
      is_primary INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS service_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      sector TEXT NOT NULL,
      procedure_code TEXT,
      default_type TEXT NOT NULL DEFAULT 'Calibração rastreável',
      base_price REAL NOT NULL DEFAULT 0,
      estimated_minutes INTEGER DEFAULT 60,
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      qr_token TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      tag TEXT,
      serial_number TEXT,
      patrimony TEXT,
      model TEXT,
      manufacturer TEXT,
      location TEXT,
      sector TEXT NOT NULL DEFAULT 'Calibrações diversas',
      range_min TEXT,
      range_max TEXT,
      unit TEXT,
      calibration_points TEXT,
      acceptance_criteria TEXT,
      periodicity_days INTEGER DEFAULT 365,
      last_calibration_date TEXT,
      next_calibration_date TEXT,
      contract_name TEXT,
      status TEXT NOT NULL DEFAULT 'ATIVO', -- ATIVO, MANUTENCAO, DESATIVADO
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS standard_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tag TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      sector TEXT NOT NULL,
      range_text TEXT,
      certificate_number TEXT,
      valid_until TEXT,
      status TEXT NOT NULL DEFAULT 'DISPONIVEL' -- DISPONIVEL, EM_USO, CALIBRACAO_EXTERNA
    );

    CREATE TABLE IF NOT EXISTS standard_reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      standard_id INTEGER NOT NULL REFERENCES standard_resources(id) ON DELETE CASCADE,
      reservation_date TEXT NOT NULL, -- YYYY-MM-DD
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      technician_name TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(standard_id, reservation_date)
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      revision INTEGER NOT NULL DEFAULT 0,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      contact_name TEXT,
      contact_phone TEXT,
      contact_email TEXT,
      contact_department TEXT,
      seller_name TEXT NOT NULL,
      commercial_sector TEXT NOT NULL DEFAULT 'Comercial',
      service_type TEXT NOT NULL DEFAULT 'Calibração rastreável',
      transport TEXT NOT NULL DEFAULT 'Por conta do cliente',
      payment_condition TEXT NOT NULL DEFAULT 'Boleto 30 dias',
      delivery_term TEXT NOT NULL DEFAULT '7 dias úteis',
      validity_term TEXT NOT NULL DEFAULT '15 dias',
      status TEXT NOT NULL DEFAULT 'ABERTO',
      next_contact_date TEXT,
      approved_at TEXT,
      finalized_at TEXT,
      total_value REAL NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quote_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
      item_index INTEGER NOT NULL,
      service_catalog_id INTEGER REFERENCES service_catalog(id),
      equipment_id INTEGER REFERENCES equipment(id),
      description TEXT NOT NULL,
      sector TEXT NOT NULL,
      execution_location TEXT NOT NULL DEFAULT 'Laboratório DANMETRO',
      calibration_kind TEXT DEFAULT 'Rastreável',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS entry_protocols (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      nfe_entry_number TEXT,
      status TEXT NOT NULL DEFAULT 'ABERTO', -- ABERTO, FINALIZADO
      entry_date TEXT NOT NULL,
      due_date TEXT,
      finalized_at TEXT,
      received_by TEXT,
      delivered_by TEXT,
      items_summary TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      equipment_id INTEGER REFERENCES equipment(id),
      requester_name TEXT,
      responsible_name TEXT,
      title TEXT NOT NULL,
      description TEXT,
      sector TEXT DEFAULT 'Não Definido',
      category TEXT DEFAULT 'Atendimento ao cliente',
      origin TEXT DEFAULT 'Cliente',
      priority TEXT NOT NULL DEFAULT 'Normal', -- Baixa, Normal, Alta
      status TEXT NOT NULL DEFAULT 'Novo', -- Novo, Aberto, Para agendamento, Agendado, Convertido em O.S., Encerrado
      service_order_id INTEGER REFERENCES service_orders(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      equipment_id INTEGER REFERENCES equipment(id),
      quote_id INTEGER REFERENCES quotes(id),
      quote_item_index INTEGER,
      protocol_id INTEGER REFERENCES entry_protocols(id),
      ticket_id INTEGER,
      status TEXT NOT NULL DEFAULT 'ABT',
      service_type TEXT NOT NULL DEFAULT 'Calibração rastreável',
      sector TEXT NOT NULL DEFAULT 'Calibrações diversas',
      execution_location TEXT NOT NULL DEFAULT 'Laboratório DANMETRO',
      technician_name TEXT DEFAULT 'Não atribuído',
      seller_name TEXT,
      return_responsible TEXT,
      summary TEXT,
      problem_description TEXT,
      service_performed TEXT,
      root_cause TEXT,
      observations TEXT,
      needs_billing INTEGER NOT NULL DEFAULT 1,
      estimated_value REAL NOT NULL DEFAULT 0,
      opened_at TEXT NOT NULL,
      due_date TEXT,
      scheduled_date TEXT,
      completed_at TEXT,
      finalized_at TEXT,
      check_in_time TEXT,
      check_out_time TEXT,
      travel_time TEXT,
      km_driven REAL DEFAULT 0,
      certificate_number TEXT,
      tech_signature_data TEXT,
      tech_signed_by TEXT,
      tech_signed_at TEXT,
      client_signature_data TEXT,
      client_signed_by TEXT,
      client_signed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_order_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_order_id INTEGER NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
      code TEXT,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS service_order_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_order_id INTEGER NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
      question_key TEXT NOT NULL,
      question_label TEXT NOT NULL,
      answer TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(service_order_id, question_key)
    );

    CREATE TABLE IF NOT EXISTS service_order_standards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_order_id INTEGER NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
      standard_id INTEGER NOT NULL REFERENCES standard_resources(id) ON DELETE CASCADE,
      used_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(service_order_id, standard_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL, -- OS, QUOTE, EQUIPMENT, CUSTOMER, PROTOCOL, TICKET, STANDARD
      entity_id INTEGER NOT NULL,
      entity_code TEXT NOT NULL,
      action TEXT NOT NULL, -- CREATED, UPDATED, STATUS_CHANGED, SIGNED, LINKED, STANDARD_USED, PDF_EXPORTED, CONVERTED
      actor_name TEXT NOT NULL DEFAULT 'Mayara Tamires',
      field_changed TEXT,
      old_value TEXT,
      new_value TEXT,
      summary TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_os_status ON service_orders(status);
    CREATE INDEX IF NOT EXISTS idx_os_customer ON service_orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_eq_customer ON equipment(customer_id);
    CREATE INDEX IF NOT EXISTS idx_eq_qr ON equipment(qr_token);
  `);
}

export interface AuditEntryInput {
  entityType: 'OS' | 'QUOTE' | 'EQUIPMENT' | 'CUSTOMER' | 'PROTOCOL' | 'TICKET' | 'STANDARD';
  entityId: number;
  entityCode: string;
  action: string;
  actorName?: string;
  fieldChanged?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

export function logAudit(db: DatabaseSync, entry: AuditEntryInput) {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (
      entity_type, entity_id, entity_code, action, actor_name,
      field_changed, old_value, new_value, summary, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    entry.entityType,
    entry.entityId,
    entry.entityCode,
    entry.action,
    entry.actorName || 'Mayara Tamires',
    entry.fieldChanged ?? null,
    entry.oldValue ?? null,
    entry.newValue ?? null,
    entry.summary,
    entry.metadata ? JSON.stringify(entry.metadata) : null,
    new Date().toISOString()
  );
}

export function generateQrToken(prefix = 'DM'): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function nextSequentialNumber(db: DatabaseSync, table: 'service_orders' | 'quotes' | 'entry_protocols' | 'tickets', prefix: string): string {
  const year = new Date().getFullYear().toString().slice(-2);
  const fullPrefix = `${prefix}${year}`;
  const row = db
    .prepare(`SELECT number FROM ${table} WHERE number LIKE ? ORDER BY id DESC LIMIT 1`)
    .get(`${fullPrefix}%`) as { number?: string } | undefined;

  if (!row?.number) {
    return `${fullPrefix}0001`;
  }
  const numericTail = parseInt(row.number.replace(/\D/g, '').slice(2), 10) || 0;
  return `${fullPrefix}${String(numericTail + 1).padStart(4, '0')}`;
}

function seedIfEmpty(db: DatabaseSync) {
  const existing = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (existing.c > 0) return;

  // Users
  const insertUser = db.prepare(
    'INSERT INTO users (name, email, role, sector, phone) VALUES (?, ?, ?, ?, ?)'
  );
  insertUser.run('Danielli Vidal', 'danielli@danmetro.com.br', 'ADMIN', 'Diretoria', '(81) 99911-0001');
  insertUser.run('Mayara Tamires', 'mayara@danmetro.com.br', 'COMERCIAL', 'Comercial', '(81) 99911-0002');
  insertUser.run('Everton Marques', 'everton@danmetro.com.br', 'TECNICO', 'Temperatura e Umidade', '(81) 99911-0003');
  insertUser.run('Paulo Ricardo de Lima Ferreira', 'paulo@danmetro.com.br', 'TECNICO', 'Dimensional', '(81) 99911-0004');
  insertUser.run('Alex Jonathan', 'alex@danmetro.com.br', 'TECNICO', 'Massa', '(81) 99911-0005');

  // Customers
  const insertCust = db.prepare(`
    INSERT INTO customers (code, legal_name, trade_name, cnpj, ie, category, phone, email, address, city, state, seller_name, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const c1 = Number(insertCust.run('129', 'MASSA PRONTA PRODUTOS E SERVICOS LTDA', 'Do Mestre / Fort Solutions', '14.230.511/0001-82', '0491827-11', 'Serviço', '(81) 3441-2210', 'qualidade@domestre.com.br', 'Av. Agamenon Magalhães, 1840', 'Recife', 'PE', 'Mayara Tamires', 'ATIVO').lastInsertRowid);
  const c2 = Number(insertCust.run('624', 'BLAU FARMACEUTICA S.A.', 'Blau Farmacêutica - PE', '58.430.828/0009-12', 'ISENTO', 'Serviço', '(81) 3521-9800', 'metrologia.pe@blau.com.br', 'Rod. BR-101 Sul, Km 88', 'Cabo de Santo Agostinho', 'PE', 'Mayara Tamires', 'ATIVO').lastInsertRowid);
  const c3 = Number(insertCust.run('13', 'TECOMAT ENGENHARIA LTDA', 'Tecomat Engenharia', '09.112.445/0001-33', '0228811-04', 'Construção civil', '(81) 3224-5501', 'laboratorio@tecomat.com.br', 'Rua da Aurora, 420', 'Recife', 'PE', 'Mayara Tamires', 'ATIVO').lastInsertRowid);
  const c4 = Number(insertCust.run('78', 'ALINKAL EXPORTACAO, IMPORTACAO E DISTRIBUICAO DE ALIMENTOS LTDA', 'Alinkal Alimentos', '18.902.114/0001-05', '0511209-99', 'Serviço', '(81) 3088-7100', 'manutencao@alinkal.com.br', 'Av. Mascarenhas de Moraes, 2910', 'Recife', 'PE', 'Mayara Tamires', 'ATIVO').lastInsertRowid);
  const c5 = Number(insertCust.run('605', 'PROFARMA DISTRIBUIDORA DE PRODUTOS FARMACEUTICOS SA', 'Profarma - AL', '45.453.214/0012-40', '24098112-1', 'Serviço', '(82) 3311-4420', 'garantia.al@profarma.com.br', 'Distrito Industrial, Quadra C', 'Maceió', 'AL', 'Mayara Tamires', 'ATIVO').lastInsertRowid);
  const c6 = Number(insertCust.run('329', 'CONTROLIBRA BALANCAS SOLUCOES INDUSTRIAIS LTDA', 'Controlibra Balanças', '27.619.302/0001-67', '0712233-20', 'Serviço', '(81) 3471-8890', 'tecnica@controlibra.com.br', 'Rua do Progresso, 115', 'Jaboatão dos Guararapes', 'PE', 'Mayara Tamires', 'ATIVO').lastInsertRowid);

  // Contacts
  const insertContact = db.prepare(
    'INSERT INTO customer_contacts (customer_id, name, department, phone, email, is_primary) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertContact.run(c1, 'Carlos Eduardo Silva', 'Qualidade', '(81) 98821-1010', 'carlos@domestre.com.br', 1);
  insertContact.run(c2, 'Dra. Fernanda Albuquerque', 'Garantia da Qualidade', '(81) 99102-3344', 'fernanda.a@blau.com.br', 1);
  insertContact.run(c3, 'Eng. Roberto Mendes', 'Laboratório de Ensaios', '(81) 99654-7788', 'roberto@tecomat.com.br', 1);
  insertContact.run(c4, 'Marcos Vinícius', 'Manutenção / Frio', '(81) 98711-2299', 'marcos@alinkal.com.br', 1);
  insertContact.run(c5, 'Juliana Costa', 'Qualidade Farmacêutica', '(82) 99988-1122', 'juliana@profarma.com.br', 1);
  insertContact.run(c6, 'Henrique Lima', 'Operações', '(81) 98400-5566', 'henrique@controlibra.com.br', 1);

  // Service Catalog
  const insertCatalog = db.prepare(`
    INSERT INTO service_catalog (code, name, sector, procedure_code, default_type, base_price, estimated_minutes, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const s1 = Number(insertCatalog.run('05.00003', 'Balança até 50 kg — calibração até 6 pontos + excentricidade', 'Massa', 'PTD-001', 'Calibração rastreável', 180.0, 45, 'Calibração ao longo da faixa de medição com teste de excentricidade e repetitividade.').lastInsertRowid);
  const s2 = Number(insertCatalog.run('02.00014', 'Paquímetro até 300 mm — calibração dimensional', 'Dimensional', 'PTD-004', 'Calibração rastreável', 95.0, 30, 'Medição externa, interna, profundidade e ressalto em 5 pontos.').lastInsertRowid);
  const s3 = Number(insertCatalog.run('07.00021', 'Termômetro digital / Termohigrômetro — 3 pontos', 'Temperatura e Umidade', 'PTD-012', 'Calibração rastreável', 145.0, 40, 'Calibração em banho térmico ou câmara climática com sensor padrão.').lastInsertRowid);
  const s4 = Number(insertCatalog.run('07.00080', 'Qualificação Térmica de Câmara de Congelamento / Estufa', 'Ensaios Térmicos', 'PTD-025', 'Qualificação térmica', 1650.0, 360, 'Mapeamento térmico multiponto com dataloggers calibrados por 24h.').lastInsertRowid);
  const s5 = Number(insertCatalog.run('04.00009', 'Manômetro analógico/digital até 400 bar', 'Pressão', 'PTD-009', 'Calibração rastreável', 130.0, 35, 'Calibração em 5 pontos crescentes e decrescentes (histerese).').lastInsertRowid);
  const s6 = Number(insertCatalog.run('06.00011', 'Célula de carga / Dinamômetro até 100 kN', 'Força', 'PTD-018', 'Calibração RBC', 540.0, 90, 'Calibração acreditada RBC com relatório completo de incerteza.').lastInsertRowid);
  const s7 = Number(insertCatalog.run('03.00005', 'Vidraria / Micropipeta monocanal', 'Volume', 'PTD-015', 'Calibração rastreável', 160.0, 45, 'Método gravimétrico em 3 volumes (10%, 50%, 100%).').lastInsertRowid);

  // Equipment
  const insertEq = db.prepare(`
    INSERT INTO equipment (
      customer_id, qr_token, name, tag, serial_number, patrimony, model, manufacturer,
      location, sector, range_min, range_max, unit, calibration_points, acceptance_criteria,
      periodicity_days, last_calibration_date, next_calibration_date, contract_name, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const e1 = Number(insertEq.run(c4, 'DM-A4F1092B', 'Câmara de Congelamento', 'TÚNEL 01 ESQUERDA', 'SN-CC-8821', 'PAT-0412', 'CF-4000', 'FrigoTech', 'Galpão Frio - Recife', 'Temperatura e Umidade', '-30', '10', '°C', '-25°C, -18°C, 0°C', '±1,5 °C', 365, '2025-11-28', '2026-11-28', 'Contrato Anual Frio', 'ATIVO').lastInsertRowid);
  const e2 = Number(insertEq.run(c2, 'DM-B8E2104C', 'Termohigrômetro Digital', 'TH-BLAU-014', 'TH2024998', 'BF-1102', 'HT-600', 'Instrutherm', 'Almoxarifado Controlado', 'Temperatura e Umidade', '0', '50', '°C / %UR', '15°C, 22°C, 30°C / 30%, 50%, 70%UR', '±0,5 °C / ±3% UR', 180, '2026-05-20', '2026-11-16', 'Contrato Qualidade Farmacêutica', 'ATIVO').lastInsertRowid);
  const e3 = Number(insertEq.run(c3, 'DM-C1D3308A', 'Paquímetro Universal', 'PAQ-01', 'MIT-882103', 'TEC-091', '530-104', 'Mitutoyo', 'Lab. Solos e Concreto', 'Dimensional', '0', '150', 'mm', '0, 30, 60, 100, 150 mm', '±0,05 mm', 365, '2025-12-10', '2026-12-10', null, 'ATIVO').lastInsertRowid);
  const e4 = Number(insertEq.run(c3, 'DM-D9F4412E', 'Célula de Carga Compressão', 'CEL-TEC-04', 'CC-500-92', 'TEC-442', 'Z-100T', 'Alfa Instrumentos', 'Prensa Hidráulica 02', 'Força', '0', '100', 'kN', '20, 40, 60, 80, 100 kN', '±1% fundo de escala', 365, '2025-11-15', '2026-11-15', null, 'ATIVO').lastInsertRowid);
  const e5 = Number(insertEq.run(c1, 'DM-E3A5520F', 'Balança Analítica / Bancada', 'BAL-MP-07', 'D469602925', 'MP-209', 'BL3200H', 'Marte', 'Controle de Qualidade', 'Massa', '0', '3200', 'g', '100g, 500g, 1000g, 2000g, 3200g', '±0,05 g', 365, '2025-12-01', '2026-12-01', null, 'ATIVO').lastInsertRowid);
  const e6 = Number(insertEq.run(c5, 'DM-F7C6631B', 'Datalogger de Temperatura', 'DL-PRO-022', 'TD-90441', 'PF-8812', 'Testo 174T', 'Testo', 'Câmara Fria Vacinas', 'Ensaios Térmicos', '-20', '40', '°C', '2°C, 5°C, 8°C', '±0,5 °C', 180, '2026-06-01', '2026-11-28', 'Contrato Profarma AL', 'ATIVO').lastInsertRowid);
  const e7 = Number(insertEq.run(c6, 'DM-92B7742D', 'Manômetro Digital', 'MAN-CL-03', 'MD-4410', 'CL-033', 'DMG-100', 'Wika', 'Bancada de Testes', 'Pressão', '0', '250', 'bar', '0, 50, 100, 150, 200, 250 bar', '±0,5% FE', 365, '2026-01-12', '2027-01-12', null, 'ATIVO').lastInsertRowid);

  // Laboratory Standard Resources (Padrões Danmetro)
  const insertStd = db.prepare(`
    INSERT INTO standard_resources (tag, name, sector, range_text, certificate_number, valid_until, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const std1 = Number(insertStd.run('DM-0009', 'Paquímetro Padrão Mitutoyo', 'Dimensional', '0 até 300 mm', 'RBC-2026-0112', '2027-03-15', 'DISPONIVEL').lastInsertRowid);
  const std2 = Number(insertStd.run('DM-0012', 'Jogo de Blocos Padrão Grau 0', 'Dimensional', '0,5 até 150 mm', 'RBC-2026-0148', '2027-04-20', 'DISPONIVEL').lastInsertRowid);
  const std3 = Number(insertStd.run('DM-0015', 'Calibrador de Paquímetro', 'Dimensional', '0 até 300 mm', 'RBC-2026-0190', '2027-02-28', 'DISPONIVEL').lastInsertRowid);
  const std4 = Number(insertStd.run('DM-0021', 'Jogo de Pesos Padrão Classe E2', 'Massa', '1 mg até 5 kg', 'RBC-2026-0221', '2027-06-10', 'DISPONIVEL').lastInsertRowid);
  const std5 = Number(insertStd.run('DM-0030', 'Calibrador de Pressão Digital Fluke', 'Pressão', '0 até 400 bar', 'RBC-2026-0305', '2027-05-01', 'DISPONIVEL').lastInsertRowid);
  const std6 = Number(insertStd.run('DM-0042', 'Termômetro Padrão Pt100 + Indicador', 'Temperatura e Umidade', '-50 até 250 °C', 'RBC-2026-0411', '2027-08-18', 'DISPONIVEL').lastInsertRowid);
  const std7 = Number(insertStd.run('DM-0048', 'Kit 12 Dataloggers Validação Térmica', 'Ensaios Térmicos', '-40 até 85 °C', 'RBC-2026-0499', '2027-07-30', 'DISPONIVEL').lastInsertRowid);

  // Quotes
  const insertQuote = db.prepare(`
    INSERT INTO quotes (
      number, revision, customer_id, contact_name, contact_phone, contact_email, contact_department,
      seller_name, commercial_sector, service_type, transport, payment_condition, delivery_term, validity_term,
      status, next_contact_date, approved_at, total_value, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertQItem = db.prepare(`
    INSERT INTO quote_items (
      quote_id, item_index, service_catalog_id, equipment_id, description, sector,
      execution_location, calibration_kind, quantity, unit_price, total_price
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const q1 = Number(insertQuote.run('COT260980', 1, c1, 'Carlos Eduardo Silva', '(81) 98821-1010', 'carlos@domestre.com.br', 'Qualidade', 'Mayara Tamires', 'Comercial', 'Calibração rastreável', 'Por conta do cliente', 'Boleto 30 dias', '7 dias úteis', '15 dias', 'AGUARDANDO_APROVACAO', '2026-11-28', null, 1980.0, 'Proposta contempla calibração de balanças e termômetros no laboratório Danmetro.').lastInsertRowid);
  insertQItem.run(q1, 1, s1, e5, 'Balança Analítica / Bancada até 50 kg (6 pontos + excentricidade)', 'Massa', 'Laboratório DANMETRO', 'Rastreável', 6, 180.0, 1080.0);
  insertQItem.run(q1, 2, s3, null, 'Termômetro digital — calibração em 3 pontos', 'Temperatura e Umidade', 'Laboratório DANMETRO', 'Rastreável', 6, 150.0, 900.0);

  const q2 = Number(insertQuote.run('COT260977', 0, c2, 'Dra. Fernanda Albuquerque', '(81) 99102-3344', 'fernanda.a@blau.com.br', 'Garantia da Qualidade', 'Mayara Tamires', 'Comercial', 'Qualificação térmica', 'Por conta da DANMETRO', 'Boleto 30/45 dias', '10 dias úteis', '30 dias', 'OS_EMITIDA', null, '2026-11-22', 1940.0, 'Execução in-loco no almoxarifado farmacêutico com emissão de relatório fotográfico e certificados.').lastInsertRowid);
  insertQItem.run(q2, 1, s3, e2, 'Termohigrômetro Digital HT-600 — 3 pontos Temp/UR', 'Temperatura e Umidade', 'No cliente', 'Rastreável', 2, 145.0, 290.0);
  insertQItem.run(q2, 2, s4, null, 'Qualificação Térmica de Almoxarifado Controlado (24h)', 'Ensaios Térmicos', 'No cliente', 'Qualificação', 1, 1650.0, 1650.0);

  const q3 = Number(insertQuote.run('COT260972', 0, c3, 'Eng. Roberto Mendes', '(81) 99654-7788', 'roberto@tecomat.com.br', 'Laboratório de Ensaios', 'Mayara Tamires', 'Comercial', 'Calibração RBC + Rastreável', 'Por conta do cliente', 'Boleto 15 dias', '7 dias úteis', '15 dias', 'APROVADO', null, '2026-11-24', 635.0, 'Cliente aprovou via e-mail — aguardando conversão em O.S.').lastInsertRowid);
  insertQItem.run(q3, 1, s2, e3, 'Paquímetro Universal 0-150 mm Mitutoyo', 'Dimensional', 'Laboratório DANMETRO', 'Rastreável', 1, 95.0, 95.0);
  insertQItem.run(q3, 2, s6, e4, 'Célula de Carga 100 kN — Calibração RBC', 'Força', 'No cliente', 'RBC', 1, 540.0, 540.0);

  const q4 = Number(insertQuote.run('COT260970', 0, c5, 'Juliana Costa', '(82) 99988-1122', 'juliana@profarma.com.br', 'Qualidade', 'Mayara Tamires', 'Comercial', 'Mapeamento térmico', 'Por conta da DANMETRO', 'Boleto 30 dias', '10 dias úteis', '30 dias', 'ABERTO', '2026-11-27', null, 3300.0, 'Levantamento inicial para 2 câmaras frias em Maceió - AL.').lastInsertRowid);
  insertQItem.run(q4, 1, s4, e6, 'Mapeamento Térmico Câmara Fria Vacinas', 'Ensaios Térmicos', 'No cliente', 'Qualificação', 2, 1650.0, 3300.0);

  // Entry Protocols
  const insertProto = db.prepare(`
    INSERT INTO entry_protocols (number, customer_id, nfe_entry_number, status, entry_date, due_date, received_by, delivered_by, items_summary, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const p1 = Number(insertProto.run('PRT260142', c1, 'NF-e 004891', 'ABERTO', '2026-11-23', '2026-11-28', 'Mayara Tamires', 'Portador Próprio (José Carlos)', '1x Balança Marte BL3200H (TAG BAL-MP-07) com fonte e prato inox', 'Equipamento recebido em bom estado físico, sem avarias.').lastInsertRowid);
  const p2 = Number(insertProto.run('PRT260143', c3, 'NF-e 009120', 'ABERTO', '2026-11-24', '2026-11-30', 'Mayara Tamires', 'Transportadora Jadlog', '1x Paquímetro Mitutoyo 0-150mm (PAQ-01) em estojo plástico', 'Acompanha estojo original.').lastInsertRowid);

  // Service Orders
  const insertOS = db.prepare(`
    INSERT INTO service_orders (
      number, customer_id, equipment_id, quote_id, quote_item_index, protocol_id,
      status, service_type, sector, execution_location, technician_name, seller_name,
      summary, problem_description, service_performed, needs_billing, estimated_value,
      opened_at, due_date, scheduled_date, completed_at, certificate_number
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const os1 = Number(insertOS.run(
    'OS2604486', c4, e1, null, null, null,
    'DIG', 'Calibração rastreável', 'Temperatura e Umidade', 'No cliente', 'Everton Marques', 'Mayara Tamires',
    '07.00021 | Câmara de Congelamento — calibração rastreável 3 pontos (-25°C, -18°C, 0°C) | PTD-012',
    'Calibração periódica anual conforme contrato.',
    'Medições executadas com Termômetro Padrão Pt100 DM-0042. Todos os pontos dentro do critério ±1,5 °C.',
    1, 480.0, '2026-11-18', '2026-11-27', '2026-11-24', '2026-11-24', 'CERT-26-4486'
  ).lastInsertRowid);

  const os2 = Number(insertOS.run(
    'OS2604487', c2, e2, q2, 1, null,
    'CAL', 'Calibração rastreável', 'Temperatura e Umidade', 'No cliente', 'Everton Marques', 'Mayara Tamires',
    '07.00021 | Termohigrômetro Digital HT-600 — calibração 3 pontos Temp/UR | PTD-012',
    'Aberta via Cotação COT260977 - Item 1.',
    null,
    1, 290.0, '2026-11-22', '2026-11-26', '2026-11-25', null, null
  ).lastInsertRowid);

  const os3 = Number(insertOS.run(
    'OS2604488', c1, e5, null, null, p1,
    'ABT', 'Calibração rastreável', 'Massa', 'Laboratório DANMETRO', 'Alex Jonathan', 'Mayara Tamires',
    '05.00003 | Balança até 50 kg — 6 pontos + excentricidade | PTD-001',
    'Recebida pelo Protocolo PRT260142 para calibração anual.',
    null,
    1, 180.0, '2026-11-23', '2026-11-28', '2026-11-26', null, null
  ).lastInsertRowid);

  const os4 = Number(insertOS.run(
    'OS2604489', c3, e3, null, null, p2,
    'DEV', 'Calibração rastreável', 'Dimensional', 'Laboratório DANMETRO', 'Paulo Ricardo de Lima Ferreira', 'Mayara Tamires',
    '02.00014 | Paquímetro Universal 0-150 mm Mitutoyo | PTD-004',
    'Recebido pelo Protocolo PRT260143.',
    'Calibração concluída com Blocos Padrão DM-0012. Aprovado dentro de ±0,05 mm. Etiqueta aplicada.',
    1, 95.0, '2026-11-20', '2026-11-25', '2026-11-22', '2026-11-23', 'CERT-26-4489'
  ).lastInsertRowid);

  const os5 = Number(insertOS.run(
    'OS2604490', c6, e7, null, null, null,
    'AFT', 'Calibração rastreável', 'Pressão', 'Laboratório DANMETRO', 'Paulo Ricardo de Lima Ferreira', 'Mayara Tamires',
    '04.00009 | Manômetro Digital Wika 0-250 bar | PTD-009',
    'Calibração periódica de bancada.',
    'Calibrado com Fluke DM-0030 em 6 pontos crescentes/decrescentes. Certificado conferido e liberado.',
    1, 130.0, '2026-11-15', '2026-11-22', '2026-11-19', '2026-11-20', 'CERT-26-4490'
  ).lastInsertRowid);

  const os6 = Number(insertOS.run(
    'OS2604491', c5, e6, null, null, null,
    'REC', 'Qualificação térmica', 'Ensaios Térmicos', 'No cliente', 'Everton Marques', 'Mayara Tamires',
    '07.00080 | Qualificação Térmica Câmara Fria Vacinas | PTD-025',
    'Aguardando liberação de acesso à unidade Maceió - AL.',
    null,
    1, 1650.0, '2026-11-21', '2026-11-23', null, null, null
  ).lastInsertRowid);

  const os7 = Number(insertOS.run(
    'OS2604492', c3, e4, null, null, null,
    'FIN', 'Calibração RBC', 'Força', 'No cliente', 'Alex Jonathan', 'Mayara Tamires',
    '06.00011 | Célula de Carga 100 kN — Calibração RBC | PTD-018',
    'Calibração acreditada RBC na prensa hidráulica 02.',
    'Calibração executada e certificado RBC entregue ao cliente.',
    1, 540.0, '2026-11-05', '2026-11-14', '2026-11-10', '2026-11-12', 'RBC-26-4492'
  ).lastInsertRowid);
  db.prepare("UPDATE service_orders SET finalized_at = '2026-11-13' WHERE id = ?").run(os7);

  // Link Standards to OS (rastreabilidade metrológica!)
  const linkStd = db.prepare('INSERT OR IGNORE INTO service_order_standards (service_order_id, standard_id) VALUES (?, ?)');
  linkStd.run(os1, std6);
  linkStd.run(os2, std6);
  linkStd.run(os3, std4);
  linkStd.run(os4, std2);
  linkStd.run(os5, std5);

  // Reserve Standards on Calendar
  const reserveStd = db.prepare('INSERT OR IGNORE INTO standard_reservations (standard_id, reservation_date, service_order_id, technician_name, notes) VALUES (?, ?, ?, ?, ?)');
  reserveStd.run(std6, '2026-11-25', os2, 'Everton Marques', 'Calibração Blau Farmacêutica');
  reserveStd.run(std4, '2026-11-26', os3, 'Alex Jonathan', 'Balança Marte BL3200H');
  reserveStd.run(std2, '2026-11-25', os4, 'Paulo Ricardo de Lima Ferreira', 'Conferência dimensional');
  reserveStd.run(std7, '2026-11-27', os6, 'Everton Marques', 'Validação Térmica Profarma');

  // Checklists for sample OS
  const insertChk = db.prepare('INSERT OR IGNORE INTO service_order_checklists (service_order_id, question_key, question_label, answer) VALUES (?, ?, ?, ?)');
  insertChk.run(os1, 'limpeza', 'Limpeza realizada?', 'Sim');
  insertChk.run(os1, 'testes', 'Testes funcionais realizados?', 'Sim');
  insertChk.run(os1, 'etiqueta', 'Etiqueta de calibração/QR trocada?', 'Sim');
  insertChk.run(os1, 'lacre', 'Lacre de segurança íntegro/aplicado?', 'Sim');
  insertChk.run(os1, 'problemas', 'Problemas ou anomalias detectadas?', 'Nenhuma anomalia encontrada');

  // Tickets (Chamados)
  const insertTicket = db.prepare(`
    INSERT INTO tickets (number, customer_id, equipment_id, requester_name, responsible_name, title, description, sector, category, origin, priority, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTicket.run('CHM260001', c2, e2, 'Dra. Fernanda Albuquerque', 'Everton Marques', 'Recalibração urgente Termohigrômetro Almoxarifado', 'Certificado vence nesta semana — cliente precisa de atendimento prioritário para auditoria ANVISA.', 'Temperatura e Umidade', 'Atendimento ao cliente', 'Cliente', 'Alta', 'Agendado');
  insertTicket.run('CHM260002', c1, e5, 'Carlos Eduardo Silva', 'Alex Jonathan', 'Oscilação de leitura na Balança BL3200H', 'Cliente relatou desvio de 0,2g na tara. Solicita verificação e calibração no laboratório.', 'Massa', 'Manutenção corretiva', 'Cliente', 'Normal', 'Aberto');

  // Rich initial Audit Trail (Rastreabilidade)
  logAudit(db, { entityType: 'QUOTE', entityId: q2, entityCode: 'COT260977', action: 'CREATED', actorName: 'Mayara Tamires', summary: 'Cotação COT260977 criada para Blau Farmacêutica (R$ 1.940,00).' });
  logAudit(db, { entityType: 'QUOTE', entityId: q2, entityCode: 'COT260977', action: 'STATUS_CHANGED', actorName: 'Mayara Tamires', fieldChanged: 'status', oldValue: 'AGUARDANDO_APROVACAO', newValue: 'APROVADO', summary: 'Cotação COT260977 aprovada pelo cliente.' });
  logAudit(db, { entityType: 'OS', entityId: os2, entityCode: 'OS2604487', action: 'CREATED', actorName: 'Mayara Tamires', summary: 'O.S. OS2604487 gerada automaticamente a partir da Cotação COT260977 (Item 1).' });
  logAudit(db, { entityType: 'OS', entityId: os2, entityCode: 'OS2604487', action: 'STANDARD_USED', actorName: 'Everton Marques', summary: 'Padrão DM-0042 (Termômetro Padrão Pt100, Cert. RBC-2026-0411) vinculado à O.S. OS2604487.' });
  logAudit(db, { entityType: 'PROTOCOL', entityId: p1, entityCode: 'PRT260142', action: 'CREATED', actorName: 'Mayara Tamires', summary: 'Protocolo de Entrada PRT260142 registrado (NF-e 004891) para Massa Pronta.' });
  logAudit(db, { entityType: 'OS', entityId: os3, entityCode: 'OS2604488', action: 'CREATED', actorName: 'Mayara Tamires', summary: 'O.S. OS2604488 aberta e vinculada ao Protocolo PRT260142 e Equipamento BAL-MP-07.' });
  logAudit(db, { entityType: 'OS', entityId: os1, entityCode: 'OS2604486', action: 'STATUS_CHANGED', actorName: 'Everton Marques', fieldChanged: 'status', oldValue: 'CAL', newValue: 'DIG', summary: 'O.S. OS2604486 movida de Para calibração (CAL) para Digitação / Conferência (DIG).' });
  logAudit(db, { entityType: 'OS', entityId: os4, entityCode: 'OS2604489', action: 'STATUS_CHANGED', actorName: 'Paulo Ricardo de Lima Ferreira', fieldChanged: 'status', oldValue: 'DIG', newValue: 'DEV', summary: 'Certificado CERT-26-4489 conferido; O.S. OS2604489 liberada para devolução (DEV).' });
  logAudit(db, { entityType: 'EQUIPMENT', entityId: e1, entityCode: 'TÚNEL 01 ESQUERDA', action: 'CREATED', actorName: 'Mayara Tamires', summary: 'Equipamento Câmara de Congelamento cadastrado com QR Token DM-A4F1092B.' });
}
