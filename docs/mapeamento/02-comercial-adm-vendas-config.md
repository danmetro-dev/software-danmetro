# Módulo 02 — Comercial, Administrativo, Vendas, Mobile, Meu SIVS e Configurações

Baseado na inspeção direta via REA (CDP) nas telas do SIVS da Danmetro.

---

## 1. Comercial (`modulos/servico/cliCotacao*.php`, `cliContratos.php`, `cliOrcamento.php`, `comTabela.php`)

### 1.1 Cotações (`cliCotacao.php`, `cliCotacaoEdit.php`, `cliCotacaoView.php`)
- **Volume atual observado:** ~973 cotações cadastradas.
- **Dashboard no topo:** Gráfico + tabela de Cotações por Status.
- **Status da Cotação:** `Aberto`, `Aguardando Aprovação`, `Aprovado`, `Ordem De Execução Emitida`, `Finalizado`, `Reprovado`.
- **Filtros:** Número Cotação, Cliente, Vendedor, Valor, Status, Setor, Elaboração (De/Até), Aprovado (De/Até), Próximo Contato (`Todos`, `Pendentes`, `Hoje`).
- **Ações extras:** Acompanhamento (`cliCotacaoAcompanhamento.php`), Pesquisa de itens (`cliCotacaoItem.php`), Revisões (`Rev.`).
- **Formulário de Cotação (`cliCotacaoEdit.php`):**
  - **Dados do cliente:** Cliente (busca), Contato, Telefone, E-Mail, Departamento.
  - **Dados da cotação:**
    - Transporte/Deslocamento: `Por conta do cliente`, `Por conta da DANMETRO`, `Correios`, `Transportadora`
    - Setor comercial: `Comercial`, `Administrativo`, `Assistência Técnica`
    - Condição de pagamento: `PIX`, `Cartão de crédito`, `Transferência bancária`, `Depósito`, `Pagamento Antecipado`, `Cortesia`, e boletos (10, 15, 20, 21, 25, 28, 30, 35, 45, 60 dias e parcelados)
    - Vendedor
    - Prazo de entrega: `24h`, `48h`, `72h`, `96h`, `120h`, `7/9/10 dias úteis`, `Depende da avaliação`
    - Validade da proposta: `15 dias`, `30 dias`
    - Tipo: `Calibração rastreável`, `Calibração RBC`, `Calibração RBC + Rastreável`, `Consultoria`, `Deslocamento técnico`, `Diária técnica`, `Manutenção corretiva` (+ Calibração), `Manutenção preventiva` (+ Calibração), `Mapeamento térmico`, `Qualificação térmica`, `Serviço`, `Venda`, `Venda NFSE`
  - **Itens de serviço:** Local de execução, Setor/Grandeza, Equipamento/Serviço da Tabela, Qualificação/Rastreável/RBC, quantidade, valor unitário, total, observações em rich-text.
  - **Integração direta com O.S.:** Uma cotação aprovada gera automaticamente Ordens de Serviço vinculadas por item (`Cotação 250001 - Item 2`).

### 1.2 Contratos, Orçamentos e Tabela de Serviços
- **Contratos (`cliContratos.php`):** Contratos recorrentes por cliente (ex.: *Contrato de calibração*, *Consultoria da qualidade*) com cronograma diário/mensal de calibração, controle de validade de equipamentos e faturamento anual/periódico.
- **Orçamentos (`cliOrcamento.php`):** Orçamentos vinculados a O.S. (ex.: manutenção/peças descobertas após entrada do equipamento) com aprovação do cliente.
- **Tabela de Serviços (`comTabela.php`):** Catálogo padronizado de serviços metrológicos (código ex. `05.00003`, descrição, faixa/pontos, procedimento `PTD-001`, preço base).

---

## 2. Administrativo (`modulos/adm/`)
- **Dashboard (`homeAdm2.php`):** Lista de Clientes bloqueados (Código, Cliente, CNPJ).
- **Clientes / Fornecedores (`contactList.php`, `contactAddHandler.php`):** Cadastro unificado de empresas/pessoas (Razão Social, Nome Fantasia, Código, CNPJ/CPF, IE, Endereço completo, UF/Cidade, Telefones, Contatos com tipo/departamento, Categoria, Vendedor padrão, Requisitos do cliente, Qualificação de fornecedor, Logs e status Bloqueado/Ativo).
- **Compras:** Solicitação de Compra (`solicitacaoCompra.php`), Pedido de Compra (`conPedidoCompra.php`) com status configuráveis, e **Importar XML NF-e** (`conEntradaNota.php`) para entrada de notas/produtos.
- **Utilitários:** Arquivos (`arquivos.php`) e Ramais internos (`ramais.php`).

---

## 3. Vendas (`modulos/vendas/`)
- **Dashboard (`homeVen.php`):** KPIs (Pedidos hoje, Vendas no mês, Aguardando faturamento, NF-e emitidas no mês), últimos 10 pedidos, pedidos pendentes de faturamento e últimas NF-e (com menção à migração para **Focus NFe**).
- **Produtos (`proCadastro.php`, `proLotes.php`, `proPrecos.php`):** Cadastro de produtos/peças, controle de estoque e lotes com validade, tabelas de preço e preços especiais por cliente.
- **Pedidos (`pedidos.php`, `pedAddStep01.php`, `pedParaFaturar.php`):** Fluxo de pedidos (Para Faturar, Para Separar, Consignados, Agrupados) vinculados à emissão de NF-e.
- **Indicadores & Relatórios:** Estoque, Vendas, Venda vs Custo, por Vendedor/Fabricante/Cliente/UF, Exportação PDF/XML Focus NFe.

---

## 4. Mobile / Técnico em Campo (`modulos/sivstec/`)
- Interface mobile simplificada para o técnico:
  - Acesso rápido: Abrir O.S., Minhas O.S., Assinatura Múltipla (`OS_Assinatura.php`), Busca direta por número de O.S.
  - Agenda semanal (`Semana passada`, `Esta semana`, `+1 a +4 semanas`).
- **Melhoria no Software Danmetro:** Em vez de um módulo separado e limitado, a própria aplicação web moderna será **100% responsiva (PWA)** com modo "Técnico em Campo" integrado!

---

## 5. Meu SIVS (`modulos/meu/`) & Central de Configuração (`modulos/base/configHome.php`)
- **Meu SIVS:** Ações, Documentos, Gerenciar Documentos, Gerenciar Departamentos, Tarefas e Treinamentos.
- **Central de Configuração:**
  - **Empresa e Acesso:** Dados da empresa (multi-empresa), E-mail/Remetente, Colaboradores e permissões (`configUsers.php`).
  - **Personalização:** Layouts e Impressões PDF, Etiquetas (incluindo QR Code), Parâmetros gerais, **Formulários / Meus Campos** (campos customizados por O.S.), Tasks, Exportação Excel, QR Code WhatsApp.
  - **Financeiro & Fiscal:** Boletos, Alíquotas, Parâmetros NF-e e NFS-e.
