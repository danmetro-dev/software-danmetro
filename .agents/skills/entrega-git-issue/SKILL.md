---
name: entrega-git-issue
description: >-
  Abre um mini formulário interativo (via ask_question) no Antigravity CLI sempre que
  uma alteração de código ou documentação for concluída no Software Danmetro, coletando
  as informações essenciais para gerar/executar o commit padronizado, o resumo de Pull
  Request e a descrição de uma nova Issue no GitHub.
---

# Mini Forms de Entrega — Commit, PR & Nova Issue (Software Danmetro)

Use esta skill automaticamente ao concluir alterações em arquivos do projeto ou sempre que o usuário pedir para fechar uma entrega, commitar, abrir PR ou criar uma nova Issue.

## Etapa 1 — Abrir o Mini Forms Interativo (`ask_question`)

Chame a ferramenta `ask_question` com as **5 perguntas essenciais abaixo** (curtas, diretas e em português). O usuário pode selecionar opções ou escolher "Outro" para digitar texto livre:

1. **O que você quer gerar com esta entrega?** (`is_multi_select: false`)
   - `(Recommended) Commit + Push + Texto de Pull Request`
   - `Commit + Push + Nova Issue para o próximo passo`
   - `Apenas Commit + Push`
   - `Apenas Nova Issue no GitHub`
   - `Não enviar ao GitHub agora`

2. **Qual o tipo principal desta alteração (ou da nova Issue)?** (`is_multi_select: false`)
   - `(Recommended) feat — Nova funcionalidade`
   - `fix — Correção de bug`
   - `feat(pdf) — Layout oficial / Impressão`
   - `security — Cibersegurança / Auditoria`
   - `refactor / docs — Melhoria interna ou documentação`

3. **Quais módulos do Software Danmetro foram afetados?** (`is_multi_select: true`)
   - `(Recommended) O.S., Cotações e Protocolos (PR/PD/OE)`
   - `Folha de Coleta GUM e Certificados`
   - `Equipamentos QR, Padrões RBC e Ambiente (§6.3–§6.5)`
   - `Qualidade ISO 17025 (Fase 3 / Fase 4 SGQ)`
   - `Cibersegurança, Usuários, Auth e Infraestrutura`

4. **Algum arquivo central foi alterado (aviso importante para o parceiro)?** (`is_multi_select: true`)
   - `(Recommended) Nenhum arquivo central (baixo risco de conflito)`
   - `Banco SQLite (src/lib/db.ts — migração/SCHEMA_VERSION)`
   - `Permissões ou Menu (src/lib/rbac.ts / AppShell.tsx)`
   - `Constantes ou Pacotes (constants.ts / package.json / .env.example)`

5. **Validação e destino Git:** (`is_multi_select: false`)
   - `(Recommended) Validar build (npm.cmd run build) e enviar na branch da tarefa`
   - `Validar build e enviar direto na main (ajuste rápido)`
   - `Apenas montar comandos e textos (eu executo no PowerShell)`

## Etapa 2 — Pergunta Complementar (somente se pediu Nova Issue)

Se o usuário escolheu gerar uma **Nova Issue** e ainda não informou qual será o assunto da próxima tarefa, faça uma única chamada rápida de `ask_question` perguntando:
- **Qual será o foco da nova Issue?**
  - `(Recommended) Layouts oficiais dos documentos Danmetro (PDF)`
  - `ISO/IEC 17025 Fase 4 — Reclamações (§7.9) e Ações Corretivas (§8.7)`
  - `ISO/IEC 17025 Fase 4 — Riscos (§8.5), Auditorias (§8.8) e Análise Crítica (§8.9)`
  - `Melhoria de usabilidade / Correção de bug`

## Etapa 3 — Verificações Obrigatórias Antes de Qualquer Commit/Push

1. **Segurança (obrigatório):** verifique `git status` para confirmar que `.env.local`, `data/` (`danmetro.db`, `.danmetro.key`, `backups/`) e arquivos privados **não** estão na lista.
2. **Build (se não for apenas documentação):** valide com `npm.cmd run build` (Windows PowerShell) antes de commitar.
3. **Banco (`src/lib/db.ts`):** se o usuário marcou alteração em `db.ts`, confirme se a migração é aditiva e se `SCHEMA_VERSION` foi incrementado (para atualizar o banco local do parceiro automaticamente).

## Etapa 4 — Entregáveis Gerados com Base nas Respostas

Conforme a escolha da Pergunta 1:

- **Se incluir Commit / Push:**
  - Monte a mensagem no padrão **Conventional Commits** (`tipo(escopo): resumo objetivo em português`), incluindo referência à Issue (`Closes #XX`) se informada.
  - Execute `git add` / `git commit` / `git push` se o shell estiver apontando para a pasta do repositório; caso contrário, entregue o bloco PowerShell pronto para copiar e colar (sem usar `&&` no PowerShell 5.1).
- **Se incluir Pull Request:**
  - Entregue o texto preenchido seguindo [.github/pull_request_template.md](../../../.github/pull_request_template.md), destacando na seção de avisos qualquer arquivo central tocado para o parceiro.
- **Se incluir Nova Issue:**
  - Entregue **Título**, **Labels** e **Corpo em Markdown** seguindo [.github/ISSUE_TEMPLATE/tarefa.md](../../../.github/ISSUE_TEMPLATE/tarefa.md) (ou `bug.md` se for `fix`), já com o link `https://github.com/danmetro-dev/software-danmetro/issues/new`.
- **Se escolheu "Não enviar ao GitHub agora":**
  - Apenas confirme que nenhuma ação Git foi executada e encerre de forma concisa.
