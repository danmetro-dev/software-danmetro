#!/usr/bin/env node
/**
 * Reinicia o banco SQLite local (data/danmetro.db) para gerar do zero
 * a base 100% didática e livre de dados antigos/SIVS.
 *
 * Preserva intactos:
 *  - .env.local (chaves de 256 bits)
 *  - data/.danmetro.key (se existir)
 *  - data/backups/ (backups criptografados AES-256-GCM)
 *
 * Uso (PowerShell):
 *   node scripts/reset-didactic-db.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(process.cwd(), 'data');
const targets = ['danmetro.db', 'danmetro.db-wal', 'danmetro.db-shm'];

let removed = 0;

for (const file of targets) {
  const fullPath = path.join(dataDir, file);
  if (!fs.existsSync(fullPath)) continue;
  try {
    fs.unlinkSync(fullPath);
    console.log(`[DANMETRO] Removido: data/${file}`);
    removed++;
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
    if (code === 'EBUSY' || code === 'EPERM') {
      console.error(
        `\n[ERRO] O arquivo data/${file} está em uso pelo servidor Next.js.`
      );
      console.error(
        'Pare o servidor (Ctrl+C na janela do terminal onde ele está rodando) e execute este script novamente.\n'
      );
      process.exit(1);
    }
    throw err;
  }
}

if (removed === 0) {
  console.log('[DANMETRO] Nenhum banco antigo encontrado em data/. Um banco didático novo será criado ao iniciar o servidor.');
} else {
  console.log('\n[DANMETRO] Banco antigo removido com sucesso!');
}

console.log('[DANMETRO] Preservados: .env.local, chaves criptográficas e pasta data/backups/.');
console.log('[DANMETRO] Próximo passo: inicie o servidor (npm.cmd run dev ou npm.cmd run build; npm.cmd run start).');
console.log('[DANMETRO] Login inicial didático: admin@danmetro.com.br  |  Senha: Danmetro@2026');
