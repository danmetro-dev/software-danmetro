# Fluxo de Trabalho da Equipe — Software Danmetro

Guia prático para **2 desenvolvedores** trabalharem em paralelo no **Software Danmetro** sem sobrescrever o código um do outro, mantendo o banco local estável, a cibersegurança intacta e a branch `main` sempre pronta para rodar.

---

## 1. Regra de Ouro (GitHub Flow para Dupla)

```text
main (sempre estável, nunca quebrar)
 ├── feat/issue-01-layouts-pdf      ← Dev A desenvolve e abre Pull Request
 └── feat/issue-02-reclamacoes-79   ← Dev B desenvolve e abre Pull Request
```

1. **Nunca commite direto na `main`.** Toda alteração nasce em uma branch própria e entra na `main` via **Pull Request (PR)**.
2. **1 Issue = 1 Branch = 1 Pull Request.** Cada tarefa ganha uma Issue no GitHub, com um responsável atribuído (`Assignee`).
3. **Quem abre o PR NÃO faz merge sozinho** (regra de 4 olhos): o parceiro baixa/revisa o PR, testa se necessário e aprova o merge.
4. **Build obrigatório antes do PR:** só abra PR depois que `npm.cmd run build` passar sem nenhum erro de TypeScript ou ESLint.

---

## 2. Primeira Configuração (Onboarding do Parceiro no Windows)

Quando o seu parceiro clonar o projeto pela primeira vez no PowerShell:

```powershell
# 1. Clonar o repositório
git clone https://github.com/danmetro-dev/software-danmetro.git
cd software-danmetro

# 2. Instalar dependências
npm.cmd install

# 3. Gerar chaves criptográficas locais de 256 bits (.env.local)
# (Cada máquina gera as suas próprias chaves — nunca compartilhe .env.local pelo Git!)
node scripts/generate-secrets.mjs

# 4. Validar build e subir a aplicação
npm.cmd run build
npm.cmd run dev
```

- Acesse `http://localhost:3000/login`.
- Na primeira execução, o banco didático `data/danmetro.db` é criado automaticamente com dados `[EXEMPLO]` (100% fictícios).
- **Login inicial didático:** `admin@danmetro.com.br` | **Senha:** `Danmetro@2026`.
- Caso precise zerar o banco local para testar a base didática do zero (preservando `.env.local` e backups):

```powershell
# Pare o servidor (Ctrl+C) antes de rodar
node scripts/reset-didactic-db.mjs
npm.cmd run dev
```

---

## 3. Quadro de Tarefas no GitHub (Kanban)

Criem um **GitHub Project** (Board) no repositório `danmetro-dev/software-danmetro` com **5 colunas**:

| Coluna | O que fica aqui |
| --- | --- |
| **Backlog** | Ideias futuras e próximos requisitos da ISO/IEC 17025 |
| **A Fazer** | Issues detalhadas e prontas para alguém pegar |
| **Em Andamento** | Máximo **1 Issue por pessoa** por vez (evita trabalho pela metade) |
| **Em Revisão (PR)** | Pull Request aberto aguardando revisão do parceiro |
| **Concluído** | PR aprovado, mergeado na `main` e Issue fechada |

> **Dica:** Ao escrever `Closes #12` na descrição do Pull Request, o GitHub fecha a Issue `#12` automaticamente no momento do merge.

---

## 4. Rotina Diária (Passo a Passo no PowerShell)

### Passo 1 — Começar uma tarefa nova (sempre a partir da `main` atualizada)
```powershell
git checkout main
git pull origin main
git checkout -b feat/issue-01-nome-curto
```

**Padrão de nomes de branch:**
- `feat/issue-XX-descricao-curta` → funcionalidade nova
- `fix/issue-XX-descricao-curta` → correção de bug
- `refactor/issue-XX-descricao-curta` → melhoria interna sem mudar comportamento
- `security/issue-XX-descricao-curta` → ajuste de segurança
- `docs/issue-XX-descricao-curta` → documentação

### Passo 2 — Desenvolver e fazer commits pequenos
Use o padrão **Conventional Commits** (o mesmo já adotado no repositório):
- `feat(pdf): aplica layout oficial no certificado DM-GERAL`
- `feat(sgq): implementa modulo de reclamacoes ISO 17025 7.9`
- `fix(gum): corrige arredondamento de graus de liberdade efetivos`
- `security(auth): reforca validacao de sessao expirada`
- `docs: atualiza fluxo de trabalho da equipe`

```powershell
git status
git add .
git commit -m "feat(modulo): resumo claro do que foi feito"
```

### Passo 3 — Sincronizar com a `main` antes de abrir o PR
Se o seu parceiro mergeou algo na `main` enquanto você trabalhava, traga as mudanças dele para a sua branch antes do PR:

```powershell
git fetch origin
git merge origin/main
# Se houver conflito, resolva nos arquivos, salve e faça: git add . ; git commit
npm.cmd run build
```

### Passo 4 — Enviar a branch e abrir o Pull Request
```powershell
git push -u origin feat/issue-01-nome-curto
```
No GitHub, clique em **Compare & pull request**, preencha o checklist automático do PR e marque o parceiro como **Reviewer**.

### Passo 5 — Revisão e Merge (Parceiro)
O parceiro revisa o diff no GitHub (ou testa localmente rodando `git fetch origin ; git checkout feat/issue-01-nome-curto ; npm.cmd run dev`), aprova e clica em **Squash and merge** (ou **Merge pull request**) e apaga a branch antiga.

### Passo 6 — Limpeza local após merge
```powershell
git checkout main
git pull origin main
git branch -d feat/issue-01-nome-curto
```

---

## 5. Como Evitar Conflitos de Código (Divisão Inteligente)

