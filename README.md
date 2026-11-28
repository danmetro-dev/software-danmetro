# Software Danmetro — Gestão em Metrologia e Qualidade

Aplicação web moderna desenvolvida para a **DANMETRO (Soluções em Metrologia e Qualidade)** com foco em **usabilidade intuitiva**, **rastreabilidade ponta a ponta** e arquitetura modular evolutiva.

## Módulos da Fase 1 (Inclusos)
- **Painel Executivo:** KPIs de O.S., alertas de prazo, gráficos por setor/técnico, funil comercial e trilha de auditoria ao vivo.
- **Ordens de Serviço:** Visualização em **Kanban arrastável** e Lista, 17 status configuráveis, cadeia visual de rastreabilidade (`Cliente → Equipamento → Cotação → Protocolo → Padrões RBC → Certificado`), Checklist/Meus Campos, Peças, **Assinatura Digital (Técnico + Cliente)** e **PDF corporativo** + WhatsApp.
- **Cotações & Propostas:** Funil **Kanban** e Lista, todas as condições comerciais da Danmetro, **Proposta em PDF** e botão **1-clique "Aprovar e Gerar O.S."**.
- **Equipamentos & Etiquetas QR:** Cadastro metrológico completo (Faixa, Unidade, Pontos, Critério, Periodicidade), **Etiqueta QR Code imprimível** e **Portal Público de Rastreabilidade** (`/rastreio/[token]`).
- **Clientes & Fornecedores:** Cadastro com visão 360° (equipamentos, cotações e O.S.).
- **Agenda Técnica & Matriz de Padrões RBC:** Fila de agendamento com dados metrológicos + Matriz Mensal interativa de reserva de padrões do laboratório.
- **Protocolos de Entrada, Chamados & Tabela de Serviços.**
- **Trilha de Auditoria Global & Busca Instantânea (`Ctrl+K`).**

## Como executar localmente
```powershell
npm install
npm run dev
```
Acesse: `http://localhost:3000`

O banco de dados SQLite é criado automaticamente em `data/danmetro.db` na primeira execução (com dados iniciais de demonstração da Danmetro).

## Autenticação, Multi-empresa e Controle de Acesso (RBAC)
O sistema conta com autenticação por sessão em cookie `HttpOnly` e controle de acesso baseado em papéis (**RBAC**) com suporte a multi-empresa:

- **Telas de acesso e governança:**
  - `/login` — Autenticação por e-mail e senha (com acesso rápido para contas de demonstração).
  - `/usuarios` — Gestão de usuários, perfis de acesso, técnicos/vendedores e cadastro de empresas.
  - `/perfil` — Dados do usuário logado e alteração de senha.
  - `/acesso-negado` — Página exibida quando o perfil atual não possui permissão para a rota solicitada.
- **Rota pública preservada:**
  - `/rastreio/[token]` — Portal Público de Rastreabilidade (acessível via QR Code sem necessidade de login).

### Perfis de Acesso (RBAC)
1. **ADMIN (`Administrador`):** Acesso total ao sistema, usuários, empresas e governança.
2. **GESTOR (`Gestor Operacional`):** Supervisão de O.S., cotações, laboratório, agenda e equipe.
3. **COMERCIAL (`Comercial`):** Cotações, propostas, clientes, chamados e conversão em O.S.
4. **TECNICO (`Técnico de Metrologia`):** Execução de O.S., calibrações, equipamentos e reserva de padrões.
5. **FINANCEIRO (`Financeiro`):** Faturamento de O.S., cotações, clientes e conferência comercial.
6. **QUALIDADE (`Qualidade & Auditoria`):** Padrões RBC, protocolos, rastreabilidade e trilha de auditoria.

### Variáveis de Ambiente Opcionais
- `DANMETRO_AUTH_SECRET` — Segredo HMAC para assinatura dos tokens de sessão (recomendado definir em produção).
- `DANMETRO_DEFAULT_PASSWORD` — Sobrescreve a senha padrão das contas de demonstração na inicialização do banco (padrão: `Danmetro@2026`).

### Contas de Demonstração
Senha padrão para todas as contas abaixo: `Danmetro@2026`

| Nome | E-mail | Perfil | Setor |
| --- | --- | --- | --- |
| Danielli | `danielli@danmetro.com.br` | `ADMIN` | Diretoria / TI |
| Gestor Operacional | `gestor@danmetro.com.br` | `GESTOR` | Operações |
| Mayara | `mayara@danmetro.com.br` | `COMERCIAL` | Comercial |
| Everton | `everton@danmetro.com.br` | `TECNICO` | Laboratório / Campo |
| Financeiro | `financeiro@danmetro.com.br` | `FINANCEIRO` | Financeiro |
| Qualidade | `qualidade@danmetro.com.br` | `QUALIDADE` | Garantia da Qualidade |
