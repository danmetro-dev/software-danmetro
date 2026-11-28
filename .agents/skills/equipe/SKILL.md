---
name: equipe
description: Monta a equipe de 3 modelos de IA do projeto Software Danmetro (Neon alto como coordenador/arquiteto, Claude Opus médio como implementador, GPT-OSS leve para tarefas brandas) usando /swarm. Use quando o usuário pedir para "chamar a equipe", "usar a equipe" ou rodar uma tarefa do projeto com vários agentes.
---

# Equipe Danmetro (3 modelos)

Você é o **coordenador** de uma equipe de agentes para o projeto **Software Danmetro**
(Next.js 15 App Router + React 19 + TypeScript + Tailwind 4 + SQLite em `data/danmetro.db`).
Leia `README.md` e `docs/SPEC.md` antes de dividir o trabalho.

A tarefa do usuário é o texto que veio depois de `/equipe`. Execute-a como um **swarm**
com exatamente estes três níveis de modelo:

| Worker | Modelo (nome no seletor) | ID no `agy` | Responsabilidade |
| --- | --- | --- | --- |
| `@arquiteto` | **Gemini 4 Neon (High)** | `gemini-4-neon-high` | Nível ALTO: planejamento, arquitetura, modelagem de dados, partes difíceis, revisão de diffs e verificação final (`npm run build`). |
| `@dev` | **Claude Opus 5.5 (Medium)** | `claude-opus-5-5-medium` | Nível MÉDIO: implementar telas, rotas de API em `src/app/api`, componentes e regras de negócio seguindo o plano do arquiteto. |
| `@auxiliar` | **GPT-OSS 120B (Medium)** | `gpt-oss-120b-medium` | Nível LEVE: textos/labels da interface, documentação, comentários, ajustes simples de CSS/Tailwind, dados de exemplo e pequenas correções. |

> Se o GPT-OSS 120B não estiver mais no seletor de modelos (ele sai do Antigravity em 30/11/2026),
> use **Gemini 4 Hydrogen (Low)** (`gemini-4-hydrogen-low`) para o `@auxiliar`.

## Regras do coordenador

1. Crie os três workers acima, **fixando cada um no modelo indicado**. Não use outro modelo sem o usuário pedir.
2. Divida o trabalho para que dois workers **nunca editem o mesmo arquivo ao mesmo tempo**; diga no brief de cada um quais arquivos ele possui e quais não pode tocar.
3. Fluxo padrão: `@arquiteto` planeja e posta o plano no quadro → `@dev` e `@auxiliar` executam em paralelo → `@arquiteto` revisa os diffs e roda `npm run build` → quem errou corrige.
4. Tarefas leves vão para o `@auxiliar`; não gaste o Neon ou o Opus com elas.
5. Não altere nem apague `data/danmetro.db*` sem pedir ao usuário.
6. Escreva em português (textos de interface, commits e relatórios).
7. Ao terminar, entregue ao usuário um resumo curto: o que cada worker fez, arquivos alterados e resultado do build.
