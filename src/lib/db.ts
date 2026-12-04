import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DANMETRO_COMPANY } from './constants';
import { getDefaultDemoPassword, hashPassword } from './password';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'danmetro.db');
const SCHEMA_VERSION = 5;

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
      template_code TEXT DEFAULT 'MODELO-BASE',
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

  ensureDocumentSequencesAndSamples(db);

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
      template_code TEXT NOT NULL DEFAULT 'SIVS001',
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
        INSERT INTO environmental_logs (room_id, recorded_at, shift, location_label, temp_c, temp_uncertainty, humidity_pct, humidity_uncertainty, pressure_hpa, thermohygrometer_tag, within_limits, recorded_by)
        VALUES (?, ?, 'MANHA', 'Sala Dimensional & Massa', 20.4, '0,2', 52, '3', 1013, 'DM-0182', 1, 'Paulo Ricardo de Lima Ferreira')
      `).run(r1.id, `${today}T08:30:00`);
    }
    if (r2) {
      db.prepare(`
        INSERT INTO environmental_logs (room_id, recorded_at, shift, location_label, temp_c, temp_uncertainty, humidity_pct, humidity_uncertainty, pressure_hpa, thermohygrometer_tag, within_limits, recorded_by)
        VALUES (?, ?, 'MANHA', 'Sala Temperatura, Umidade & Pressão', 22.1, '0,2', 50, '3', 1013, 'DM-0182', 1, 'Everton Marques')
      `).run(r2.id, `${today}T08:35:00`);
    }
  }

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

  // 2. Garante contas demo para os 3 papéis que não existiam no seed original
  const defaultPassword = getDefaultDemoPassword();
  const extraRoleAccounts = [
    {
      name: 'Carlos Henrique',
      email: 'gestor@danmetro.com.br',
      role: 'GESTOR',
      sector: 'Operações',
      phone: '(81) 99911-0006',
      jobTitle: 'Gestor de Operações',
      isTechnician: 0,
      isSeller: 1,
    },
    {
      name: 'Patrícia Souza',
      email: 'financeiro@danmetro.com.br',
      role: 'FINANCEIRO',
      sector: 'Financeiro',
      phone: '(81) 99911-0007',
      jobTitle: 'Analista Financeira',
      isTechnician: 0,
      isSeller: 0,
    },
    {
      name: 'Renata Oliveira',
      email: 'qualidade@danmetro.com.br',
      role: 'QUALIDADE',
      sector: 'Qualidade / ISO 17025',
      phone: '(81) 99911-0008',
      jobTitle: 'Coordenadora da Qualidade',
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
    'danielli@danmetro.com.br': 'Diretora Geral',
    'mayara@danmetro.com.br': 'Consultora Comercial',
    'everton@danmetro.com.br': 'Técnico em Metrologia',
    'paulo@danmetro.com.br': 'Técnico em Metrologia',
    'alex@danmetro.com.br': 'Técnico em Metrologia',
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
    | 'WORKSHEET';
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
    entry.actorName || 'Sistema',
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

export type DocumentTypeCode = 'PR' | 'PD' | 'COT' | 'OS' | 'OE' | 'CERT' | 'FNC';

function ensureDocumentSequencesAndSamples(db: DatabaseSync) {
  const yy = new Date().getFullYear().toString().slice(-2);
  const defaults: Array<{ type: DocumentTypeCode; label: string; prefix: string; pad: number; start: number }> = [
    { type: 'PR', label: 'Protocolo de Recebimento', prefix: 'PR', pad: 4, start: 689 },
    { type: 'PD', label: 'Protocolo de Devolução', prefix: 'PD', pad: 4, start: 569 },
    { type: 'COT', label: 'Cotação Comercial', prefix: 'COT', pad: 4, start: 980 },
    { type: 'OS', label: 'Ordem de Serviço', prefix: 'OS', pad: 5, start: 4492 },
    { type: 'OE', label: 'Ordem de Execução', prefix: 'OE', pad: 4, start: 100 },
    { type: 'CERT', label: 'Certificado de Calibração', prefix: 'CERT', pad: 5, start: 4492 },
    { type: 'FNC', label: 'Não Conformidade (TNC)', prefix: 'FNC', pad: 4, start: 0 },
  ];

  const ins = db.prepare(`
    INSERT OR IGNORE INTO document_sequences (doc_type, label, prefix, year_yy, pad_length, last_number)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const d of defaults) {
    ins.run(d.type, d.label, d.prefix, yy, d.pad, d.start);
  }

  // Seed 1 sample Ordem de Execução linked to existing quote + OS if empty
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EM_EXECUCAO', 'Mayara Tamires')
      `).run(
        oeNum,
        Number(q.id),
        Number(q.customer_id),
        String(q.contact_name || ''),
        String(q.contact_phone || q.cphone || ''),
        [q.address, q.city, q.state].filter(Boolean).join(' - '),
        String(q.delivery_term || '7 dias úteis'),
        String(q.planning_summary || q.notes || 'Execução programada conforme cotação aprovada.'),
        JSON.stringify(itemsJson),
        Number(q.total_value || 0)
      );
    }
  }

  // Seed 1 sample Protocolo de Devolução linked to existing Protocolo de Recebimento if empty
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
        ) VALUES (?, ?, ?, 'Entrega Empresa', 'Recibo', 'Embalagem original lacrada', ?, ?, 'Instrumentos calibrados e conferidos.', ?, 'Mayara Tamires', 'PENDENTE_ASSINATURA')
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

  // Seed initial Calibration Certificates for existing O.S. that already have certificate_number
  const certCount = (db.prepare('SELECT COUNT(*) as c FROM calibration_certificates').get() as { c: number }).c;
  if (certCount === 0) {
    const osWithCert = db.prepare(`
      SELECT * FROM service_orders WHERE certificate_number IS NOT NULL AND TRIM(certificate_number) != '' ORDER BY id ASC
    `).all() as Array<Record<string, string | number | null>>;
    const insCert = db.prepare(`
      INSERT OR IGNORE INTO calibration_certificates (
        number, revision, service_order_id, customer_id, equipment_id, template_code,
        sector, calibration_type, calibration_date, valid_until, location,
        standards_json, executor_name, status, notes
      ) VALUES (?, 0, ?, ?, ?, 'FCA.023', ?, ?, ?, ?, ?, ?, ?, ?, 'Base pronta para integração do modelo oficial Danmetro.')
    `);
    for (const os of osWithCert) {
      const stds = db.prepare(`
        SELECT sr.tag, sr.name, sr.certificate_number, sr.valid_until
        FROM service_order_standards sos JOIN standard_resources sr ON sr.id = sos.standard_id
        WHERE sos.service_order_id = ?
      `).all(Number(os.id));
      const calDate = String(os.completed_at || os.opened_at || new Date().toISOString().slice(0, 10));
      const valid = new Date(`${calDate.slice(0, 10)}T00:00:00`);
      valid.setDate(valid.getDate() + 365);
      insCert.run(
        String(os.certificate_number),
        Number(os.id),
        Number(os.customer_id),
        os.equipment_id ? Number(os.equipment_id) : null,
        String(os.sector || 'Calibrações diversas'),
        String(os.service_type || 'Calibração rastreável'),
        calDate,
        valid.toISOString().slice(0, 10),
        String(os.execution_location || 'Laboratório DANMETRO'),
        JSON.stringify(stds),
        String(os.technician_name || 'Everton Marques'),
        os.status === 'FIN' ? 'ENVIADO' : os.status === 'DIG' ? 'DIGITACAO' : 'VERIFICACAO'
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
