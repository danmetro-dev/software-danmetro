import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DANMETRO_COMPANY } from './constants';
import { getDefaultDemoPassword, hashPassword } from './password';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'danmetro.db');
const SCHEMA_VERSION = 7;

declare global {
  // eslint-disable-next-line no-var
  var __danmetroDb: DatabaseSync | undefined;
  // eslint-disable-next-line no-var
  var __danmetroDbSchemaVersion: number | undefined;
}

export function getDb(): DatabaseSync {
  if (
    globalThis.__danmetroDb &&
    globalThis.__danmetroDbSchemaVersion === SCHEMA_VERSION
  ) {
    return globalThis.__danmetroDb;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = globalThis.__danmetroDb || new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initSchema(db);
  const migrationFlags = runAdditiveMigrations(db);
  seedIfEmpty(db);
  ensureDefaultAuthData(db, migrationFlags);
  ensureDocumentSequencesAndSamples(db);
  ensurePhase3SeedData(db);
  ensureSecurityData(db);

  globalThis.__danmetroDb = db;
  globalThis.__danmetroDbSchemaVersion = SCHEMA_VERSION;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      trade_name TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      cnpj TEXT NOT NULL UNIQUE,
      ie TEXT,
      tagline TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      phone TEXT,
      email TEXT,
      support_hours TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'TECNICO', -- ADMIN, GESTOR, COMERCIAL, TECNICO, FINANCEIRO, QUALIDADE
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
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_companies_active ON companies(active);
  `);
}

interface AdditiveMigrationFlags {
  addedIsTechnician: boolean;
  addedIsSeller: boolean;
}

function ensureColumns(
  db: DatabaseSync,
  table: string,
  columns: Array<[name: string, ddl: string]>
) {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  for (const [name, ddl] of columns) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl};`);
    }
  }
}

