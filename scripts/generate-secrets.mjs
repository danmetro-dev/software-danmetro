#!/usr/bin/env node
/**
 * Gerador CSPRNG de chaves criptográficas de 256 bits para o Software Danmetro.
 * Uso no PowerShell:
 *   node scripts/generate-secrets.mjs
 *   node scripts/generate-secrets.mjs --force   (para rotacionar chaves)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const envLocalPath = path.join(process.cwd(), '.env.local');
const force = process.argv.includes('--force');

if (fs.existsSync(envLocalPath) && !force) {
  console.log('[DANMETRO] .env.local já existe. Use --force para gerar novas chaves (atenção: rotacionar DANMETRO_DATA_KEY exige re-criptografar backups/2FA).');
  process.exit(0);
}

const authSecret = crypto.randomBytes(32).toString('hex');
const dataKey = crypto.randomBytes(32).toString('hex');

const content = [
  '# Chaves CSPRNG geradas automaticamente pelo Software Danmetro',
  `# Gerado em: ${new Date().toISOString()}`,
  '# GUARDE UMA CÓPIA SEGURA EM COFRE DE SENHAS OFFLINE (NUNCA ENVIE AO GIT)',
  `DANMETRO_AUTH_SECRET=${authSecret}`,
  `DANMETRO_DATA_KEY=${dataKey}`,
  'NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS=false',
  '',
].join('\n');

fs.writeFileSync(envLocalPath, content, { mode: 0o600 });
console.log('[DANMETRO] Chaves criptográficas de 256 bits geradas com sucesso em .env.local!');
console.log('[DANMETRO] Reinicie o servidor (npm.cmd run dev / npm.cmd run start) para ativá-las.');