Em um time de 2 pessoas, conflitos acontecem quando ambos editam o mesmo arquivo ao mesmo tempo.

### Regra de Divisão por Módulo Vertical
Cada pessoa assume uma fatia **independente** de ponta a ponta (tela + API + lógica):
- **Exemplo real para o próximo ciclo:**
  - **Dev A:** Layouts oficiais de PDF (`src/app/certificados/[id]/page.tsx`, `src/app/cotacoes/[id]/page.tsx`, `src/app/protocolos/**`, `src/app/ordens-servico/[id]/page.tsx`, `src/app/ordens-execucao/[id]/page.tsx`).
  - **Dev B:** Novo módulo da Fase 4 SGQ — ex.: Reclamações §7.9 (`src/app/reclamacoes/**`, `src/app/api/complaints/**`).

### Arquivos "Quentes" (Avisar o parceiro antes de editar!)
Antes de alterar qualquer um destes 5 arquivos centrais, mande uma mensagem rápida ao parceiro:
1. `src/lib/db.ts` — esquema do banco SQLite
2. `src/lib/constants.ts` — listas de status, setores e constantes
3. `src/lib/rbac.ts` e `src/lib/rbac-labels.ts` — permissões de perfil
4. `src/components/AppShell.tsx` — menu lateral
5. `package.json` — instalação de novos pacotes npm

### Regra Obrigatória para Mudanças no Banco (`src/lib/db.ts`)
Como cada dev tem seu próprio `data/danmetro.db` local:
- **Sempre use migrações aditivas** dentro de `runAdditiveMigrations(db)` (`CREATE TABLE IF NOT EXISTS ...` e `ensureColumns(db, 'tabela', [...])`).
- **Nunca** altere ou apague colunas já existentes de forma destrutiva sem combinar com o parceiro.
- Sempre **incremente `SCHEMA_VERSION`** no topo de `src/lib/db.ts` quando adicionar tabelas ou colunas novas — assim o banco do parceiro atualiza automaticamente ao rodar `npm.cmd run dev` após `git pull`.
- **Atenção ao TypeScript com `node:sqlite`:** ao tipar retorno de `.get()`, use `as unknown as MeuTipo | undefined` e nunca passe `Record<string, unknown>` direto em `.run(...)` (use `Record<string, string | number | null>`).

---

## 6. Regras Inegociáveis de Segurança e ISO/IEC 17025

Todo Pull Request deve respeitar estes critérios:
- **Zero segredos no Git:** nunca commitar `.env.local`, `data/`, `.danmetro.key`, certificados privados ou backups `.dmbak.enc`.
- **Autenticação e RBAC em todas as APIs:** toda nova rota em `src/app/api/**` deve chamar `await requireAuth(req, 'permissao:adequada')` logo no início.
- **Trilha de auditoria:** toda criação, edição relevante, emissão ou mudança de status deve chamar `logAudit(db, { ... })`.
- **Zero retrabalho / rastreabilidade:** novos registros devem herdar dados já existentes (cliente, equipamento, O.S., FNC) em vez de pedir redigitação.
- **Tipagem limpa:** `npm.cmd run build` obrigatório antes de cada PR.

---

## 7. Trabalhando em Dupla com o Antigravity CLI (`agy`)

Vocês dois podem usar o `agy` para acelerar o desenvolvimento sem perder consistência:

1. **Abra o `agy` sempre dentro da pasta real do projeto** (`C:\Users\...\software danmetro`) — isso garante que comandos de terminal e paths funcionem sem atrito.
2. **Sincronize antes de começar:** rode `git checkout main ; git pull origin main ; git checkout -b feat/issue-XX-...` **antes** de pedir ao `agy` para implementar a tarefa.
3. **Alinhe antes de codar em tarefas grandes:** use `/plan` no `agy` para revisar a arquitetura da sua Issue antes de sair editando arquivos quentes (`db.ts`, `rbac.ts`).
4. **Valide antes de encerrar a sessão:** peça/rode `npm.cmd run build` e confira `git status` e `git diff --stat` antes do commit.
5. **Escopo focado:** peça ao `agy` para mexer apenas nos arquivos da sua Issue, evitando alterações paralelas em arquivos que o parceiro esteja editando.
6. **Mini Forms automático de entrega:** ao final de qualquer alteração, o `agy` abre automaticamente o Mini Formulário interativo (definido em `AGENTS.md` + `.agents/skills/entrega-git-issue/SKILL.md`) para gerar seu commit padronizado, resumo de Pull Request e/ou nova Issue no GitHub sem esquecer nada.

---

## 8. Configuração Recomendada no GitHub (Fazer 1 Vez)

No repositório `danmetro-dev/software-danmetro` → **Settings**:
1. **Collaborators:** adicionar o usuário GitHub do seu parceiro com permissão **Write** (ou **Maintain**).
2. **Branches → Add branch ruleset (para `main`):**
   - Marcar **Require a pull request before merging** (1 aprovação).
   - Marcar **Block force pushes** e **Restrict deletions**.
3. **Projects:** criar o board Kanban com as 5 colunas da Seção 3.

---

## 9. Cadência Simples de Alinhamento (5 a 15 min)

- **Início da semana (15 min):** escolher juntos as 2–4 Issues da semana e dividir quem pega cada módulo (garantindo que não batam nos mesmos arquivos).
- **Check-in rápido diário (5 min no WhatsApp/Discord):**
  1. O que fechei / abri PR ontem?
  2. Qual Issue/branch vou trabalhar hoje?
  3. Vou precisar mexer em `db.ts`, `rbac.ts` ou `AppShell.tsx`?
- **Ao abrir PR:** avisar o parceiro com o link do PR para revisão rápida (idealmente no mesmo dia) para ninguém ficar travado.
