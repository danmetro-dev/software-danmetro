# Regras do Projeto — Software Danmetro

## 1. Mini Forms Obrigatório ao Fechar Alterações (Commit, PR & Nova Issue)

- **Sempre que finalizar uma entrega que altere arquivos do projeto** (nova funcionalidade, correção, refatoração, layout PDF ou documentação), acione a skill `.agents/skills/entrega-git-issue/SKILL.md` e abra o **Mini Formulário interativo** via `ask_question` para coletar as informações essenciais de **Commit**, **Pull Request** e/ou **Nova Issue no GitHub**.
- **Nunca rode `git push` automaticamente** sem confirmação explícita do usuário no formulário (ou se ele já pediu explicitamente o envio na mensagem atual).
- **Trava de segurança Git:** nunca inclua `.env.local`, `data/` (`danmetro.db`, `.danmetro.key`, `backups/`), senhas ou credenciais reais em commits.

## 2. Fluxo de Trabalho em Dupla (`FLUXO_DE_TRABALHO.md`)

- Siga as diretrizes de colaboração documentadas em `FLUXO_DE_TRABALHO.md` (1 Issue = 1 Branch = 1 PR, divisão por módulo vertical e alerta ao parceiro ao tocar em `src/lib/db.ts`, `src/lib/rbac.ts`, `src/lib/constants.ts`, `src/components/AppShell.tsx` ou `package.json`).
- Em ambiente Windows PowerShell 5.1, utilize sempre `npm.cmd` (ex.: `npm.cmd run build`, `npm.cmd run dev`) e nunca encadeie comandos com `&&`.
- Em alterações de schema SQLite (`src/lib/db.ts`), use apenas migrações aditivas (`CREATE TABLE IF NOT EXISTS` / `ensureColumns`) e incremente `SCHEMA_VERSION`.
- Em toda nova API (`src/app/api/**`), aplique `requireAuth(...)` e registre eventos críticos com `logAudit(...)`.
