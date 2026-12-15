## Resumo da Entrega
<!-- Explique de forma objetiva o que foi criado ou corrigido -->

**Issue vinculada:** Closes #

---

## O que foi alterado
- [ ] Frontend / Telas (`src/app/**`)
- [ ] APIs (`src/app/api/**`)
- [ ] Banco de dados / Schema (`src/lib/db.ts` — `SCHEMA_VERSION` incrementado?)
- [ ] Permissões / RBAC (`src/lib/rbac.ts`)
- [ ] Segurança / Autenticação / Auditoria
- [ ] Documentação / Templates PDF

---

## Como testar
1. Rode `git pull` e `npm.cmd run dev`
2. Acesse a tela `/...`
3. Teste o cenário: ...

---

## Checklist Obrigatório antes do Merge
- [ ] `npm.cmd run build` passou com **0 erros** (TypeScript + ESLint)
- [ ] Conferi `git status` — nenhum arquivo sensível (`.env.local`, `data/`, chaves ou backups) incluído
- [ ] Toda nova API valida autenticação e permissão com `requireAuth(...)`
- [ ] Ações críticas registram evidência com `logAudit(...)`
- [ ] Se alterei `src/lib/db.ts`, usei apenas migração aditiva e incrementei `SCHEMA_VERSION`
- [ ] Sem dados antigos/SIVS ou credenciais reais hardcoded
