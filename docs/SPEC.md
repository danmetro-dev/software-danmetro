# SPEC — Software Danmetro (Sistema Integrado de Metrologia, Serviços e Gestão)

Especificação funcional e arquitetural consolidada a partir do mapeamento do SIVS via REA, preparada para construir uma **aplicação web moderna, rápida e 100% personalizada para a Danmetro**.

---

## 1. Visão do Produto & Repaginação
O SIVS atual funciona em PHP legado + Bootstrap/jQuery (multi-página lento, visual antigo, módulo mobile separado). O **Software Danmetro** será uma **aplicação web moderna (SPA/SSR responsiva)**:
- **Interface moderna e limpa:** sidebar recolhível, busca global instantânea (`Cmd/Ctrl + K` substituindo o "S1 SPOT"), tabelas rápidas com filtros combinados sem recarregar a página, visualização em **Lista ou Kanban** para O.S. e Cotações, e modo responsivo nativo para técnicos em campo no celular/tablet.
- **Arquitetura modular e extensível:** construída em módulos desacoplados para adicionarmos facilmente **Calibração/Certificados**, **Portal CertWEB**, **Qualidade**, **Financeiro/Caixa** e **Emissão Fiscal (Focus NFe)** nas próximas fases.
- **Multi-empresa e Controle de Acesso (RBAC):** permissões granulares por módulo/ação (Admin, Gestor, Comercial, Técnico, Financeiro, Qualidade).

---

## 2. Roadmap de Construção em Fases

### Fase 1 — Núcleo Operacional & Comercial *(Começar por aqui)*
1. **Autenticação, Empresas e Usuários (RBAC)** — login, perfil, colaboradores, técnicos e vendedores.
2. **Clientes e Fornecedores** — cadastro completo (CNPJ/CPF, endereços, múltiplos contatos, categoria, status ativo/bloqueado, vendedor padrão).
3. **Catálogo / Tabela de Serviços Metrológicos** — código, descrição, grandeza/setor, procedimento técnico (`PTD-...`), faixa padrão, valor base.
4. **Equipamentos de Clientes** — instrumento, TAG, Nr. Série, Patrimônio, Modelo, Fabricante, Localização, Faixa de/até + Unidade, Pontos de calibração, Critério de aceitação, Periodicidade, Próxima calibração, geração de **Etiqueta QR Code** e histórico de O.S.
5. **Comercial — Cotações & Propostas** — cadastro com revisão (`Rev.`), itens da tabela de serviços, condições comerciais da Danmetro, acompanhamento de próximo contato, funil de status (`Aberto` → `Aguardando Aprovação` → `Aprovado` → `O.S. Emitida` → `Finalizado` / `Reprovado`), geração de **Proposta em PDF** e botão **"Gerar O.S. a partir da Cotação"**.
6. **Ordens de Serviço (O.S.)** — lista + **Kanban por Status** (todos os 17 status configuráveis), filtros avançados, linha do tempo (Abertura → Prazo → Agendamento → Realizado → Finalizado), alerta visual de prazo (Verde/Vermelho/Neutro), abas (Dados técnicos, Comercial, Peças, Anexos, Histórico, Chamado), Checklist/Meus Campos, **Assinatura Digital na tela**, resumo e impressão em PDF + atalho WhatsApp/E-mail.
7. **Protocolo de Entrada** — recebimento de instrumentos (NF-e entrada, prazo, itens/equipamentos, vínculo automático com O.S. e comprovante de entrega/retirada).
8. **Agendamento & Recursos/Padrões** — agenda diária/semanal por técnico, fila do Agendador com dados metrológicos, e **Matriz Mensal de Padrões do Laboratório** (controle de disponibilidade de padrões por setor/grandeza).
9. **Chamados & Dashboard Executivo** — abertura de chamados por cliente/equipamento, conversão em O.S., e dashboards em tempo real (O.S. por setor, técnico, status, prazos e funil comercial).