function runAdditiveMigrations(db: DatabaseSync): AdditiveMigrationFlags {
  const userCols = new Set(
    (
      db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>
    ).map((col) => col.name)
  );

  const flags: AdditiveMigrationFlags = {
    addedIsTechnician: false,
    addedIsSeller: false,
  };

  if (!userCols.has('password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT;');
  }
  if (!userCols.has('company_id')) {
    db.exec('ALTER TABLE users ADD COLUMN company_id INTEGER REFERENCES companies(id);');
  }
  if (!userCols.has('job_title')) {
    db.exec('ALTER TABLE users ADD COLUMN job_title TEXT;');
  }
  if (!userCols.has('is_technician')) {
    db.exec('ALTER TABLE users ADD COLUMN is_technician INTEGER NOT NULL DEFAULT 0;');
    flags.addedIsTechnician = true;
  }
  if (!userCols.has('is_seller')) {
    db.exec('ALTER TABLE users ADD COLUMN is_seller INTEGER NOT NULL DEFAULT 0;');
    flags.addedIsSeller = true;
  }
  if (!userCols.has('last_login_at')) {
    db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT;');
  }
  if (!userCols.has('updated_at')) {
    db.exec('ALTER TABLE users ADD COLUMN updated_at TEXT;');
  }
  if (!userCols.has('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;');
  }

  const customerCols = new Set(
    (
      db.prepare('PRAGMA table_info(customers)').all() as Array<{ name: string }>
    ).map((col) => col.name)
  );
  if (!customerCols.has('contact_type')) {
    db.exec("ALTER TABLE customers ADD COLUMN contact_type TEXT NOT NULL DEFAULT 'Cliente';");
  }

  // Enrich entry_protocols (Protocolo de Recebimento) with real SIVS fields
  const protoCols = new Set(
    (db.prepare('PRAGMA table_info(entry_protocols)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!protoCols.has('receipt_method')) {
    db.exec("ALTER TABLE entry_protocols ADD COLUMN receipt_method TEXT DEFAULT 'Cliente';");
  }
  if (!protoCols.has('receipt_doc_type')) {
    db.exec("ALTER TABLE entry_protocols ADD COLUMN receipt_doc_type TEXT DEFAULT 'NF-e';");
  }
  if (!protoCols.has('packaging_description')) {
    db.exec('ALTER TABLE entry_protocols ADD COLUMN packaging_description TEXT;');
  }
  if (!protoCols.has('quote_id')) {
    db.exec('ALTER TABLE entry_protocols ADD COLUMN quote_id INTEGER REFERENCES quotes(id);');
  }

  // Enrich quotes (Cotação) with real SIVS fields used by Ordem de Execução
  const quoteCols = new Set(
    (db.prepare('PRAGMA table_info(quotes)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!quoteCols.has('planning_summary')) {
    db.exec('ALTER TABLE quotes ADD COLUMN planning_summary TEXT;');
  }
  if (!quoteCols.has('travel_km')) {
    db.exec('ALTER TABLE quotes ADD COLUMN travel_km REAL DEFAULT 0;');
  }
  if (!quoteCols.has('travel_time')) {
    db.exec('ALTER TABLE quotes ADD COLUMN travel_time TEXT;');
  }
  if (!quoteCols.has('receipt_channel')) {
    db.exec("ALTER TABLE quotes ADD COLUMN receipt_channel TEXT DEFAULT 'E-mail';");
  }

  // Unified Document Sequences + Return Protocols + Execution Orders + Calibration Certificates
  db.exec(`
    CREATE TABLE IF NOT EXISTS document_sequences (
      doc_type TEXT PRIMARY KEY, -- PR, PD, COT, OS, OE, CERT
      label TEXT NOT NULL,
      prefix TEXT NOT NULL,
      year_yy TEXT NOT NULL,
      pad_length INTEGER NOT NULL DEFAULT 4,
      last_number INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_protocols (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      entry_protocol_id INTEGER REFERENCES entry_protocols(id) ON DELETE SET NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      delivery_method TEXT NOT NULL DEFAULT 'Entrega Empresa',
      delivery_doc_type TEXT NOT NULL DEFAULT 'Recibo',
      delivery_doc_number TEXT,
      carrier_name TEXT,
      tracking_code TEXT,
      packaging_description TEXT,
      service_order_ids_json TEXT NOT NULL DEFAULT '[]',
      items_summary TEXT,
      notes TEXT,
      return_date TEXT NOT NULL,
      received_at_client_date TEXT,
      receiver_name TEXT,
      receiver_cpf TEXT,
      receiver_signature_data TEXT,
      issued_by TEXT,
      status TEXT NOT NULL DEFAULT 'PENDENTE_ASSINATURA', -- PENDENTE_ASSINATURA, DEVOLVIDO
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS execution_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      quote_id INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      contact_name TEXT,
      contact_phone TEXT,
      service_address TEXT,
      delivery_term TEXT,
      planning_summary TEXT,
      items_json TEXT NOT NULL DEFAULT '[]',
      technical_notes TEXT,
      execution_date TEXT,
      tech_signature_data TEXT,
      tech_signed_by TEXT,
      tech_signed_at TEXT,
      client_signature_data TEXT,
      client_signed_by TEXT,
      client_signed_at TEXT,
      billing_date TEXT,
      billing_responsible TEXT,
      boleto_date TEXT,
      boleto_responsible TEXT,
      satisfaction_date TEXT,
      satisfaction_responsible TEXT,
      invoice_number TEXT,
      mobilization_fee REAL NOT NULL DEFAULT 0,
      daily_rate_fee REAL NOT NULL DEFAULT 0,
      discount_value REAL NOT NULL DEFAULT 0,
      total_value REAL NOT NULL DEFAULT 0,
      payment_date TEXT,
      status TEXT NOT NULL DEFAULT 'ABERTA', -- ABERTA, EM_EXECUCAO, CONCLUIDA, FATURADA
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calibration_certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      revision INTEGER NOT NULL DEFAULT 0,
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
      template_code TEXT DEFAULT 'DM-GERAL',
      sector TEXT NOT NULL DEFAULT 'Calibrações diversas',
      calibration_type TEXT NOT NULL DEFAULT 'Calibração rastreável',
      calibration_date TEXT,
      valid_until TEXT,
      location TEXT DEFAULT 'Laboratório DANMETRO',
      ambient_temp TEXT,
      ambient_humidity TEXT,
      standards_json TEXT NOT NULL DEFAULT '[]',
      measurements_json TEXT NOT NULL DEFAULT '[]',
      executor_name TEXT,
      typist_name TEXT,
      verifier_name TEXT,
      status TEXT NOT NULL DEFAULT 'RASCUNHO', -- RASCUNHO, DIGITACAO, VERIFICACAO, EMITIDO, ENVIADO
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_return_proto_entry ON return_protocols(entry_protocol_id);
    CREATE INDEX IF NOT EXISTS idx_return_proto_customer ON return_protocols(customer_id);
    CREATE INDEX IF NOT EXISTS idx_exec_orders_quote ON execution_orders(quote_id);
    CREATE INDEX IF NOT EXISTS idx_exec_orders_customer ON execution_orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_certs_os ON calibration_certificates(service_order_id);
    CREATE INDEX IF NOT EXISTS idx_certs_eq ON calibration_certificates(equipment_id);
  `);

  // =========================================================================
  // ISO/IEC 17025:2017 — Fase 1 (Blindagem Crítica, Padrões 17025 & Multifaixa)
  // =========================================================================
  ensureColumns(db, 'equipment', [
    ['interested_party', 'TEXT'],
    ['reading_type', "TEXT DEFAULT 'Digital'"],
    ['software_firmware', 'TEXT'],
    ['resolution', 'TEXT'],
    ['decimal_places', 'INTEGER'],
    ['division_d', 'TEXT'],
    ['verification_e', 'TEXT'],
    ['accuracy_class', 'TEXT'],
    ['q_min', 'TEXT'],
    ['decision_rule', "TEXT DEFAULT 'NAO_APLICAVEL'"],
    ['calibration_interval_agreed', 'INTEGER NOT NULL DEFAULT 0'],
    ['calibration_interval_months', 'INTEGER'],
    ['public_qr_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ]);

  ensureColumns(db, 'standard_resources', [
    ['manufacturer', 'TEXT'],
    ['model', 'TEXT'],
    ['serial_number', 'TEXT'],
    ['firmware_version', 'TEXT'],
    ['calibrating_lab', 'TEXT'],
    ['rbc_accreditation_code', 'TEXT'],
    ['traceability_statement', 'TEXT'],
    ['expanded_uncertainty', 'TEXT'],
    ['coverage_factor_k', 'TEXT'],
    ['uncertainty_unit', 'TEXT'],
    ['correction_notes', 'TEXT'],
    ['acceptance_criteria', 'TEXT'],
    ['maintenance_plan', 'TEXT'],
    ['last_check_date', 'TEXT'],
    ['next_check_date', 'TEXT'],
    ['out_of_service_reason', 'TEXT'],
    ['out_of_service_at', 'TEXT'],
    ['out_of_service_by', 'TEXT'],
  ]);

  ensureColumns(db, 'quotes', [
    ['critical_review_done', 'INTEGER NOT NULL DEFAULT 0'],
    ['critical_review_by', 'TEXT'],
    ['critical_review_at', 'TEXT'],
    ['capability_confirmed', 'INTEGER NOT NULL DEFAULT 0'],
    ['method_defined', 'INTEGER NOT NULL DEFAULT 0'],
    ['decision_rule', "TEXT DEFAULT 'NAO_APLICAVEL'"],
    ['calibration_interval_agreed', 'INTEGER NOT NULL DEFAULT 0'],
    ['calibration_interval_months', 'INTEGER'],
    ['outsourcing_informed', 'INTEGER NOT NULL DEFAULT 0'],
    ['contract_amendments_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['client_dialog_json', "TEXT NOT NULL DEFAULT '[]'"],
  ]);

  ensureColumns(db, 'entry_protocols', [
    ['receipt_condition', "TEXT NOT NULL DEFAULT 'CONFORME'"],
    ['receipt_deviations', 'TEXT'],
    ['client_consulted_at', 'TEXT'],
    ['client_decision', 'TEXT'],
    ['certificate_disclaimer', 'TEXT'],
  ]);

  ensureColumns(db, 'service_orders', [
    ['decision_rule', "TEXT DEFAULT 'NAO_APLICAVEL'"],
    ['calibration_interval_agreed', 'INTEGER NOT NULL DEFAULT 0'],
    ['calibration_interval_months', 'INTEGER'],
    ['receipt_condition', "TEXT NOT NULL DEFAULT 'CONFORME'"],
    ['receipt_deviations', 'TEXT'],
    ['client_consulted_at', 'TEXT'],
    ['client_decision', 'TEXT'],
    ['certificate_disclaimer', 'TEXT'],
  ]);

  ensureColumns(db, 'calibration_certificates', [
    ['calibration_interval_agreed', 'INTEGER NOT NULL DEFAULT 0'],
    ['calibration_interval_months', 'INTEGER'],
    ['decision_rule', "TEXT DEFAULT 'NAO_APLICAVEL'"],
    ['certificate_disclaimer', 'TEXT'],
    ['interested_party', 'TEXT'],
    ['ambient_pressure', 'TEXT'],
    ['integrity_hash', 'TEXT'],
    ['emitted_at', 'TEXT'],
    ['emitted_by', 'TEXT'],
    ['supersedes_cert_number', 'TEXT'],
    ['amendment_reason', 'TEXT'],
  ]);

  db.exec(`
    CREATE TABLE IF NOT EXISTS equipment_ranges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
      quantity TEXT NOT NULL,
      range_label TEXT,
      range_min TEXT,
      range_max TEXT,
      unit TEXT,
      resolution TEXT,
      decimal_places INTEGER,
      division_d TEXT,
      verification_e TEXT,
      accuracy_class TEXT,
      calibration_points TEXT,
      acceptance_criteria TEXT,
      decision_rule TEXT DEFAULT 'NAO_APLICAVEL',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS equipment_accessories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      serial_or_code TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      condition_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL, -- EQUIPMENT, PROTOCOL, OS, STANDARD, FNC
      entity_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      caption TEXT,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS standard_intermediate_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      standard_id INTEGER NOT NULL REFERENCES standard_resources(id) ON DELETE CASCADE,
      check_date TEXT NOT NULL,
      reference_used TEXT,
      visual_condition TEXT DEFAULT 'Sem avarias aparentes',
      readings_json TEXT NOT NULL DEFAULT '[]',
      mean_value REAL,
      std_dev REAL,
      limit_lower REAL,
      limit_upper REAL,
      result TEXT NOT NULL DEFAULT 'CONFORME', -- CONFORME, ALERTA, NAO_CONFORME
      performed_by TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificate_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_id INTEGER NOT NULL REFERENCES calibration_certificates(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL,
      reason TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      integrity_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS non_conformities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL DEFAULT 'PADRAO_FORA_SERVICO', -- PADRAO_FORA_SERVICO, INTERNA, RECLAMACAO, AUDITORIA, CHECAGEM
      standard_id INTEGER REFERENCES standard_resources(id) ON DELETE SET NULL,
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      certificate_id INTEGER REFERENCES calibration_certificates(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      impact_analysis TEXT,
      affected_os_json TEXT NOT NULL DEFAULT '[]',
      affected_certs_json TEXT NOT NULL DEFAULT '[]',
      immediate_action TEXT,
      suspend_service INTEGER NOT NULL DEFAULT 0,
      client_notified INTEGER NOT NULL DEFAULT 0,
      resume_authorized_by TEXT,
      resume_authorized_at TEXT,
      corrective_action_required INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ABERTA', -- ABERTA, EM_ANALISE, ACAO_IMPLEMENTADA, ENCERRADA
      opened_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_eq_ranges_eq ON equipment_ranges(equipment_id);
    CREATE INDEX IF NOT EXISTS idx_eq_acc_eq ON equipment_accessories(equipment_id);
    CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_std_checks_std ON standard_intermediate_checks(standard_id);
    CREATE INDEX IF NOT EXISTS idx_cert_revs_cert ON certificate_revisions(certificate_id);
    CREATE INDEX IF NOT EXISTS idx_fnc_standard ON non_conformities(standard_id);
  `);

  // =========================================================================
  // ISO/IEC 17025:2017 — Fase 2 (Ambiente §6.3, Coleta Digital & GUM §7.5/§7.6, Certificados §7.8)
  // =========================================================================
  ensureColumns(db, 'calibration_certificates', [
    ['worksheet_id', 'INTEGER'],
    ['procedure_text', 'TEXT'],
    ['signatory_name', 'TEXT'],
    ['signatory_role', 'TEXT'],
    ['signatory_registry', 'TEXT'],
    ['adjustment_performed', 'INTEGER NOT NULL DEFAULT 0'],
    ['conformity_statement', 'TEXT'],
    ['opinions_interpretations', 'TEXT'],
    ['client_supplied_data_note', 'TEXT'],
    ['outsourced_results_note', 'TEXT'],
    ['extra_results_json', "TEXT NOT NULL DEFAULT '{}'"],
  ]);

  db.exec(`
    CREATE TABLE IF NOT EXISTS lab_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      sector TEXT NOT NULL,
      temp_min REAL DEFAULT 18,
      temp_max REAL DEFAULT 25,
      humidity_min REAL DEFAULT 30,
      humidity_max REAL DEFAULT 70,
      pressure_min REAL DEFAULT 950,
      pressure_max REAL DEFAULT 1050,
      thermohygrometer_standard_id INTEGER REFERENCES standard_resources(id) ON DELETE SET NULL,
      barometer_standard_id INTEGER REFERENCES standard_resources(id) ON DELETE SET NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS environmental_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER REFERENCES lab_rooms(id) ON DELETE SET NULL,
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      recorded_at TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'MANHA', -- MANHA, TARDE, IN_LOCO, DATALOGGER
      location_label TEXT,
      temp_c REAL,
      temp_uncertainty TEXT DEFAULT '0,2',
      humidity_pct REAL,
      humidity_uncertainty TEXT DEFAULT '3',
      pressure_hpa REAL,
      thermohygrometer_tag TEXT,
      barometer_tag TEXT,
      within_limits INTEGER NOT NULL DEFAULT 1,
      alert_note TEXT,
      recorded_by TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calibration_worksheets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_order_id INTEGER NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
      certificate_id INTEGER REFERENCES calibration_certificates(id) ON DELETE SET NULL,
      equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
      template_code TEXT NOT NULL DEFAULT 'DM-GERAL',
      procedure_code TEXT,
      procedure_description TEXT,
      room_id INTEGER REFERENCES lab_rooms(id) ON DELETE SET NULL,
      environmental_log_id INTEGER REFERENCES environmental_logs(id) ON DELETE SET NULL,
      execution_location TEXT DEFAULT 'Laboratório DANMETRO',
      calibration_date TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      ambient_temp TEXT,
      ambient_humidity TEXT,
      ambient_pressure TEXT,
      reading_type TEXT DEFAULT 'Digital',
      resolution REAL DEFAULT 0.01,
      decimal_places INTEGER DEFAULT 2,
      decision_rule TEXT DEFAULT 'NAO_APLICAVEL',
      adjustment_performed INTEGER NOT NULL DEFAULT 0,
      preliminary_checks_json TEXT NOT NULL DEFAULT '{}',
      standards_snapshot_json TEXT NOT NULL DEFAULT '[]',
      points_json TEXT NOT NULL DEFAULT '[]',
      extra_tests_json TEXT NOT NULL DEFAULT '{}',
      observations TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'EM_COLETA', -- EM_COLETA, CONCLUIDA, APROVADA
      executor_name TEXT NOT NULL,
      updated_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS worksheet_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_id INTEGER NOT NULL REFERENCES calibration_worksheets(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      reason TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_env_logs_room ON environmental_logs(room_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_env_logs_os ON environmental_logs(service_order_id);
    CREATE INDEX IF NOT EXISTS idx_worksheets_os ON calibration_worksheets(service_order_id);
    CREATE INDEX IF NOT EXISTS idx_ws_revs_ws ON worksheet_revisions(worksheet_id);
  `);

  // Seed default Danmetro lab rooms (§6.3) idempotently
  const roomCount = (db.prepare('SELECT COUNT(*) as c FROM lab_rooms').get() as { c: number }).c;
  if (roomCount === 0) {
    const insRoom = db.prepare(`
      INSERT OR IGNORE INTO lab_rooms (code, name, sector, temp_min, temp_max, humidity_min, humidity_max, pressure_min, pressure_max)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insRoom.run('LAB-DIM', 'Sala Dimensional & Massa', 'Dimensional', 18, 22, 35, 65, 980, 1040);
    insRoom.run('LAB-TER', 'Sala Temperatura, Umidade & Pressão', 'Temperatura e Umidade', 18, 25, 30, 70, 980, 1040);
    insRoom.run('LAB-FOR', 'Sala Força & Ensaios Mecânicos', 'Força', 18, 26, 30, 75, 980, 1040);
    insRoom.run('CAMPO', 'Atendimento In Loco / Cliente (§6.3.5)', 'Calibrações diversas', 10, 40, 20, 85, 900, 1060);

    // Seed 2 initial shift logs for immediate testing
    const r1 = db.prepare("SELECT id FROM lab_rooms WHERE code = 'LAB-DIM'").get() as { id: number } | undefined;
    const r2 = db.prepare("SELECT id FROM lab_rooms WHERE code = 'LAB-TER'").get() as { id: number } | undefined;
    const today = new Date().toISOString().slice(0, 10);
    if (r1) {
      db.prepare(`
        INSERT INTO environmental_logs (room_id, recorded_at, shift, location_label, temp_c, temp_uncertainty, humidity_pct, humidity_uncertainty, pressure_hpa, thermohygrometer_tag, within_limits, recorded_by, notes)
        VALUES (?, ?, 'MANHA', 'Sala Dimensional & Massa', 20.4, '0,2', 52, '3', 1013, 'PAD-TER-01', 1, 'Técnico Dimensional & Massa', '[EXEMPLO] Leitura de início de turno dentro da faixa controlada (§6.3).')
      `).run(r1.id, `${today}T08:30:00`);
    }
    if (r2) {
      db.prepare(`
        INSERT INTO environmental_logs (room_id, recorded_at, shift, location_label, temp_c, temp_uncertainty, humidity_pct, humidity_uncertainty, pressure_hpa, thermohygrometer_tag, within_limits, recorded_by, notes)
        VALUES (?, ?, 'MANHA', 'Sala Temperatura, Umidade & Pressão', 22.1, '0,2', 50, '3', 1013, 'PAD-TER-01', 1, 'Técnico Temperatura & Pressão', '[EXEMPLO] Sala estabilizada e pronta para calibrações.')
      `).run(r2.id, `${today}T08:35:00`);
    }
  }

  // =========================================================================
  // ISO/IEC 17025:2017 — Fase 3 (Competência §6.2, Docs/Métodos §8.3/§7.2, Provedores §6.6, Validade §7.7)
  // =========================================================================
  db.exec(`
    CREATE TABLE IF NOT EXISTS personnel_authorizations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sector TEXT NOT NULL,
      procedure_code TEXT,
      can_execute INTEGER NOT NULL DEFAULT 1,
      can_develop_validate INTEGER NOT NULL DEFAULT 0,
      can_analyze_conformity INTEGER NOT NULL DEFAULT 0,
      can_opinions INTEGER NOT NULL DEFAULT 0,
      can_authorize_results INTEGER NOT NULL DEFAULT 0,
      registry_code TEXT,
      authorized_at TEXT NOT NULL,
      valid_until TEXT,
      authorized_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ATIVA', -- ATIVA, SUSPENSA, REVOGADA
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS personnel_trainings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL DEFAULT 'TREINAMENTO', -- FORMACAO, TREINAMENTO, SUPERVISAO, MONITORAMENTO
      title TEXT NOT NULL,
      provider TEXT,
      sector TEXT,
      procedure_code TEXT,
      completed_date TEXT NOT NULL,
      valid_until TEXT,
      hours REAL DEFAULT 0,
      efficacy_status TEXT NOT NULL DEFAULT 'EFICAZ', -- PENDENTE, EFICAZ, NAO_EFICAZ
      efficacy_notes TEXT,
      evaluator_name TEXT,
      certificate_ref TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS controlled_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      doc_category TEXT NOT NULL DEFAULT 'PTD', -- PTD, POP, MANUAL, FORMULARIO, INSTRUCAO, NORMA_EXTERNA
      origin TEXT NOT NULL DEFAULT 'INTERNO', -- INTERNO, EXTERNO
      sector TEXT DEFAULT 'Geral',
      revision INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ELABORACAO', -- ELABORACAO, VIGENTE, OBSOLETO
      effective_date TEXT,
      next_review_date TEXT,
      distribution_points TEXT,
      summary_changes TEXT,
      content_body TEXT,
      external_reference TEXT,
      author_name TEXT,
      approved_by TEXT,
      approved_at TEXT,
      obsoleted_at TEXT,
      obsolete_retention_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS document_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES controlled_documents(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL,
      status_at_snapshot TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS method_validations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES controlled_documents(id) ON DELETE CASCADE,
      record_kind TEXT NOT NULL DEFAULT 'VERIFICACAO', -- VERIFICACAO, VALIDACAO
      document_revision INTEGER NOT NULL DEFAULT 0,
      validation_date TEXT NOT NULL,
      technique TEXT,
      requirements_spec TEXT,
      performance_params TEXT,
      results_summary TEXT,
      validity_statement TEXT,
      conclusion TEXT NOT NULL DEFAULT 'ADEQUADO', -- ADEQUADO, NECESSITA_AJUSTE, NAO_ADEQUADO
      responsible_name TEXT NOT NULL,
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS method_deviations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      document_id INTEGER REFERENCES controlled_documents(id) ON DELETE SET NULL,
      procedure_code TEXT NOT NULL,
      deviation_description TEXT NOT NULL,
      technical_justification TEXT NOT NULL,
      authorized_by TEXT NOT NULL,
      client_accepted INTEGER NOT NULL DEFAULT 0,
      client_accepted_by TEXT,
      client_accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS external_providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      cnpj TEXT,
      provider_type TEXT NOT NULL DEFAULT 'LAB_CALIBRACAO_RBC',
      accreditation_code TEXT,
      accreditation_body TEXT DEFAULT 'Cgcre/Inmetro (RBC)',
      scope_services TEXT NOT NULL,
      acceptance_criteria TEXT,
      competence_requirements TEXT,
      contact_name TEXT,
      contact_email TEXT,
      contact_phone TEXT,
      qualification_status TEXT NOT NULL DEFAULT 'QUALIFICADO', -- EM_AVALIACAO, QUALIFICADO, CONDICIONAL, BLOQUEADO
      last_evaluation_date TEXT,
      next_reevaluation_date TEXT,
      average_score REAL DEFAULT 100,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS provider_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id INTEGER NOT NULL REFERENCES external_providers(id) ON DELETE CASCADE,
      eval_type TEXT NOT NULL DEFAULT 'RECEBIMENTO_CERTIFICADO',
      eval_date TEXT NOT NULL,
      reference_doc TEXT,
      standard_id INTEGER REFERENCES standard_resources(id) ON DELETE SET NULL,
      service_order_id INTEGER REFERENCES service_orders(id) ON DELETE SET NULL,
      score_quality INTEGER NOT NULL DEFAULT 100,
      score_deadline INTEGER NOT NULL DEFAULT 100,
      score_documentation INTEGER NOT NULL DEFAULT 100,
      overall_score REAL NOT NULL DEFAULT 100,
      approved_for_use INTEGER NOT NULL DEFAULT 1,
      decision TEXT NOT NULL DEFAULT 'APROVADO', -- APROVADO, APROVADO_COM_RESSALVA, REPROVADO
      actions_taken TEXT,
      evaluator_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS proficiency_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      program_name TEXT NOT NULL,
      comparison_type TEXT NOT NULL DEFAULT 'ENSAIO_PROFICIENCIA',
      provider_id INTEGER REFERENCES external_providers(id) ON DELETE SET NULL,
      provider_name TEXT NOT NULL,
      sector TEXT NOT NULL,
      measurand TEXT NOT NULL,
      unit TEXT NOT NULL,
      round_date TEXT NOT NULL,
      lab_value REAL NOT NULL,
      lab_uncertainty REAL NOT NULL,
      ref_value REAL NOT NULL,
      ref_uncertainty REAL NOT NULL,
      en_value REAL NOT NULL,
      z_score REAL,
      result TEXT NOT NULL DEFAULT 'SATISFATORIO', -- SATISFATORIO, INSATISFATORIO
      non_conformity_id INTEGER REFERENCES non_conformities(id) ON DELETE SET NULL,
      responsible_name TEXT NOT NULL,
      action_plan TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS validity_monitoring_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      year INTEGER NOT NULL,
      sector TEXT NOT NULL,
      method_type TEXT NOT NULL,
      title TEXT NOT NULL,
      standard_id INTEGER REFERENCES standard_resources(id) ON DELETE SET NULL,
      frequency TEXT NOT NULL DEFAULT 'Mensal',
      acceptance_criteria TEXT NOT NULL,
      responsible_name TEXT NOT NULL,
      last_executed_date TEXT,
      next_due_date TEXT,
      last_status TEXT NOT NULL DEFAULT 'NO_PRAZO', -- NO_PRAZO, CONFORME, FORA_CRITERIO, ATRASADO
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_pers_auth_user ON personnel_authorizations(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_pers_train_user ON personnel_trainings(user_id);
    CREATE INDEX IF NOT EXISTS idx_ctrl_docs_status ON controlled_documents(status, doc_category);
    CREATE INDEX IF NOT EXISTS idx_doc_revs_doc ON document_revisions(document_id);
    CREATE INDEX IF NOT EXISTS idx_method_val_doc ON method_validations(document_id);
    CREATE INDEX IF NOT EXISTS idx_method_dev_os ON method_deviations(service_order_id);
    CREATE INDEX IF NOT EXISTS idx_prov_eval_prov ON provider_evaluations(provider_id);
    CREATE INDEX IF NOT EXISTS idx_pt_sector ON proficiency_tests(sector, round_date DESC);
    CREATE INDEX IF NOT EXISTS idx_val_plan_year ON validity_monitoring_plans(year, sector);
  `);

  // =========================================================================
  // Arquitetura Completa de Cibersegurança (ISO/IEC 17025 §4.2 & §7.11 / LGPD / OWASP)
  // =========================================================================
  ensureColumns(db, 'users', [
    ['mfa_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['mfa_secret_enc', 'TEXT'],
    ['mfa_recovery_hashes_json', 'TEXT'],
    ['mfa_last_step', 'INTEGER'],
    ['failed_login_attempts', 'INTEGER NOT NULL DEFAULT 0'],
    ['locked_until', 'TEXT'],
    ['password_changed_at', 'TEXT'],
    ['must_change_password', 'INTEGER NOT NULL DEFAULT 0'],
  ]);

  ensureColumns(db, 'audit_logs', [
    ['prev_hash', 'TEXT'],
    ['entry_hash', 'TEXT'],
    ['ip_address', 'TEXT'],
    ['severity', "TEXT DEFAULT 'INFO'"],
  ]);

  ensureColumns(db, 'attachments', [
    ['sha256_hash', 'TEXT'],
  ]);

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jti TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      revoked_at TEXT,
      revoked_by TEXT
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'INFO',
      actor_name TEXT,
      target_email TEXT,
      ip_address TEXT,
      user_agent TEXT,
      summary TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      window_start INTEGER NOT NULL,
      blocked_until INTEGER
    );

    CREATE TABLE IF NOT EXISTS security_backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      plain_size_bytes INTEGER NOT NULL DEFAULT 0,
      sha256_plain TEXT NOT NULL,
      sha256_encrypted TEXT NOT NULL,
      encryption_alg TEXT NOT NULL DEFAULT 'AES-256-GCM',
      status TEXT NOT NULL DEFAULT 'VERIFIED',
      notes TEXT,
      created_by TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      max_login_attempts INTEGER NOT NULL DEFAULT 5,
      lockout_minutes INTEGER NOT NULL DEFAULT 15,
      idle_timeout_minutes INTEGER NOT NULL DEFAULT 60,
      session_max_hours INTEGER NOT NULL DEFAULT 8,
      require_mfa_admin INTEGER NOT NULL DEFAULT 0,
      require_strong_password INTEGER NOT NULL DEFAULT 1,
      backup_retention_days INTEGER NOT NULL DEFAULT 90,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, revoked);
    CREATE INDEX IF NOT EXISTS idx_sessions_jti ON user_sessions(jti);
    CREATE INDEX IF NOT EXISTS idx_sec_events_time ON security_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sec_events_sev ON security_events(severity, event_type);
  `);

  db.exec('CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);');

  return flags;
}

function ensureDefaultAuthData(
  db: DatabaseSync,
  flags: AdditiveMigrationFlags
) {
  // 1. Garante a empresa matriz padrão DANMETRO (idempotente)
  let defaultCompany = db
    .prepare(
      "SELECT id FROM companies WHERE is_default = 1 OR code = 'MATRIZ-PE' OR cnpj = ? LIMIT 1"
    )
    .get(DANMETRO_COMPANY.cnpj) as { id: number } | undefined;

  if (!defaultCompany) {
    const cityParts = DANMETRO_COMPANY.city.split('-').map((p) => p.trim());
    const city = cityParts[0] || 'Recife';
    const state = cityParts[1] || 'PE';
    const info = db
      .prepare(`
        INSERT INTO companies (
          code, trade_name, legal_name, cnpj, ie, tagline,
          city, state, phone, email, support_hours, is_default, active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
      `)
      .run(
        'MATRIZ-PE',
        DANMETRO_COMPANY.tradeName,
        DANMETRO_COMPANY.legalName,
        DANMETRO_COMPANY.cnpj,
        DANMETRO_COMPANY.ie,
        DANMETRO_COMPANY.tagline,
        city,
        state,
        DANMETRO_COMPANY.phone,
        DANMETRO_COMPANY.email,
        DANMETRO_COMPANY.supportHours
      );
    defaultCompany = { id: Number(info.lastInsertRowid) };
  }

  // 2. Garante contas didáticas para todos os perfis de acesso RBAC
  const defaultPassword = getDefaultDemoPassword();
  const extraRoleAccounts = [
    {
      name: 'Gestor Operacional',
      email: 'gestor@danmetro.com.br',
      role: 'GESTOR',
      sector: 'Operações',
      phone: '(81) 90000-0006',
      jobTitle: 'Gestor de Operações',
      isTechnician: 0,
      isSeller: 1,
    },
    {
      name: 'Analista Financeiro (Exemplo)',
      email: 'financeiro@danmetro.com.br',
      role: 'FINANCEIRO',
      sector: 'Financeiro',
      phone: '(81) 90000-0007',
      jobTitle: 'Analista Financeiro',
      isTechnician: 0,
      isSeller: 0,
    },
    {
      name: 'Coordenação da Qualidade',
      email: 'qualidade@danmetro.com.br',
      role: 'QUALIDADE',
      sector: 'Qualidade / ISO 17025',
      phone: '(81) 90000-0008',
      jobTitle: 'Coordenação da Qualidade',
      isTechnician: 0,
      isSeller: 0,
    },
  ];

  const findByEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)');
  const insertDemoUser = db.prepare(`
    INSERT INTO users (
      name, email, role, sector, phone, active,
      password_hash, company_id, job_title, is_technician, is_seller, token_version, updated_at
    ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 1, datetime('now'))
  `);

  for (const acc of extraRoleAccounts) {
    const exists = findByEmail.get(acc.email);
    if (!exists) {
      insertDemoUser.run(
        acc.name,
        acc.email,
        acc.role,
        acc.sector,
        acc.phone,
        hashPassword(defaultPassword),
        defaultCompany.id,
        acc.jobTitle,
        acc.isTechnician,
        acc.isSeller
      );
    }
  }

  // 3. Backfill seguro para registros existentes
  db.prepare('UPDATE users SET company_id = ? WHERE company_id IS NULL').run(
    defaultCompany.id
  );
  db.exec(
    "UPDATE users SET updated_at = COALESCE(updated_at, created_at, datetime('now')) WHERE updated_at IS NULL;"
  );
  db.exec(
    'UPDATE users SET token_version = 1 WHERE token_version IS NULL OR token_version < 1;'
  );

  if (flags.addedIsTechnician) {
    db.exec("UPDATE users SET is_technician = 1 WHERE role = 'TECNICO';");
  }
  if (flags.addedIsSeller) {
    db.exec("UPDATE users SET is_seller = 1 WHERE role = 'COMERCIAL';");
  }

  const defaultJobTitles: Record<string, string> = {
    'admin@danmetro.com.br': 'Administração / Diretoria Técnica',
    'comercial@danmetro.com.br': 'Atendimento Comercial',
    'tecnico@danmetro.com.br': 'Técnico em Metrologia (Temp. & Pressão)',
    'tecnico.lab@danmetro.com.br': 'Técnico em Metrologia (Dim. & Massa)',
  };
  const updateJobTitle = db.prepare(
    'UPDATE users SET job_title = ? WHERE LOWER(email) = LOWER(?) AND (job_title IS NULL OR TRIM(job_title) = \'\')'
  );
  for (const [email, title] of Object.entries(defaultJobTitles)) {
    updateJobTitle.run(title, email);
  }

  // 4. Backfill de password_hash com salt aleatório único para usuários sem senha
  const usersWithoutPassword = db
    .prepare(
      "SELECT id FROM users WHERE password_hash IS NULL OR TRIM(password_hash) = ''"
    )
    .all() as Array<{ id: number }>;

  if (usersWithoutPassword.length > 0) {
    const setHash = db.prepare(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    );
    for (const u of usersWithoutPassword) {
      setHash.run(hashPassword(defaultPassword), u.id);
    }
  }
}

export interface AuditEntryInput {
  entityType:
    | 'OS'
    | 'QUOTE'
    | 'EQUIPMENT'
    | 'CUSTOMER'
    | 'PROTOCOL'
    | 'RETURN_PROTOCOL'
    | 'EXECUTION_ORDER'
    | 'CERTIFICATE'
    | 'TICKET'
    | 'STANDARD'
    | 'USER'
    | 'COMPANY'
    | 'AUTH'
    | 'FNC'
    | 'ATTACHMENT'
    | 'ENVIRONMENT'
    | 'WORKSHEET'
    | 'COMPETENCE'
    | 'DOCUMENT'
    | 'PROVIDER'
    | 'VALIDITY'
    | 'SECURITY';
  entityId: number;
  entityCode: string;
  action: string;
  actorName?: string;
  fieldChanged?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  summary: string;
  ipAddress?: string | null;
  severity?: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  metadata?: Record<string, unknown>;
}

const AUDIT_GENESIS_HASH = '0'.repeat(64);

function computeAuditEntryHash(
  prevHash: string,
  row: {
    entity_type: string;
    entity_id: number;
    entity_code: string;
    action: string;
    actor_name: string;
    field_changed: string | null;
    old_value: string | null;
    new_value: string | null;
    summary: string;
    created_at: string;
  }
): string {
  const payload = JSON.stringify([
    prevHash,
    row.entity_type,
    row.entity_id,
    row.entity_code,
    row.action,
    row.actor_name,
    row.field_changed ?? '',
    row.old_value ?? '',
    row.new_value ?? '',
    row.summary,
    row.created_at,
  ]);
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

export function logAudit(db: DatabaseSync, entry: AuditEntryInput) {
  const lastRow = db
    .prepare('SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1')
    .get() as { entry_hash?: string | null } | undefined;
  const prevHash = lastRow?.entry_hash || AUDIT_GENESIS_HASH;
  const createdAt = new Date().toISOString();
  const actorName = entry.actorName || 'Sistema';
  const entryHash = computeAuditEntryHash(prevHash, {
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    entity_code: entry.entityCode,
    action: entry.action,
    actor_name: actorName,
    field_changed: entry.fieldChanged ?? null,
    old_value: entry.oldValue ?? null,
    new_value: entry.newValue ?? null,
    summary: entry.summary,
    created_at: createdAt,
  });

  const stmt = db.prepare(`
    INSERT INTO audit_logs (
      entity_type, entity_id, entity_code, action, actor_name,
      field_changed, old_value, new_value, summary, metadata_json,
      prev_hash, entry_hash, ip_address, severity, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    entry.entityType,
    entry.entityId,
    entry.entityCode,
    entry.action,
    actorName,
    entry.fieldChanged ?? null,
    entry.oldValue ?? null,
    entry.newValue ?? null,
    entry.summary,
    entry.metadata ? JSON.stringify(entry.metadata) : null,
    prevHash,
    entryHash,
    entry.ipAddress ?? null,
    entry.severity ?? 'INFO',
    createdAt
  );
}

export interface AuditChainVerification {
  valid: boolean;
  totalEntries: number;
  checkedEntries: number;
  brokenAtId: number | null;
  reason: string;
  latestHash: string | null;
}

/**
 * Verifica matematicamente toda a cadeia SHA-256 de audit_logs (§7.5.2 / §7.11.3 / §8.4).
 * Detecta instantaneamente qualquer edição manual ou exclusão de registro direto no SQLite.
 */
export function verifyAuditChain(db: DatabaseSync): AuditChainVerification {
  const rows = db
    .prepare(
      `SELECT id, entity_type, entity_id, entity_code, action, actor_name,
              field_changed, old_value, new_value, summary, created_at,
              prev_hash, entry_hash
       FROM audit_logs
       ORDER BY id ASC`
    )
    .all() as Array<{
    id: number;
    entity_type: string;
    entity_id: number;
    entity_code: string;
    action: string;
    actor_name: string;
    field_changed: string | null;
    old_value: string | null;
    new_value: string | null;
    summary: string;
    created_at: string;
    prev_hash: string | null;
    entry_hash: string | null;
  }>;

  if (rows.length === 0) {
    return {
      valid: true,
      totalEntries: 0,
      checkedEntries: 0,
      brokenAtId: null,
      reason: 'Trilha de auditoria vazia e pronta para encadeamento SHA-256.',
      latestHash: null,
    };
  }

  let expectedPrev = AUDIT_GENESIS_HASH;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.entry_hash || !r.prev_hash) {
      return {
        valid: false,
        totalEntries: rows.length,
        checkedEntries: i,
        brokenAtId: r.id,
        reason: `Registro #${r.id} sem assinatura criptográfica (prev_hash/entry_hash ausente).`,
        latestHash: expectedPrev === AUDIT_GENESIS_HASH ? null : expectedPrev,
      };
    }
    if (r.prev_hash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: rows.length,
        checkedEntries: i,
        brokenAtId: r.id,
        reason: `Quebra de encadeamento no registro #${r.id}: prev_hash não corresponde ao registro anterior (possível exclusão de log).`,
        latestHash: r.entry_hash,
      };
    }
    const recomputed = computeAuditEntryHash(expectedPrev, r);
    if (r.entry_hash !== recomputed) {
      return {
        valid: false,
        totalEntries: rows.length,
        checkedEntries: i,
        brokenAtId: r.id,
        reason: `Adulteração detectada no registro #${r.id} (${r.entity_code}): conteúdo diverge da assinatura SHA-256 original!`,
        latestHash: r.entry_hash,
      };
    }
    expectedPrev = r.entry_hash;
  }

  return {
    valid: true,
    totalEntries: rows.length,
    checkedEntries: rows.length,
    brokenAtId: null,
    reason: `Cadeia criptográfica 100% íntegra: todos os ${rows.length} registros verificados sem adulteração ou lacunas.`,
    latestHash: expectedPrev,
  };
}

export interface SecurityEventInput {
  eventType: string;
  severity?: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  actorName?: string | null;
  targetEmail?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

export function logSecurityEvent(db: DatabaseSync, ev: SecurityEventInput) {
  db.prepare(
    `INSERT INTO security_events (
      event_type, severity, actor_name, target_email, ip_address, user_agent, summary, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ev.eventType,
    ev.severity || 'INFO',
    ev.actorName ?? null,
    ev.targetEmail ?? null,
    ev.ipAddress ?? null,
    ev.userAgent ? ev.userAgent.slice(0, 260) : null,
    ev.summary,
    ev.metadata ? JSON.stringify(ev.metadata) : null,
    new Date().toISOString()
  );
}

export interface SecuritySettings {
  max_login_attempts: number;
  lockout_minutes: number;
  idle_timeout_minutes: number;
  session_max_hours: number;
  require_mfa_admin: number;
  require_strong_password: number;
  backup_retention_days: number;
  updated_by: string | null;
  updated_at: string;
}

export function getSecuritySettings(db: DatabaseSync): SecuritySettings {
  const row = db
    .prepare('SELECT * FROM security_settings WHERE id = 1')
    .get() as unknown as SecuritySettings | undefined;
  if (row) return row;
  db.prepare('INSERT OR IGNORE INTO security_settings (id) VALUES (1)').run();
  return db.prepare('SELECT * FROM security_settings WHERE id = 1').get() as unknown as SecuritySettings;
}

/**
 * Rate Limiter persistente em SQLite (janela deslizante com bloqueio temporário).
 */
export function checkRateLimit(
  db: DatabaseSync,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  blockMs: number = windowMs
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const row = db
    .prepare('SELECT count, window_start, blocked_until FROM security_rate_limits WHERE bucket_key = ?')
    .get(bucketKey) as { count: number; window_start: number; blocked_until: number | null } | undefined;

  if (row?.blocked_until && row.blocked_until > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((row.blocked_until - now) / 1000)),
    };
  }

  if (!row || now - row.window_start > windowMs) {
    db.prepare(
      `INSERT INTO security_rate_limits (bucket_key, count, window_start, blocked_until)
       VALUES (?, 1, ?, NULL)
       ON CONFLICT(bucket_key) DO UPDATE SET count = 1, window_start = excluded.window_start, blocked_until = NULL`
    ).run(bucketKey, now);
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSeconds: 0 };
  }

  const nextCount = row.count + 1;
  if (nextCount > maxRequests) {
    const blockedUntil = now + blockMs;
    db.prepare(
      'UPDATE security_rate_limits SET count = ?, blocked_until = ? WHERE bucket_key = ?'
    ).run(nextCount, blockedUntil, bucketKey);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(blockMs / 1000)),
    };
  }

  db.prepare('UPDATE security_rate_limits SET count = ? WHERE bucket_key = ?').run(nextCount, bucketKey);
  return { allowed: true, remaining: Math.max(0, maxRequests - nextCount), retryAfterSeconds: 0 };
}

function ensureSecurityData(db: DatabaseSync) {
  // 1. Garante linha singleton de configurações de segurança
  db.prepare('INSERT OR IGNORE INTO security_settings (id) VALUES (1)').run();

  // 2. Backfill idempotente do encadeamento SHA-256 para registros legados sem entry_hash
  const unchainedCount = (
    db.prepare('SELECT COUNT(*) as c FROM audit_logs WHERE entry_hash IS NULL').get() as { c: number }
  ).c;
  if (unchainedCount > 0) {
    const allRows = db
      .prepare(
        `SELECT id, entity_type, entity_id, entity_code, action, actor_name,
                field_changed, old_value, new_value, summary, created_at
         FROM audit_logs ORDER BY id ASC`
      )
      .all() as Array<{
      id: number;
      entity_type: string;
      entity_id: number;
      entity_code: string;
      action: string;
      actor_name: string;
      field_changed: string | null;
      old_value: string | null;
      new_value: string | null;
      summary: string;
      created_at: string;
    }>;

    const upd = db.prepare('UPDATE audit_logs SET prev_hash = ?, entry_hash = ? WHERE id = ?');
    let prev = AUDIT_GENESIS_HASH;
    for (const r of allRows) {
      const h = computeAuditEntryHash(prev, r);
      upd.run(prev, h, r.id);
      prev = h;
    }
  }

  // 3. Limpeza periódica de janelas de rate limit expiradas (> 24h)
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  db.prepare(
    'DELETE FROM security_rate_limits WHERE window_start < ? AND (blocked_until IS NULL OR blocked_until < ?)'
  ).run(cutoff, Date.now());
}

export function generateQrToken(prefix = 'DM'): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export type DocumentTypeCode = 'PR' | 'PD' | 'COT' | 'OS' | 'OE' | 'CERT' | 'FNC' | 'EP';

function ensurePhase3SeedData(db: DatabaseSync) {
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const nextYearIso = nextYear.toISOString().slice(0, 10);

  // 1. Matriz didática de Competência & Autorização (§6.2)
  const authCount = (
    db.prepare('SELECT COUNT(*) as c FROM personnel_authorizations').get() as { c: number }
  ).c;
  if (authCount === 0) {
    const getUser = db.prepare('SELECT id, name FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1');
    const insAuth = db.prepare(`
      INSERT INTO personnel_authorizations (
        user_id, sector, procedure_code, can_execute, can_develop_validate,
        can_analyze_conformity, can_opinions, can_authorize_results,
        registry_code, authorized_at, valid_until, authorized_by, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ATIVA', ?)
    `);

    const admin = getUser.get('admin@danmetro.com.br') as { id: number; name: string } | undefined;
    const qualidade = getUser.get('qualidade@danmetro.com.br') as { id: number; name: string } | undefined;
    const gestor = getUser.get('gestor@danmetro.com.br') as { id: number; name: string } | undefined;
    const tecTemp = getUser.get('tecnico@danmetro.com.br') as { id: number; name: string } | undefined;
    const tecLab = getUser.get('tecnico.lab@danmetro.com.br') as { id: number; name: string } | undefined;

    if (admin) {
      insAuth.run(
        admin.id, 'TODOS', null, 1, 1, 1, 1, 1,
        'RT-EXEMPLO-001', today, nextYearIso,
        'Diretoria Técnica', '[EXEMPLO] Signatário autorizado para todo o escopo, opiniões (§7.8.7) e validação de métodos.'
      );
    }
    if (qualidade) {
      insAuth.run(
        qualidade.id, 'TODOS', null, 0, 1, 1, 0, 1,
        'SGQ-17025-EX', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Análise crítica e liberação de certificados, controle documental e verificação de métodos.'
      );
    }
    if (gestor) {
      insAuth.run(
        gestor.id, 'TODOS', null, 0, 0, 1, 0, 1,
        'GESTAO-OP-EX', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Autorizado para análise crítica e liberação de resultados.'
      );
    }
    if (tecTemp) {
      insAuth.run(
        tecTemp.id, 'Temperatura e Umidade', 'PTD-012', 1, 0, 1, 0, 0,
        'TEC-MET-01', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Autorizado a executar calibrações de termômetros e termohigrômetros (aparece verde na O.S.).'
      );
      insAuth.run(
        tecTemp.id, 'Pressão', 'PTD-009', 1, 0, 1, 0, 0,
        'TEC-MET-01', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Autorizado a executar calibrações de manômetros digitais e analógicos.'
      );
    }
    if (tecLab) {
      insAuth.run(
        tecLab.id, 'Massa', 'PTD-001', 1, 0, 1, 0, 0,
        'TEC-MET-02', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Autorizado a executar calibrações de balanças (CCD92 / FCA.021).'
      );
      insAuth.run(
        tecLab.id, 'Dimensional', 'PTD-004', 1, 0, 1, 0, 0,
        'TEC-MET-02', today, nextYearIso,
        'Admin Danmetro', '[EXEMPLO] Autorizado a executar calibrações de paquímetros e micrômetros (PTD-004).'
      );
    }

    const insTrain = db.prepare(`
      INSERT INTO personnel_trainings (
        user_id, record_type, title, provider, sector, procedure_code,
        completed_date, valid_until, hours, efficacy_status, efficacy_notes,
        evaluator_name, certificate_ref, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    if (admin) {
      insTrain.run(admin.id, 'FORMACAO', '[EXEMPLO] Interpretação e Auditoria ABNT NBR ISO/IEC 17025:2017', 'Instituição Modelo de Metrologia', 'TODOS', 'MQ-001', today, nextYearIso, 24, 'EFICAZ', 'Exemplo de registro de formação com eficácia comprovada (§6.2.5).', 'Diretoria', 'CERT-TR-001', 'Admin Danmetro');
    }
    if (tecTemp) {
      insTrain.run(tecTemp.id, 'TREINAMENTO', '[EXEMPLO] Calibração de Termohigrômetros e Incerteza GUM', 'Treinamento Interno Danmetro', 'Temperatura e Umidade', 'PTD-012', today, nextYearIso, 16, 'EFICAZ', 'Comparação prática aprovada com |En| = 0,25.', 'Admin Danmetro', 'TR-EX-001', 'Admin Danmetro');
      insTrain.run(tecTemp.id, 'MONITORAMENTO', '[EXEMPLO] Monitoramento Semestral de Competência na Bancada', 'Interno Danmetro', 'Temperatura e Umidade', 'PTD-012', today, nextYearIso, 2, 'EFICAZ', 'Execução acompanhada conforme PTD-012 sem desvios.', 'Coordenação da Qualidade', 'MON-EX-001', 'Coordenação da Qualidade');
    }
    if (tecLab) {
      insTrain.run(tecLab.id, 'SUPERVISAO', '[EXEMPLO] Supervisão Prática em Calibração de Balanças (PTD-001)', 'Interno Danmetro', 'Massa', 'PTD-001', today, nextYearIso, 8, 'EFICAZ', 'Ensaios de excentricidade e repetitividade validados.', 'Admin Danmetro', 'SUP-EX-001', 'Admin Danmetro');
    }
  }

  // 2. Lista Mestra didática de Documentos Controlados (§8.3) e Validações de Métodos (§7.2)
  const docCount = (
    db.prepare('SELECT COUNT(*) as c FROM controlled_documents').get() as { c: number }
  ).c;
  if (docCount === 0) {
    const insDoc = db.prepare(`
      INSERT INTO controlled_documents (
        code, title, doc_category, origin, sector, revision, status,
        effective_date, next_review_date, distribution_points, summary_changes,
        content_body, external_reference, author_name, approved_by, approved_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'VIGENTE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insVal = db.prepare(`
      INSERT INTO method_validations (
        document_id, record_kind, document_revision, validation_date, technique,
        requirements_spec, performance_params, results_summary, validity_statement,
        conclusion, responsible_name, approved_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ADEQUADO', ?, ?)
    `);

    const dPtd001 = Number(
      insDoc.run(
        'PTD-001', '[EXEMPLO] Procedimento Técnico — Calibração de Balanças (Massa)', 'PTD', 'INTERNO', 'Massa', 1,
        today, nextYearIso, 'Laboratório Massa, O.S. e Folha de Coleta Digital', 'Emissão didática inicial alinhada à Regra de Decisão ILAC-G8.',
        'COMO USAR NA BANCADA (§8.3.2 d):\n1) Nivelar a balança e aguardar estabilização térmica;\n2) Realizar pré-carga e zerar o visor;\n3) Executar mínimo de 5 pontos com pesos padrão (PAD-MAS-01);\n4) Registrar ensaio de excentricidade (1/3 carga máx.) e repetitividade (5 leituras) na Folha Digital;\n5) Conferir incerteza GUM automática antes de gerar o certificado.',
        'EURAMET cg-18 / Portaria Inmetro 157/2022', 'Técnico Dimensional & Massa', 'Admin Danmetro', today
      ).lastInsertRowid
    );
    const dPtd004 = Number(
      insDoc.run(
        'PTD-004', '[EXEMPLO] Procedimento Técnico — Calibração de Paquímetros (Dimensional)', 'PTD', 'INTERNO', 'Dimensional', 1,
        today, nextYearIso, 'Laboratório Dimensional, O.S. e Folha de Coleta Digital', 'Versão modelo com blocos padrão Grau 0 e sala a 20 ± 2 °C.',
        'COMO USAR NA BANCADA (§8.3.2 d):\n1) Aclimatizar instrumento por 2h na sala LAB-DIM (20 °C ± 2 °C);\n2) Inspecionar bicos, orelhas e vernier;\n3) Medir 5 pontos externos com Blocos Padrão (PAD-DIM-01);\n4) Conferir medição interna, profundidade e ressalto;\n5) Salvar na Folha de Coleta e conferir veredito automático.',
        'ABNT NBR NM 216 / VDI/VDE/DGQ 2618', 'Técnico Dimensional & Massa', 'Admin Danmetro', today
      ).lastInsertRowid
    );
    const dPtd009 = Number(
      insDoc.run(
        'PTD-009', '[EXEMPLO] Procedimento Técnico — Calibração de Manômetros (Pressão)', 'PTD', 'INTERNO', 'Pressão', 1,
        today, nextYearIso, 'Laboratório Pressão e Atendimento em Campo', 'Versão modelo com 2 ciclos de subida/descida e cálculo de histerese.',
        'COMO USAR NA BANCADA (§8.3.2 d):\n1) Pré-pressurizar até 100% FE por 1 min;\n2) Executar 2 ciclos ascendentes e descendentes em 5 a 6 pontos;\n3) Usar Calibrador de Pressão Digital (PAD-PRE-01);\n4) Preencher a tabela de ciclos na Folha de Coleta para cálculo automático de histerese e erro fiducial.',
        'ABNT NBR 14105 / DKD-R 6-1', 'Técnico Temperatura & Pressão', 'Admin Danmetro', today
      ).lastInsertRowid
    );
    const dPtd012 = Number(
      insDoc.run(
        'PTD-012', '[EXEMPLO] Procedimento Técnico — Calibração de Termohigrômetros (Temperatura)', 'PTD', 'INTERNO', 'Temperatura e Umidade', 1,
        today, nextYearIso, 'Laboratório Temperatura, Equipe de Campo e Folha Digital', 'Versão modelo integrada à ficha FCA.023.',
        'COMO USAR NA BANCADA (§8.3.2 d):\n1) Conferir validade do Termômetro Padrão Pt100 (PAD-TER-01);\n2) Aguardar estabilização térmica mínima de 15 min por ponto;\n3) Registrar 3 leituras consecutivas em cada ponto na Folha Digital;\n4) Verificar condições ambientais da sala (LAB-TER) e gerar certificado em 1 clique.',
        'DOQ-CGCRE-008 / EURAMET cg-13', 'Técnico Temperatura & Pressão', 'Admin Danmetro', today
      ).lastInsertRowid
    );
    insDoc.run(
      'MQ-001', '[EXEMPLO] Manual da Qualidade — ISO/IEC 17025:2017', 'MANUAL', 'INTERNO', 'Geral', 1,
      today, nextYearIso, 'Acesso digital para toda a equipe', 'Manual modelo estruturado conforme ISO/IEC 17025:2017 (Opção A).',
      'Este registro demonstra como controlar documentos de gestão (Manuais, POPs e Normas Externas) na Lista Mestra digital. Clique em "Nova Revisão" para testar o histórico automático ou "Tornar Obsoleto" para ver a trava de segurança §8.3.2 f.',
      'ABNT NBR ISO/IEC 17025:2017', 'Coordenação da Qualidade', 'Admin Danmetro', today
    );
    insDoc.run(
      'ISO-17025', 'ABNT NBR ISO/IEC 17025:2017 — Norma de Referência (Doc. Externo)', 'NORMA_EXTERNA', 'EXTERNO', 'Geral', 3,
      '2017-12-19', nextYearIso, 'Qualidade, Diretoria e Equipe Técnica', '3ª edição vigente — exemplo de controle de documento externo (§8.3.1).',
      'Norma principal do Sistema de Gestão da Qualidade para competência de laboratórios de ensaio e calibração.',
      'ABNT Catálogo Oficial', 'Coordenação da Qualidade', 'Admin Danmetro', today
    );

    insVal.run(
      dPtd001, 'VERIFICACAO', 1, today, 'Comparação com pesos padrão Classe E2 + avaliação de incerteza GUM',
      'Incerteza compatível com balanças Classe II e III.', 'Faixa 100 g a 5 kg; incerteza alvo ≤ 0,05 g.',
      '[EXEMPLO] Ensaios replicados apresentaram |En| ≤ 0,30 e incerteza expandida dentro da meta.',
      'Exemplo didático de declaração formal de verificação de método (§7.2.1.5).',
      'Técnico Dimensional & Massa', 'Admin Danmetro'
    );
    insVal.run(
      dPtd004, 'VERIFICACAO', 1, today, 'Calibração replicada com blocos padrão Grau 0 (PAD-DIM-01)',
      'Incerteza expandida U ≤ 0,02 mm para paquímetros de 0,01 mm.', 'Faixa 0 a 150 mm a 20 ± 2 °C.',
      '[EXEMPLO] Incerteza obtida U = 0,015 mm (k = 2,00), atendendo ao requisito.',
      'Método PTD-004 verificado e apto para uso rotineiro.',
      'Técnico Dimensional & Massa', 'Admin Danmetro'
    );
    insVal.run(
      dPtd012, 'VERIFICACAO', 1, today, 'Comparação intralaboratorial + verificação de estabilidade do meio térmico',
      'Incerteza expandida U ≤ 0,3 °C na faixa 0 °C a 50 °C.', 'Estabilidade do meio ≤ 0,05 °C.',
      '[EXEMPLO] Resultados consistentes em todos os pontos com U = 0,18 °C.',
      'Método PTD-012 verificado e aprovado para calibração de termohigrômetros.',
      'Técnico Temperatura & Pressão', 'Admin Danmetro'
    );
    insVal.run(
      dPtd009, 'VERIFICACAO', 1, today, 'Verificação de linearidade e histerese contra calibrador PAD-PRE-01',
      'Incerteza expandida U ≤ 0,15% FE em manômetros até 250 bar.', '2 ciclos completos de subida e descida.',
      '[EXEMPLO] Histerese dentro do critério e U = 0,09% FE.',
      'Método PTD-009 verificado e liberado para uso.',
      'Técnico Temperatura & Pressão', 'Admin Danmetro'
    );
  }

  // 3. Provedores Externos Didáticos (§6.6)
  const provCount = (
    db.prepare('SELECT COUNT(*) as c FROM external_providers').get() as { c: number }
  ).c;
  if (provCount === 0) {
    const insProv = db.prepare(`
      INSERT INTO external_providers (
        code, name, cnpj, provider_type, accreditation_code, accreditation_body,
        scope_services, acceptance_criteria, competence_requirements,
        contact_name, contact_email, contact_phone, qualification_status,
        last_evaluation_date, next_reevaluation_date, average_score, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insEval = db.prepare(`
      INSERT INTO provider_evaluations (
        provider_id, eval_type, eval_date, reference_doc,
        score_quality, score_deadline, score_documentation, overall_score,
        approved_for_use, decision, actions_taken, evaluator_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const p1 = Number(
      insProv.run(
        'PRV-001', '[EXEMPLO] Laboratório RBC Parceiro Ltda', '00.444.555/0001-01', 'LAB_CALIBRACAO_RBC',
        'CAL 0001 (EX)', 'Cgcre/Inmetro (RBC)', 'Calibração RBC de padrões de Temperatura, Massa, Pressão e Dimensional',
        'Certificado RBC completo (§7.8.4), CMC compatível e prazo ≤ 10 dias úteis', 'Acreditação ativa ABNT NBR ISO/IEC 17025',
        'Responsável Técnico (Exemplo)', 'rbc@provedor-exemplo.com.br', '(81) 3000-1001', 'QUALIFICADO',
        today, nextYearIso, 98.3, 'Exemplo de laboratório acreditado responsável pela rastreabilidade dos padrões de referência.'
      ).lastInsertRowid
    );
    const p2 = Number(
      insProv.run(
        'PRV-002', '[EXEMPLO] Provedor de Ensaios de Proficiência Modelo', '00.555.666/0001-02', 'PROVEDOR_EP',
        'PEP 0001 (EX)', 'Cgcre/Inmetro (ISO 17043)', 'Rodadas anuais de Ensaios de Proficiência (Temperatura, Massa e Pressão)',
        'Relatório com valor designado rastreável ao SI e avaliação por Erro Normalizado (En)', 'Acreditação ABNT NBR ISO/IEC 17043',
        'Coordenação de EP (Exemplo)', 'ep@provedor-exemplo.com.br', '(11) 3000-2002', 'QUALIFICADO',
        today, nextYearIso, 96.7, 'Exemplo de provedor de EP vinculado ao módulo Validade & EP (§7.7.2).'
      ).lastInsertRowid
    );
    insProv.run(
      'PRV-003', '[EXEMPLO] Produtor de MRC & Tampões Modelo Ltda', '00.666.777/0001-03', 'PRODUTOR_MRC',
      'PMR 0001 (EX)', 'Cgcre/Inmetro (ISO 17034)', 'Fornecimento de Materiais de Referência Certificados (soluções tampão pH e condutividade)',
      'Certificado de MRC com incerteza, homogeneidade e validade mínima de 6 meses', 'Conformidade com ABNT NBR ISO 17034',
      'Atendimento Técnico (Exemplo)', 'mrc@provedor-exemplo.com.br', '(19) 3000-3003', 'QUALIFICADO',
      today, nextYearIso, 95.0, 'Exemplo de fornecedor crítico de insumos metrológicos.'
    );

    insEval.run(p1, 'RECEBIMENTO_CERTIFICADO', today, 'RBC-EX-004 (PAD-TER-01)', 100, 95, 100, 98.3, 1, 'APROVADO', '[EXEMPLO] Certificado RBC conferido no recebimento antes de liberar o padrão para uso (§6.6.2 c).', 'Coordenação da Qualidade');
    insEval.run(p2, 'REAVALIACAO_PERIODICA', today, 'Relatório EP-26-001', 100, 90, 100, 96.7, 1, 'APROVADO', '[EXEMPLO] Reavaliação periódica anual aprovada.', 'Coordenação da Qualidade');
  }

  // 4. Carta de Controle (§7.7.1 d) + Ensaios de Proficiência (§7.7.2) + Plano Anual (§7.7.1)
  const checksCount = (
    db.prepare('SELECT COUNT(*) as c FROM standard_intermediate_checks').get() as { c: number }
  ).c;
  if (checksCount === 0) {
    const stdPt100 = db.prepare("SELECT id FROM standard_resources WHERE tag = 'PAD-TER-01' LIMIT 1").get() as { id: number } | undefined;
    const stdMass = db.prepare("SELECT id FROM standard_resources WHERE tag = 'PAD-MAS-01' LIMIT 1").get() as { id: number } | undefined;
    const insCheck = db.prepare(`
      INSERT INTO standard_intermediate_checks (
        standard_id, check_date, reference_used, visual_condition, readings_json,
        mean_value, std_dev, limit_lower, limit_upper, result, performed_by, notes
      ) VALUES (?, ?, ?, 'Sem avarias aparentes', ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    if (stdPt100) {
      const ptSeries: Array<[string, number[], number, number, string, string]> = [
        ['2026-05-10', [0.01, 0.02, 0.01], 0.013, 0.006, 'CONFORME', '[EXEMPLO] Checagem mensal no ponto de gelo (0,00 °C) — estável.'],
        ['2026-06-10', [0.02, 0.02, 0.03], 0.023, 0.006, 'CONFORME', '[EXEMPLO] Dentro dos limites de controle (±0,05 °C).'],
        ['2026-07-10', [0.01, 0.03, 0.02], 0.02, 0.01, 'CONFORME', '[EXEMPLO] Sem tendência de deriva.'],
        ['2026-08-12', [0.03, 0.04, 0.03], 0.033, 0.006, 'CONFORME', '[EXEMPLO] Estabilidade mantida após uso em campo.'],
        ['2026-09-11', [0.02, 0.03, 0.02], 0.023, 0.006, 'CONFORME', '[EXEMPLO] Padrão conforme para uso.'],
        ['2026-10-12', [0.04, 0.05, 0.04], 0.043, 0.006, 'ALERTA', '[EXEMPLO] Ponto na faixa amarela de alerta (≥ 80% do limite) — demonstra detecção preventiva de tendência!'],
      ];
      for (const [dt, rds, mean, sd, res, note] of ptSeries) {
        insCheck.run(stdPt100.id, dt, 'Banho de Ponto de Gelo 0,00 °C', JSON.stringify(rds), mean, sd, -0.05, 0.05, res, 'Técnico Temperatura & Pressão', note);
      }
    }
    if (stdMass) {
      const massSeries: Array<[string, number[], number, number, string, string]> = [
        ['2026-06-05', [1000.001, 1000.002, 1000.001], 1000.001, 0.001, 'CONFORME', '[EXEMPLO] Checagem do peso de controle 1000 g.'],
        ['2026-08-05', [1000.002, 1000.001, 1000.002], 1000.002, 0.001, 'CONFORME', '[EXEMPLO] Sem deriva perceptível.'],
        ['2026-10-05', [1000.001, 1000.000, 1000.001], 1000.001, 0.001, 'CONFORME', '[EXEMPLO] Carta de controle estável.'],
      ];
      for (const [dt, rds, mean, sd, res, note] of massSeries) {
        insCheck.run(stdMass.id, dt, 'Peso de Checagem 1000 g', JSON.stringify(rds), mean, sd, 999.995, 1000.005, res, 'Técnico Dimensional & Massa', note);
      }
    }
  }

  const ptCount = (
    db.prepare('SELECT COUNT(*) as c FROM proficiency_tests').get() as { c: number }
  ).c;
  if (ptCount === 0) {
    const epProv = db.prepare("SELECT id, name FROM external_providers WHERE provider_type = 'PROVEDOR_EP' LIMIT 1").get() as
      | { id: number; name: string }
      | undefined;
    const insPt = db.prepare(`
      INSERT INTO proficiency_tests (
        code, program_name, comparison_type, provider_id, provider_name,
        sector, measurand, unit, round_date, lab_value, lab_uncertainty,
        ref_value, ref_uncertainty, en_value, z_score, result,
        responsible_name, action_plan, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insPt.run(
      'EP-26-001', '[EXEMPLO] Rodada EP Temperatura — Ponto 0,00 °C', 'ENSAIO_PROFICIENCIA',
      epProv?.id ?? null, epProv?.name || '[EXEMPLO] Provedor de Ensaios de Proficiência Modelo',
      'Temperatura e Umidade', 'Temperatura a 0,00 °C', '°C', '2026-06-15',
      0.04, 0.18, 0.01, 0.05, 0.16, 0.3, 'SATISFATORIO',
      'Técnico Temperatura & Pressão', 'Manter monitoramento mensal na Carta de Controle.', 'Exemplo de desempenho satisfatório (|En| = 0,16 ≤ 1,00).'
    );
    insPt.run(
      'EP-26-002', '[EXEMPLO] Rodada EP Massa — Balança Analítica 1000 g', 'ENSAIO_PROFICIENCIA',
      epProv?.id ?? null, epProv?.name || '[EXEMPLO] Provedor de Ensaios de Proficiência Modelo',
      'Massa', 'Massa convencional 1000 g', 'g', '2026-08-20',
      1000.012, 0.025, 1000.005, 0.008, 0.27, 0.45, 'SATISFATORIO',
      'Técnico Dimensional & Massa', 'Resultados consistentes com a incerteza declarada.', 'Exemplo de desempenho satisfatório (|En| = 0,27 ≤ 1,00).'
    );
    insPt.run(
      'EP-26-003', '[EXEMPLO] Comparação Interlaboratorial — Pressão 100 bar (Teste FNC)', 'COMPARACAO_INTERLABORATORIAL',
      epProv?.id ?? null, epProv?.name || '[EXEMPLO] Provedor de Ensaios de Proficiência Modelo',
      'Pressão', 'Pressão manométrica 100 bar', 'bar', '2026-10-10',
      100.28, 0.12, 100.10, 0.09, 1.2, 2.4, 'INSATISFATORIO',
      'Técnico Temperatura & Pressão', 'Exemplo didático: clique no botão "Abrir FNC (§7.7.3)" para testar o fluxo automático de não conformidade quando |En| > 1,00.', 'Alerta didático: |En| = 1,20 > 1,00.'
    );
  }

  const planCount = (
    db.prepare('SELECT COUNT(*) as c FROM validity_monitoring_plans').get() as { c: number }
  ).c;
  if (planCount === 0) {
    const stdPt100 = db.prepare("SELECT id FROM standard_resources WHERE tag = 'PAD-TER-01' LIMIT 1").get() as { id: number } | undefined;
    const stdMass = db.prepare("SELECT id FROM standard_resources WHERE tag = 'PAD-MAS-01' LIMIT 1").get() as { id: number } | undefined;
    const insPlan = db.prepare(`
      INSERT INTO validity_monitoring_plans (
        code, year, sector, method_type, title, standard_id, frequency,
        acceptance_criteria, responsible_name, last_executed_date, next_due_date, last_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const curYear = new Date().getFullYear();
    insPlan.run('PGV-01', curYear, 'Temperatura e Umidade', 'CARTA_CONTROLE', '[EXEMPLO] Carta de controle do padrão Pt100 (PAD-TER-01) em 0 °C', stdPt100?.id ?? null, 'Mensal', 'Desvio ≤ ±0,05 °C', 'Técnico Temperatura & Pressão', today, nextYearIso, 'CONFORME', 'Sincronizada automaticamente com a aba Cartas de Controle.');
    insPlan.run('PGV-02', curYear, 'Massa', 'CHECAGEM_INTERMEDIARIA', '[EXEMPLO] Checagem intermediária dos Pesos E2 (PAD-MAS-01)', stdMass?.id ?? null, 'Bimestral', 'Deriva ≤ ±0,005 g em 1000 g', 'Técnico Dimensional & Massa', today, nextYearIso, 'CONFORME', 'Comparação contra peso de controle retido.');
    insPlan.run('PGV-03', curYear, 'Dimensional', 'COMPARACAO_INTRALAB', '[EXEMPLO] Comparação intralaboratorial de Paquímetro entre técnicos', null, 'Semestral', '|En| ≤ 1,00 entre operadores', 'Técnico Dimensional & Massa', today, nextYearIso, 'NO_PRAZO', 'Apoia o monitoramento contínuo de competência (§6.2.5 f).');
    insPlan.run('PGV-04', curYear, 'Pressão', 'ENSAIO_PROFICIENCIA', '[EXEMPLO] Participação anual em Ensaio de Proficiência (Pressão)', null, 'Anual', '|En| ≤ 1,00', 'Coordenação da Qualidade', today, nextYearIso, 'FORA_CRITERIO', 'Vinculado ao exemplo didático EP-26-003.');
  }
}

function ensureDocumentSequencesAndSamples(db: DatabaseSync) {
  const yy = new Date().getFullYear().toString().slice(-2);
  const defaults: Array<{ type: DocumentTypeCode; label: string; prefix: string; pad: number; start: number }> = [
    { type: 'PR', label: 'Protocolo de Recebimento', prefix: 'PR', pad: 4, start: 2 },
    { type: 'PD', label: 'Protocolo de Devolução', prefix: 'PD', pad: 4, start: 0 },
    { type: 'COT', label: 'Cotação Comercial', prefix: 'COT', pad: 4, start: 3 },
    { type: 'OS', label: 'Ordem de Serviço', prefix: 'OS', pad: 5, start: 4 },
    { type: 'OE', label: 'Ordem de Execução', prefix: 'OE', pad: 4, start: 0 },
    { type: 'CERT', label: 'Certificado de Calibração', prefix: 'CERT', pad: 5, start: 2 },
    { type: 'FNC', label: 'Não Conformidade (TNC)', prefix: 'FNC', pad: 4, start: 0 },
    { type: 'EP', label: 'Ensaio de Proficiência', prefix: 'EP', pad: 3, start: 3 },
  ];

  const ins = db.prepare(`
    INSERT OR IGNORE INTO document_sequences (doc_type, label, prefix, year_yy, pad_length, last_number)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const d of defaults) {
    ins.run(d.type, d.label, d.prefix, yy, d.pad, d.start);
  }

  // Seed 1 sample Ordem de Execução didática vinculada à cotação convertida
  const oeCount = (db.prepare('SELECT COUNT(*) as c FROM execution_orders').get() as { c: number }).c;
  if (oeCount === 0) {
    const q = db.prepare(`
      SELECT qt.*, c.legal_name, c.address, c.city, c.state, c.phone as cphone
      FROM quotes qt JOIN customers c ON c.id = qt.customer_id
      ORDER BY CASE WHEN qt.status = 'OS_EMITIDA' THEN 0 ELSE 1 END, qt.id DESC LIMIT 1
    `).get() as Record<string, string | number | null> | undefined;
    if (q) {
      const linkedOs = db.prepare('SELECT * FROM service_orders WHERE quote_id = ? ORDER BY id ASC').all(Number(q.id)) as Array<Record<string, string | number | null>>;
      const qItems = db.prepare('SELECT * FROM quote_items WHERE quote_id = ? ORDER BY item_index ASC').all(Number(q.id)) as Array<Record<string, string | number | null>>;
      const itemsJson = qItems.map((it, idx) => {
        const os = linkedOs[idx];
        return {
          item_index: Number(it.item_index || idx + 1),
          os_id: os ? Number(os.id) : null,
          os_number: os ? String(os.number) : 'A gerar',
          description: String(it.description || ''),
          sector: String(it.sector || ''),
          execution_location: String(it.execution_location || 'Laboratório DANMETRO'),
          service_type: String(q.service_type || 'Calibração rastreável'),
          executed: null,
          observation: '',
        };
      });
      const oeNum = nextDocumentNumber(db, 'OE');
      db.prepare(`
        INSERT INTO execution_orders (
          number, quote_id, customer_id, contact_name, contact_phone, service_address,
          delivery_term, planning_summary, items_json, total_value, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EM_EXECUCAO', 'Equipe Comercial (Exemplo)')
      `).run(
        oeNum,
        Number(q.id),
        Number(q.customer_id),
        String(q.contact_name || ''),
        String(q.contact_phone || q.cphone || ''),
        [q.address, q.city, q.state].filter(Boolean).join(' - '),
        String(q.delivery_term || '7 dias úteis'),
        String(q.planning_summary || q.notes || '[EXEMPLO] Ordem de Execução gerada automaticamente a partir da Cotação aprovada.'),
        JSON.stringify(itemsJson),
        Number(q.total_value || 0)
      );
    }
  }

  // Seed 1 sample Protocolo de Devolução didático vinculado ao Protocolo de Recebimento
  const pdCount = (db.prepare('SELECT COUNT(*) as c FROM return_protocols').get() as { c: number }).c;
  if (pdCount === 0) {
    const pr = db.prepare('SELECT * FROM entry_protocols ORDER BY id DESC LIMIT 1').get() as Record<string, string | number | null> | undefined;
    if (pr) {
      const osList = db.prepare('SELECT id, number FROM service_orders WHERE protocol_id = ?').all(Number(pr.id)) as Array<{ id: number; number: string }>;
      const pdNum = nextDocumentNumber(db, 'PD');
      db.prepare(`
        INSERT INTO return_protocols (
          number, entry_protocol_id, customer_id, delivery_method, delivery_doc_type,
          packaging_description, service_order_ids_json, items_summary, notes,
          return_date, issued_by, status
        ) VALUES (?, ?, ?, 'Entrega Empresa', 'Recibo de Devolução', 'Embalagem original conferida e lacrada', ?, ?, '[EXEMPLO] Pronto para coleta de assinatura digital na entrega ao cliente.', ?, 'Equipe Comercial (Exemplo)', 'PENDENTE_ASSINATURA')
      `).run(
        pdNum,
        Number(pr.id),
        Number(pr.customer_id),
        JSON.stringify(osList.map((o) => o.id)),
        String(pr.items_summary || 'Instrumentos vinculados ao protocolo de entrada'),
        new Date().toISOString().slice(0, 10)
      );
    }
  }

  // Seed Certificados de Exemplo vinculados às O.S. com número de certificado
  const certCount = (db.prepare('SELECT COUNT(*) as c FROM calibration_certificates').get() as { c: number }).c;
  if (certCount === 0) {
    const osWithCert = db.prepare(`
      SELECT * FROM service_orders WHERE certificate_number IS NOT NULL AND TRIM(certificate_number) != '' ORDER BY id ASC
    `).all() as Array<Record<string, string | number | null>>;
    const insCert = db.prepare(`
      INSERT OR IGNORE INTO calibration_certificates (
        number, revision, service_order_id, customer_id, equipment_id, template_code,
        procedure_text, sector, calibration_type, calibration_date, valid_until, location,
        ambient_temp, ambient_humidity, ambient_pressure,
        standards_json, measurements_json, executor_name, typist_name, verifier_name,
        signatory_name, signatory_role, signatory_registry,
        emitted_at, emitted_by, integrity_hash, status, notes
      ) VALUES (?, 0, ?, ?, ?, 'DM-GERAL', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'Admin Danmetro', ?, 'Admin Danmetro', 'Responsável Técnico', 'RT-EXEMPLO-001', ?, ?, ?, ?, ?)
    `);
    for (const os of osWithCert) {
      const stds = db.prepare(`
        SELECT sr.tag, sr.name, sr.calibrating_lab, sr.certificate_number, sr.valid_until
        FROM service_order_standards sos JOIN standard_resources sr ON sr.id = sos.standard_id
        WHERE sos.service_order_id = ?
      `).all(Number(os.id));
      const calDate = String(os.completed_at || os.opened_at || new Date().toISOString().slice(0, 10));
      const isDone = os.status === 'FIN';
      const isPressure = String(os.sector || '').toLowerCase().includes('press');
      const samplePoints = isPressure
        ? [
            { id: 'P1', label: 'P1', unit: 'bar', nominal: 50, corrected_reference: 50.0, mean_before: 50.1, error_before: 0.1, U: 0.22, k: 2.0, decimal_places: 2, ema: 1.25, conformity_before: 'CONFORME' },
            { id: 'P2', label: 'P2', unit: 'bar', nominal: 150, corrected_reference: 150.0, mean_before: 150.2, error_before: 0.2, U: 0.24, k: 2.0, decimal_places: 2, ema: 1.25, conformity_before: 'CONFORME' },
            { id: 'P3', label: 'P3', unit: 'bar', nominal: 250, corrected_reference: 250.0, mean_before: 250.3, error_before: 0.3, U: 0.26, k: 2.0, decimal_places: 2, ema: 1.25, conformity_before: 'CONFORME' },
          ]
        : [
            { id: 'P1', label: 'P1', unit: 'mm', nominal: 30, corrected_reference: 30.0, mean_before: 30.01, error_before: 0.01, U: 0.02, k: 2.0, decimal_places: 2, ema: 0.05, conformity_before: 'CONFORME' },
            { id: 'P2', label: 'P2', unit: 'mm', nominal: 100, corrected_reference: 100.0, mean_before: 100.01, error_before: 0.01, U: 0.02, k: 2.0, decimal_places: 2, ema: 0.05, conformity_before: 'CONFORME' },
            { id: 'P3', label: 'P3', unit: 'mm', nominal: 150, corrected_reference: 150.0, mean_before: 150.02, error_before: 0.02, U: 0.03, k: 2.0, decimal_places: 2, ema: 0.05, conformity_before: 'CONFORME' },
          ];
      const emittedAt = isDone ? `${calDate}T16:30:00.000Z` : null;
      const emittedBy = isDone ? 'Admin Danmetro' : null;
      const sampleHash = isDone
        ? crypto
            .createHash('sha256')
            .update(`${os.certificate_number}|${calDate}|${JSON.stringify(samplePoints)}`)
            .digest('hex')
        : null;
      const procText = isPressure
        ? 'Calibração realizada conforme procedimento PTD-009 Rev.00 — Calibração de Manômetros e Vacuômetros.'
        : 'Calibração realizada conforme procedimento PTD-004 Rev.00 — Calibração de Paquímetros e Micrômetros.';
      const noteText = isDone
        ? '[EXEMPLO EMITIDO] Certificado congelado com hash SHA-256. Clique em "Abrir Emenda (§7.8.8)" para testar o fluxo de revisão rastreável ou em "Gerar PDF Oficial".'
        : '[EXEMPLO EM VERIFICAÇÃO] Pronto para testar o botão verde "Conferir & Emitir (§6.2.6)" (valida Matriz de Competência, segregação de funções e gera hash SHA-256).';

      insCert.run(
        String(os.certificate_number),
        Number(os.id),
        Number(os.customer_id),
        os.equipment_id ? Number(os.equipment_id) : null,
        procText,
        String(os.sector || 'Calibrações diversas'),
        String(os.service_type || 'Calibração rastreável'),
        calDate,
        String(os.execution_location || 'Laboratório DANMETRO'),
        '21,0 ± 0,2 ; k= 2,00',
        '51 ± 3 ; k= 2,00',
        '1013 hPa',
        JSON.stringify(stds),
        JSON.stringify(samplePoints),
        String(os.technician_name || 'Técnico Temperatura & Pressão'),
        emittedBy,
        emittedAt,
        emittedBy,
        sampleHash,
        isDone ? 'EMITIDO' : 'VERIFICACAO',
        noteText
      );
    }
  }
}

export function nextDocumentNumber(db: DatabaseSync, docType: DocumentTypeCode): string {
  const yy = new Date().getFullYear().toString().slice(-2);
  let seq = db.prepare('SELECT * FROM document_sequences WHERE doc_type = ?').get(docType) as
    | { prefix: string; year_yy: string; pad_length: number; last_number: number }
    | undefined;

  if (!seq) {
    const pad = docType === 'OS' || docType === 'CERT' ? 5 : 4;
    db.prepare(
      'INSERT INTO document_sequences (doc_type, label, prefix, year_yy, pad_length, last_number) VALUES (?, ?, ?, ?, ?, 0)'
    ).run(docType, docType, docType, yy, pad);
    seq = { prefix: docType, year_yy: yy, pad_length: pad, last_number: 0 };
  }

  const nextNum = seq.year_yy === yy ? Number(seq.last_number) + 1 : 1;
  db.prepare(
    "UPDATE document_sequences SET year_yy = ?, last_number = ?, updated_at = datetime('now') WHERE doc_type = ?"
  ).run(yy, nextNum, docType);

  return `${seq.prefix}-${yy}-${String(nextNum).padStart(seq.pad_length, '0')}`;
}

export function nextSequentialNumber(db: DatabaseSync, table: 'service_orders' | 'quotes' | 'entry_protocols' | 'tickets', prefix: string): string {
  if (table === 'service_orders') return nextDocumentNumber(db, 'OS');
  if (table === 'quotes') return nextDocumentNumber(db, 'COT');
  if (table === 'entry_protocols') return nextDocumentNumber(db, 'PR');

  const year = new Date().getFullYear().toString().slice(-2);
  const fullPrefix = `${prefix}-${year}-`;
  const row = db
    .prepare(`SELECT number FROM ${table} WHERE number LIKE ? ORDER BY id DESC LIMIT 1`)
    .get(`${fullPrefix}%`) as { number?: string } | undefined;

  if (!row?.number) {
    return `${fullPrefix}0001`;
  }
  const numericTail = parseInt(row.number.split('-').pop() || '0', 10) || 0;
  return `${fullPrefix}${String(numericTail + 1).padStart(4, '0')}`;
}

function seedIfEmpty(db: DatabaseSync) {
  const existing = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (existing.c > 0) return;

  const today = new Date().toISOString().slice(0, 10);
  const inDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  // Equipe didática inicial (100% fictícia — substitua ou edite em Usuários & Empresas)
  const insertUser = db.prepare(
    'INSERT INTO users (name, email, role, sector, phone) VALUES (?, ?, ?, ?, ?)'
  );
  insertUser.run('Admin Danmetro', 'admin@danmetro.com.br', 'ADMIN', 'Diretoria / Administração', '(81) 90000-0001');
  insertUser.run('Equipe Comercial (Exemplo)', 'comercial@danmetro.com.br', 'COMERCIAL', 'Comercial', '(81) 90000-0002');
  insertUser.run('Técnico Temperatura & Pressão', 'tecnico@danmetro.com.br', 'TECNICO', 'Temperatura e Umidade', '(81) 90000-0003');
  insertUser.run('Técnico Dimensional & Massa', 'tecnico.lab@danmetro.com.br', 'TECNICO', 'Dimensional', '(81) 90000-0004');

  // Clientes Didáticos (100% fictícios, claramente marcados como [EXEMPLO])
  const insertCust = db.prepare(`
    INSERT INTO customers (code, legal_name, trade_name, cnpj, ie, category, phone, email, address, city, state, seller_name, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const c1 = Number(insertCust.run('CLI-001', '[EXEMPLO] INDÚSTRIA ALIMENTOS MODELO LTDA', 'Alimentos Modelo (Exemplo)', '00.111.222/0001-01', 'ISENTO', 'Indústria', '(81) 3000-0101', 'qualidade@alimentos-exemplo.com.br', 'Av. Exemplo Industrial, 100', 'Recife', 'PE', 'Equipe Comercial (Exemplo)', 'ATIVO').lastInsertRowid);
  const c2 = Number(insertCust.run('CLI-002', '[EXEMPLO] LABORATÓRIO FARMA PADRÃO S/A', 'Farma Padrão (Exemplo)', '00.222.333/0001-02', 'ISENTO', 'Farmacêutico', '(81) 3000-0202', 'metrologia@farma-exemplo.com.br', 'Rod. Demonstração, Km 12', 'Cabo de Santo Agostinho', 'PE', 'Equipe Comercial (Exemplo)', 'ATIVO').lastInsertRowid);
  const c3 = Number(insertCust.run('CLI-003', '[EXEMPLO] ENGENHARIA & OBRAS DEMO LTDA', 'Engenharia Demo (Exemplo)', '00.333.444/0001-03', 'ISENTO', 'Engenharia', '(81) 3000-0303', 'lab@engenharia-exemplo.com.br', 'Rua dos Testes, 450', 'Jaboatão dos Guararapes', 'PE', 'Equipe Comercial (Exemplo)', 'ATIVO').lastInsertRowid);

  // Contatos Didáticos
  const insertContact = db.prepare(
    'INSERT INTO customer_contacts (customer_id, name, department, phone, email, is_primary) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertContact.run(c1, 'Contato Qualidade (Exemplo)', 'Garantia da Qualidade', '(81) 90000-1111', 'qualidade@alimentos-exemplo.com.br', 1);
  insertContact.run(c2, 'Gestor Metrologia (Exemplo)', 'Controle de Qualidade', '(81) 90000-2222', 'metrologia@farma-exemplo.com.br', 1);
  insertContact.run(c3, 'Engenheiro Responsável (Exemplo)', 'Laboratório de Ensaios', '(81) 90000-3333', 'lab@engenharia-exemplo.com.br', 1);

  // Catálogo Didático de Serviços (usado na montagem de Cotações em 1 clique)
  const insertCatalog = db.prepare(`
    INSERT INTO service_catalog (code, name, sector, procedure_code, default_type, base_price, estimated_minutes, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const s1 = Number(insertCatalog.run('SRV-MAS-01', 'Calibração de Balança até 50 kg (5 pontos + excentricidade)', 'Massa', 'PTD-001', 'Calibração rastreável', 180.0, 45, 'Calibração ao longo da faixa com ensaios de excentricidade e repetitividade.').lastInsertRowid);
  const s2 = Number(insertCatalog.run('SRV-DIM-01', 'Calibração de Paquímetro até 300 mm', 'Dimensional', 'PTD-004', 'Calibração rastreável', 95.0, 30, 'Medição externa, interna, profundidade e ressalto em 5 pontos.').lastInsertRowid);
  const s3 = Number(insertCatalog.run('SRV-TER-01', 'Calibração de Termohigrômetro Digital (3 pontos Temp/UR)', 'Temperatura e Umidade', 'PTD-012', 'Calibração rastreável', 150.0, 40, 'Calibração em câmara climática/banho térmico com sensor padrão Pt100.').lastInsertRowid);
  const s4 = Number(insertCatalog.run('SRV-PRE-01', 'Calibração de Manômetro Analógico/Digital até 400 bar', 'Pressão', 'PTD-009', 'Calibração rastreável', 130.0, 35, 'Calibração em 2 ciclos crescentes e decrescentes com cálculo de histerese.').lastInsertRowid);

  // Equipamentos Didáticos (com Etiqueta QR pronta para demonstração)
  const insertEq = db.prepare(`
    INSERT INTO equipment (
      customer_id, qr_token, name, tag, serial_number, patrimony, model, manufacturer,
      location, sector, range_min, range_max, unit, calibration_points, acceptance_criteria,
      periodicity_days, last_calibration_date, next_calibration_date, contract_name, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const e1 = Number(insertEq.run(c2, 'DM-EX-TEMP01', 'Termohigrômetro Digital (Exemplo)', 'TAG-TEMP-01', 'SN-EX-1001', 'PAT-EX-01', 'Modelo HT-EX', 'Fabricante Modelo', 'Sala Controlada 01', 'Temperatura e Umidade', '0', '50', '°C', '15, 25, 35', '±0,5 °C', 365, inDays(-30), null, 'Contrato Exemplo Anual', 'ATIVO').lastInsertRowid);
  const e2 = Number(insertEq.run(c1, 'DM-EX-MASS01', 'Balança Analítica de Bancada (Exemplo)', 'TAG-MASSA-01', 'SN-EX-2002', 'PAT-EX-02', 'Modelo BL-3200', 'Fabricante Modelo', 'Laboratório Interno', 'Massa', '0', '3200', 'g', '100, 500, 1000, 2000, 3200', '±0,05 g', 365, inDays(-60), null, null, 'ATIVO').lastInsertRowid);
  const e3 = Number(insertEq.run(c3, 'DM-EX-DIM001', 'Paquímetro Universal 150 mm (Exemplo)', 'TAG-DIM-01', 'SN-EX-3003', 'PAT-EX-03', 'Modelo PAQ-150', 'Fabricante Modelo', 'Bancada de Controle', 'Dimensional', '0', '150', 'mm', '0, 30, 60, 100, 150', '±0,05 mm', 365, inDays(-10), null, null, 'ATIVO').lastInsertRowid);
  const e4 = Number(insertEq.run(c3, 'DM-EX-PRES01', 'Manômetro Digital 0–250 bar (Exemplo)', 'TAG-PRES-01', 'SN-EX-4004', 'PAT-EX-04', 'Modelo MAN-250', 'Fabricante Modelo', 'Linha de Testes', 'Pressão', '0', '250', 'bar', '0, 50, 100, 150, 200, 250', '±0,5% FE', 365, inDays(-20), null, null, 'ATIVO').lastInsertRowid);

  // Libera QR público no equipamento #1 apenas para você testar a visualização pública (§4.2.1)
  db.prepare("UPDATE equipment SET public_qr_enabled = 1, resolution = '0,1', decimal_places = 1 WHERE id = ?").run(e1);
  db.prepare("UPDATE equipment SET resolution = '0,01', decimal_places = 2 WHERE id IN (?, ?, ?)").run(e2, e3, e4);

  // Padrões de Referência Didáticos (RBC)
  const insertStd = db.prepare(`
    INSERT INTO standard_resources (tag, name, sector, range_text, certificate_number, valid_until, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const std1 = Number(insertStd.run('PAD-DIM-01', '[EXEMPLO] Jogo de Blocos Padrão Grau 0', 'Dimensional', '0,5 até 150 mm', 'RBC-EX-001', inDays(280), 'DISPONIVEL').lastInsertRowid);
  const std2 = Number(insertStd.run('PAD-MAS-01', '[EXEMPLO] Jogo de Pesos Padrão Classe E2', 'Massa', '1 mg até 5 kg', 'RBC-EX-002', inDays(300), 'DISPONIVEL').lastInsertRowid);
  const std3 = Number(insertStd.run('PAD-PRE-01', '[EXEMPLO] Calibrador de Pressão Digital', 'Pressão', '0 até 400 bar', 'RBC-EX-003', inDays(260), 'DISPONIVEL').lastInsertRowid);
  const std4 = Number(insertStd.run('PAD-TER-01', '[EXEMPLO] Termômetro Padrão Pt100 + Indicador', 'Temperatura e Umidade', '-50 até 250 °C', 'RBC-EX-004', inDays(320), 'DISPONIVEL').lastInsertRowid);

  // Cotações Didáticas (uma em cada etapa do funil para praticar o fluxo completo)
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

  const q1 = Number(insertQuote.run('COT-26-0001', 0, c1, 'Contato Qualidade (Exemplo)', '(81) 90000-1111', 'qualidade@alimentos-exemplo.com.br', 'Qualidade', 'Equipe Comercial (Exemplo)', 'Comercial', 'Calibração rastreável', 'Por conta do cliente', 'Boleto 30 dias', '7 dias úteis', '15 dias', 'AGUARDANDO_APROVACAO', inDays(3), null, 360.0, '[EXEMPLO PASSO 1] Abra esta cotação para testar a Análise Crítica de Contrato (§7.1) e aprovação do cliente.').lastInsertRowid);
  insertQItem.run(q1, 1, s1, e2, 'Balança Analítica de Bancada (Exemplo) — calibração 5 pontos + excentricidade', 'Massa', 'Laboratório DANMETRO', 'Rastreável', 2, 180.0, 360.0);

  const q2 = Number(insertQuote.run('COT-26-0002', 0, c3, 'Engenheiro Responsável (Exemplo)', '(81) 90000-3333', 'lab@engenharia-exemplo.com.br', 'Laboratório', 'Equipe Comercial (Exemplo)', 'Comercial', 'Calibração rastreável', 'Por conta do cliente', 'Boleto 15 dias', '7 dias úteis', '15 dias', 'APROVADO', null, today, 225.0, '[EXEMPLO PASSO 2] Cotação já aprovada! Clique em "Converter em O.S." dentro dela para gerar automaticamente 1 O.S. por item + Ordem de Execução.').lastInsertRowid);
  insertQItem.run(q2, 1, s2, e3, 'Paquímetro Universal 150 mm (Exemplo) — calibração dimensional', 'Dimensional', 'Laboratório DANMETRO', 'Rastreável', 1, 95.0, 95.0);
  insertQItem.run(q2, 2, s4, e4, 'Manômetro Digital 0–250 bar (Exemplo) — calibração 2 ciclos', 'Pressão', 'Laboratório DANMETRO', 'Rastreável', 1, 130.0, 130.0);

  const q3 = Number(insertQuote.run('COT-26-0003', 0, c2, 'Gestor Metrologia (Exemplo)', '(81) 90000-2222', 'metrologia@farma-exemplo.com.br', 'Qualidade', 'Equipe Comercial (Exemplo)', 'Comercial', 'Calibração rastreável', 'Por conta da DANMETRO', 'Boleto 30 dias', '5 dias úteis', '30 dias', 'OS_EMITIDA', null, inDays(-2), 150.0, '[EXEMPLO COMPLETO] Cotação já convertida na OS-26-00002 e na Ordem de Execução OE-26-0001.').lastInsertRowid);
  insertQItem.run(q3, 1, s3, e1, 'Termohigrômetro Digital (Exemplo) — calibração 3 pontos Temp/UR', 'Temperatura e Umidade', 'Laboratório DANMETRO', 'Rastreável', 1, 150.0, 150.0);

  // Protocolos de Recebimento Didáticos (PR)
  const insertProto = db.prepare(`
    INSERT INTO entry_protocols (number, customer_id, nfe_entry_number, status, entry_date, due_date, received_by, delivered_by, items_summary, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const p1 = Number(insertProto.run('PR-26-0001', c1, 'NF-e EXEMPLO-001', 'ABERTO', inDays(-1), inDays(5), 'Equipe Comercial (Exemplo)', 'Portador do Cliente (Exemplo)', '1x Balança Analítica (TAG-MASSA-01) com fonte e prato inox', '[EXEMPLO] Recebimento sem avarias físicas — vinculado à OS-26-00001.').lastInsertRowid);
  const p2 = Number(insertProto.run('PR-26-0002', c3, 'NF-e EXEMPLO-002', 'CONCLUIDO', inDays(-5), inDays(2), 'Equipe Comercial (Exemplo)', 'Transportadora Modelo', '1x Paquímetro 150 mm (TAG-DIM-01) em estojo original', '[EXEMPLO] Equipamento já calibrado e com Protocolo de Devolução pronto para assinatura.').lastInsertRowid);

  // Ordens de Serviço Didáticas (4 estágios claros no Kanban)
  const insertOS = db.prepare(`
    INSERT INTO service_orders (
      number, customer_id, equipment_id, quote_id, quote_item_index, protocol_id,
      status, service_type, sector, execution_location, technician_name, seller_name,
      summary, problem_description, service_performed, needs_billing, estimated_value,
      opened_at, due_date, scheduled_date, completed_at, certificate_number
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const os1 = Number(insertOS.run(
    'OS-26-00001', c1, e2, null, null, p1,
    'ABT', 'Calibração rastreável', 'Massa', 'Laboratório DANMETRO', 'Técnico Dimensional & Massa', 'Equipe Comercial (Exemplo)',
    'SRV-MAS-01 | Balança Analítica (Exemplo) — 5 pontos + excentricidade | PTD-001',
    '[GUIA DE USO] Etapa ABERTA: vincule o padrão PAD-MAS-01 na aba "Padrões RBC", consulte o PTD-001 direto na tela e mova para CAL.',
    null,
    1, 180.0, inDays(-1), inDays(5), inDays(1), null, null
  ).lastInsertRowid);

  const os2 = Number(insertOS.run(
    'OS-26-00002', c2, e1, q3, 1, null,
    'CAL', 'Calibração rastreável', 'Temperatura e Umidade', 'Laboratório DANMETRO', 'Técnico Temperatura & Pressão', 'Equipe Comercial (Exemplo)',
    'SRV-TER-01 | Termohigrômetro Digital (Exemplo) — 3 pontos Temp/UR | PTD-012',
    '[GUIA DE USO] Etapa EM CALIBRAÇÃO: o padrão PAD-TER-01 já está vinculado! Clique no botão laranja "Folha de Coleta (§7.5 / GUM)" para lançar leituras e gerar o certificado em 1 clique.',
    null,
    1, 150.0, inDays(-2), inDays(3), today, null, null
  ).lastInsertRowid);

  const os3 = Number(insertOS.run(
    'OS-26-00003', c3, e4, null, null, null,
    'DIG', 'Calibração rastreável', 'Pressão', 'Laboratório DANMETRO', 'Técnico Temperatura & Pressão', 'Equipe Comercial (Exemplo)',
    'SRV-PRE-01 | Manômetro Digital 0–250 bar (Exemplo) — 2 ciclos | PTD-009',
    '[GUIA DE USO] Etapa CONFERÊNCIA: calibração realizada e certificado CERT-26-00001 criado em VERIFICAÇÃO. Abra em Certificados para testar a emissão segura com hash SHA-256.',
    'Medições concluídas com Calibrador PAD-PRE-01. Aguardando conferência e assinatura do Signatário Autorizado (§6.2.6).',
    1, 130.0, inDays(-4), inDays(2), inDays(-2), inDays(-1), 'CERT-26-00001'
  ).lastInsertRowid);

  const os4 = Number(insertOS.run(
    'OS-26-00004', c3, e3, null, null, p2,
    'FIN', 'Calibração rastreável', 'Dimensional', 'Laboratório DANMETRO', 'Técnico Dimensional & Massa', 'Equipe Comercial (Exemplo)',
    'SRV-DIM-01 | Paquímetro Universal 150 mm (Exemplo) | PTD-004',
    '[GUIA DE USO] Exemplo de fluxo 100% finalizado: Protocolo PR-26-0002 → Calibração com PAD-DIM-01 → Certificado CERT-26-00002 → Devolução.',
    'Calibração concluída com Blocos Padrão PAD-DIM-01. Instrumento aprovado e certificado entregue.',
    1, 95.0, inDays(-6), inDays(-1), inDays(-4), inDays(-3), 'CERT-26-00002'
  ).lastInsertRowid);
  db.prepare('UPDATE service_orders SET finalized_at = ? WHERE id = ?').run(inDays(-2), os4);

  // Vínculos de Padrões RBC com as O.S. (rastreabilidade metrológica)
  const linkStd = db.prepare('INSERT OR IGNORE INTO service_order_standards (service_order_id, standard_id) VALUES (?, ?)');
  linkStd.run(os1, std2);
  linkStd.run(os2, std4);
  linkStd.run(os3, std3);
  linkStd.run(os4, std1);

  // Reservas na Agenda de Padrões
  const reserveStd = db.prepare('INSERT OR IGNORE INTO standard_reservations (standard_id, reservation_date, service_order_id, technician_name, notes) VALUES (?, ?, ?, ?, ?)');
  reserveStd.run(std4, today, os2, 'Técnico Temperatura & Pressão', '[EXEMPLO] Calibração Termohigrômetro (OS-26-00002)');
  reserveStd.run(std2, inDays(1), os1, 'Técnico Dimensional & Massa', '[EXEMPLO] Calibração Balança (OS-26-00001)');

  // Checklist preenchido no exemplo concluído
  const insertChk = db.prepare('INSERT OR IGNORE INTO service_order_checklists (service_order_id, question_key, question_label, answer) VALUES (?, ?, ?, ?)');
  insertChk.run(os4, 'limpeza', 'Limpeza realizada?', 'Sim');
  insertChk.run(os4, 'testes', 'Testes funcionais realizados?', 'Sim');
  insertChk.run(os4, 'etiqueta', 'Etiqueta de calibração/QR trocada?', 'Sim');
  insertChk.run(os4, 'lacre', 'Lacre de segurança íntegro/aplicado?', 'Sim');
  insertChk.run(os4, 'problemas', 'Problemas ou anomalias detectadas?', 'Nenhuma anomalia encontrada');

  // Chamado Didático (pronto para testar conversão em O.S. em 1 clique)
  const insertTicket = db.prepare(`
    INSERT INTO tickets (number, customer_id, equipment_id, requester_name, responsible_name, title, description, sector, category, origin, priority, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTicket.run('CHM-26-0001', c1, e2, 'Contato Qualidade (Exemplo)', 'Técnico Dimensional & Massa', '[EXEMPLO] Solicitação de calibração urgente — teste "Converter em O.S."', 'Exemplo didático de chamado aberto pelo cliente. Clique em "Converter em O.S." para gerar uma Ordem de Serviço automaticamente.', 'Massa', 'Atendimento ao cliente', 'Cliente', 'Alta', 'Aberto');

  // Trilha Inicial Encadeada SHA-256 (exemplos claros)
  logAudit(db, { entityType: 'QUOTE', entityId: q3, entityCode: 'COT-26-0003', action: 'CREATED', actorName: 'Equipe Comercial (Exemplo)', summary: '[EXEMPLO] Cotação COT-26-0003 criada para Farma Padrão (R$ 150,00).' });
  logAudit(db, { entityType: 'OS', entityId: os2, entityCode: 'OS-26-00002', action: 'CREATED', actorName: 'Equipe Comercial (Exemplo)', summary: '[EXEMPLO] O.S. OS-26-00002 gerada automaticamente a partir da Cotação COT-26-0003.' });
  logAudit(db, { entityType: 'OS', entityId: os2, entityCode: 'OS-26-00002', action: 'STANDARD_USED', actorName: 'Técnico Temperatura & Pressão', summary: '[EXEMPLO] Padrão PAD-TER-01 (Cert. RBC-EX-004) vinculado à OS-26-00002 para rastreabilidade.' });
  logAudit(db, { entityType: 'PROTOCOL', entityId: p1, entityCode: 'PR-26-0001', action: 'CREATED', actorName: 'Equipe Comercial (Exemplo)', summary: '[EXEMPLO] Protocolo de Recebimento PR-26-0001 registrado para Alimentos Modelo.' });
  logAudit(db, { entityType: 'EQUIPMENT', entityId: e1, entityCode: 'TAG-TEMP-01', action: 'CREATED', actorName: 'Admin Danmetro', summary: '[EXEMPLO] Equipamento Termohigrômetro Digital cadastrado com QR Token DM-EX-TEMP01.' });
}
