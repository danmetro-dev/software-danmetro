# Mapeamento SIVS → Software Danmetro

**Objetivo:** Construir uma **aplicação web moderna** própria para a **Danmetro (Soluções em Metrologia e Qualidade)**, usando o mapeamento funcional do SIVS como referência base e repaginando layout, experiência de uso e funcionalidades.

**Método de levantamento:** Navegação automatizada somente leitura via **REA (CDP)** na sessão logada do usuário (zero alteração de dados de produção).

> **Status da Construção:** Fase 1 do **Software Danmetro** implementada em Next.js + React + TypeScript + Tailwind + SQLite (`data/danmetro.db`), incluindo Kanban de O.S. e Cotações, Cadeia de Rastreabilidade, Trilha de Auditoria, Assinatura Digital, PDFs e Etiquetas QR Code com portal público (`/rastreio/[token]`).

---

## 1. Status de Acesso dos Módulos (Conta atual: `MyUserID: 11`)

| Módulo | URL base | Acesso atual | Telas/Submenus mapeados |
| :--- | :--- | :---: | :--- |
| **Serviço + Comercial** | `modulos/servico/homeServ2.php` | ✅ Acessível | **73 telas** (OS, Equipamentos, Agendamento, Chamados, Cotações, Orçamentos, Contratos, Protocolo, CertWEB, Etiquetas QR, NFS-e, Gerenciamento, Indicadores, Relatórios, Configurações) |
| **Administrativo** | `modulos/adm/homeAdm2.php` | ✅ Acessível | **15 telas** (Clientes/Fornecedores, Arquivos, Importar XML NF-e, Solicitação/Pedido de Compra, Ramais, Relatórios, Configurações) |
| **Vendas** | `modulos/vendas/homeVen.php` | ✅ Acessível | **43 telas** (Pedidos, Produtos/Lotes/Preços, NF-e Focus NFe, Indicadores, Relatórios, Configurações) |
| **Mobile (SIVSTEC)** | `modulos/sivstec/homeMobile.php` | ✅ Acessível | **5 telas** (Abrir OS, Minhas OS, Assinatura Múltipla, Acesso direto OS, Agenda semanal) |
| **Meu SIVS** | `modulos/meu/index.php` | ✅ Acessível | **6 telas** (Ações, Documentos, Gerenciar Documentos, Gerenciar Departamentos, Tarefas, Treinamentos) |
| **Central de Configuração** | `modulos/base/configHome.php` | ✅ Acessível | **15 telas** (Empresa, E-mail, Colaboradores/Acessos, Layouts PDF, Etiquetas, Parâmetros, Meus Campos, Tasks, Excel, WhatsApp QR, Boletos, Alíquotas, NF-e/NFS-e) |
| **Calibração** | `modulos/certificado/homeCert2.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |
| **Qualidade** | `modulos/qualidade/homeQuali2.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |
| **Nova Qualidade** | `modulos/qualidade2/novaQualidade.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |
| **Análise** | `modulos/analise/homeAnali.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |
| **Financeiro** | `modulos/financeiro/homeFin2.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |
| **Caixa (PDV)** | `modulos/pdv/homePDV.php` | 🔒 403 (`notAllow.php`) | Aguardando conta com permissão |

---

## 2. Mapa Completo de Telas Descobertas (Módulos Acessíveis)

### A. Serviço & Comercial (`modulos/servico/`)
- **Dashboard (`homeServ2.php` / `homeServ.php`):** Gráficos de OS por setor (Massa, Assistência Técnica, Calibrações diversas, Dimensional, Pressão, Volume, Temperatura e Umidade, Força, Tempo e Frequência), OS por técnico, OS por status (Aberta, Faturamento, Digitação/Conferência, Aguardando recebimento, Terceirizado, A Faturar, Para calibração, Manutenção) e lista de OS com indicador de prazo (Branco/Verde/Vermelho).
- **Operacional:** Ordem de Serviço (`osDash.php`, `osAbrir.php`, `osView.php`), Equipamentos (`cliEquipamentos.php`), Chamados (`chamadosNovos.php`), Protocolo (`protocolo.php`), CertWEB (`certwebUsuarios.php`), Etiquetas QR (`certwebQR.php`), NFS-e (`nfse.php`, `nfseViewAddStep01.php`).
- **Agendamento:** Hoje (`osAgendamentoHoje.php`), Agendador (`osAgendador.php`), Recursos e Padrões (`agendamentoRecursos.php`), Avulso (`osAgendamentoAvulso.php`), Calendário (`osAgendamentoTec.php`), Exportar offline (`osAgendamentoExport.php`), Impressão (`osAgendamentoPrint.php`).
- **Comercial:** Cotações (`cliCotacao.php`, `cliCotacaoEdit.php`), Contratos (`cliContratos.php`), Orçamentos (`cliOrcamento.php`), Tabela de Serviços (`comTabela.php`).
- **Gerenciamento:** Contratos Cronograma Diário/Mensal, Gestão de Equipamentos/Validade, Faturamento de Contratos, Produtividade (`gerExecucao.php`, `gerExecucaoChamados.php`), Protocolo (`gerProtocolo.php`).
- **Indicadores (BI):** Chamados, Prazo OS, Comercial Cotação, Consumo Contratos, Produtividade Técnicos.
- **Relatórios:** 19 relatórios (OS geral/cronograma/faturamento/meus campos/peças, Cotações, Orçamentos, Equipamentos, Protocolos, NFS-e, Comissões e Localização de Técnicos).
- **Configurações do Módulo:** 20 cadastros auxiliares (Setores, Status OS, Tipos OS, Check List, Garantia, Técnicos, Categorias de Equipamento, Formas de Pagamento, Análise Crítica, Local/Prazo/Transporte/Validade/Status Cotação, Grupos de Contrato, Serviços NFS-e).

### B. Administrativo (`modulos/adm/`)
- **Operacional:** Clientes/Fornecedores (`contactList.php`, `contactAddHandler.php`), Arquivos (`arquivos.php`), Importar XML NF-e (`conEntradaNota.php`), Solicitação de Compra (`solicitacaoCompra.php`), Pedido de Compra (`conPedidoCompra.php`), Ramais (`ramais.php`).
- **Relatórios:** Logs de Clientes, Requisitos de Clientes, Qualificação de Fornecedores.
- **Configurações:** Categorias e Tipos de Contatos, Status de Pedido de Compra, Tipos de Fornecedor.

### C. Vendas (`modulos/vendas/`)
- **Dashboard (`homeVen.php`):** KPIs (Pedidos hoje, Vendas no mês, Aguardando faturamento, NF-e emitidas), últimos pedidos, pendentes de faturamento e últimas NF-e (integração Focus NFe).
- **Produtos:** Cadastro (`proCadastro.php`), Consulta (`proVisualizar.php`), Lotes (`proLotes.php`), Lotes por validade (`proLotesPorValidade.php`), Preços (`proPrecos.php`), Preços por Cliente (`proPrecosCliente.php`).
- **Pedidos & NF-e:** Novo Pedido (`pedAddStep01.php`), Pedidos (`pedidos.php`), Para Faturar (`pedParaFaturar.php`), Consignados, Para Separar, Agrupados, NF-e (`nfe.php`, `nfeAddStep01.php`).
- **Indicadores & Relatórios:** Estoque, Vendas, Venda vs Custo, por Fabricante/Vendedor/Cliente/Estado, Lotes a vencer, Exportação PDF/XML Focus NFe, Requisição, Entradas.
- **Configurações:** Categorias, CFOP, Estoques, Fabricantes, Tabelas, Vendedores.

### D. Mobile / SIVSTEC (`modulos/sivstec/`)
- Interface simplificada para técnico de campo: Abrir OS (`abrirOSStep1.php`), Minhas OS (`OS_Minhas.php`), Assinatura Múltipla (`OS_Assinatura.php`), Acesso direto por número de OS e Agenda Semanal.

### E. Meu SIVS (`modulos/meu/`)
- Portal pessoal do colaborador: Ações (`meuAcoes.php`), Documentos (`meuDocumentos.php`), Gerenciar Documentos, Gerenciar Departamentos, Tarefas (`meuTarefas.php`), Treinamentos (`meuTreinamentos.php`).

### F. Central de Configuração (`modulos/base/`)
- Dados da empresa, E-mail/Remetente, Colaboradores e acessos (`configUsers.php`), Layouts e Impressões/PDF, Etiquetas, Parâmetros, Formulários/Meus Campos, Tasks, Excel/Exportação, QR Code WhatsApp, Boletos, Alíquotas, Parâmetros NF-e e NFS-e.