### Fase 2 — Contratos, Compras, Vendas e Configurações
- **Contratos & Cronogramas** (abertura automática de O.S. por periodicidade e validade de equipamentos)
- **Orçamentos** pós-avaliação técnica
- **Compras** (Solicitação, Pedido de Compra e Importação de XML NF-e)
- **Vendas & Estoque** (Produtos, Lotes/Validade, Tabelas de Preço, Pedidos e Faturamento)
- **Central de Configurações** (Setores, Status, Tipos, Checklists, Campos Personalizados, Layouts PDF, Ramais)

### Fase 3 — Expansão Futura *(Adicionar incrementalmente)*
- **Calibração & Emissão de Certificados (PDF com assinatura digital + cálculo de incerteza)**
- **Portal do Cliente (CertWEB)** com consulta via QR Code na etiqueta do equipamento
- **Qualidade (Documentos, Ações, Tarefas, Treinamentos, ISO/IEC 17025)**
- **Financeiro & Caixa** (Contas a pagar/receber, boletos, comissões de técnicos)
- **Integração Fiscal** (NF-e e NFS-e via Focus NFe)

---

## 3. Modelagem de Dados Principal (Entidades Core)

```text
Company (Multi-empresa)
 ├── User (Colaboradores, Técnicos, Vendedores, Perfis RBAC)
 ├── Customer (Clientes / Fornecedores)
 │    ├── CustomerContact (Contatos, Depto, Telefone, E-mail)
 │    ├── Contract (Contratos & Periodicidade)
 │    └── Equipment (Instrumentos: TAG, Série, Patrimônio, Faixa, Unidade, Pontos, Critério, Periodicidade)
 ├── ServiceCatalog (Tabela de Serviços + Procedimento PTD + Valor Base)
 ├── StandardResource (Padrões do Laboratório por Setor/Grandeza + Reservas Diárias)
 ├── Quote (Cotação + Revisão + Condições Comerciais + Próximo Contato + Status)
 │    └── QuoteItem (Serviço/Equipamento + Local Execução + Setor + Qtd + Valor)
 ├── EntryProtocol (Protocolo de Entrada + NF-e Entrada + Prazo + Status)
 ├── Ticket (Chamado por Cliente/Equipamento + Prioridade + Origem)
 └── ServiceOrder (Ordem de Serviço)
      ├── Vínculos: Customer, Equipment, Technician, Sector, ServiceType, Status, QuoteItem, Protocol, Ticket, Contract
      ├── Marcos: openedAt, dueDate, scheduledDate, completedAt, finalizedAt
      ├── Campo: checkInTime, checkOutTime, travelTime, kmDriven, signatures (tech/client)
      ├── ServiceOrderPart (Peças utilizadas)
      ├── ServiceOrderChecklist (Respostas de Meus Campos)
      ├── ServiceOrderAttachment (Fotos/Arquivos/Certificados)
      └── ServiceOrderHistory (Auditoria de mudanças de status)
```

---

## 4. Stack Tecnológica Recomendada (Aplicação Web Moderna)
- **Frontend & Backend Unificado:** **Next.js (App Router) + React + TypeScript**
- **Estilização & UI:** **Tailwind CSS + componentes modernos (shadcn/ui + Lucide Icons + Recharts)** — tema claro/escuro com identidade visual da **Danmetro**.
- **Banco de Dados & ORM:** **Prisma ORM** com **SQLite** para rodar imediatamente local sem configuração pesada (e pronto para migrar para **PostgreSQL / Supabase / Neon** na nuvem com 1 linha de config quando for publicar em produção).
- **Autenticação:** Sessão segura com JWT/cookies (`bcryptjs`) e controle de papéis (Admin, Comercial, Técnico).
- **PDF & QR Code:** Geração nativa de Propostas, O.S., Protocolos e Etiquetas QR Code direto na aplicação.
