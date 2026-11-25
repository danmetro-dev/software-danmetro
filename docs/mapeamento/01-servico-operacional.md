# Módulo 01 — Serviço, Ordem de Serviço, Equipamentos, Agendamento, Chamados e Protocolo

Baseado na inspeção direta via REA (CDP) nas telas reais do SIVS da Danmetro.

---

## 1. Dashboard de Serviço (`homeServ2.php`)
- **Atalhos rápidos:** Agendamento, Cotação, Chamado, NFS-e.
- **Gráficos em tempo real:**
  - **O.S. por Setor** (pizza + tabela)
  - **O.S. por Técnico** (pizza + tabela)
  - **O.S. por Status** (barras — O.S. com status de ordem < 100)
- **Lista "Minha lista de O.S."** com indicador visual de prazo:
  - Branco = Sem prazo definido
  - Verde = Dentro do prazo
  - Vermelho = Em atraso
- **Painel de Contratos** abaixo da lista.

---

## 2. Ordem de Serviço (`osDash.php`, `osAbrir.php`, `osView.php`)

### 2.1 Filtros e Busca (`osDash.php`)
- **Acesso rápido por número** (`Ir...`)
- **Ações superiores:** Adicionar O.S., Abrir por cronograma (`osAbreCronograma.php`), Solicitação de Peças (`osSolPeca.php`), Confirmar Faturamento (`osConfirmarfaturamento.php`).
- **Filtros disponíveis:**
  - Prazo (De / Até) e Agendamento (De / Até)
  - Cliente (Código, Nome, Fantasia, CNPJ), Cidade, Estado (UF), Categoria Cliente (`Construção civil`, `Serviço`)
  - Número do Contrato, Cotação, Protocolo
  - Equipamento, TAG / Nr. Série / Patrimônio, Localização do Equipamento
  - **Setor:** `Assistência Técnica`, `Calibrações diversas`, `Dimensional`, `Ensaios Térmicos`, `Físico-químico`, `Força`, `Massa`, `Pressão`, `Temperatura e Umidade`, `Temperatura e Umidade / Tempo e Frequência`, `Tempo e Frequência`, `Volume`
  - **Status da O.S. (17 status completos mapeados):**
    - `ABT` — Aberta
    - `REC` — Aguardando recebimento
    - `AGI` — Aguardando Informação
    - `COM` — Elaborar proposta
    - `TPC` — Transferência Para / Cotação
    - `CAL` — Para calibração
    - `MAN` — Manutenção
    - `TER` — Terceirizado
    - `DIG` — Digitação / Conferência
    - `DEV` — Para devolução
    - `AFT` — A Faturar
    - `FAT` — Faturamento
    - `APG` — Aguardando Pagamento
    - `FIN` — Finalizado
    - `SCC` — Sem Condições de Calibração
    - `CAN` — Cancelado
    - `EXC` — Excluído
  - **Técnico** responsável
  - **Local de execução:** `Laboratório DANMETRO`, `No cliente`, `Terceirizado`, `DANMETRO + Cliente`, `DANMETRO + Terceirizado`, `Cliente + Terceirizado`, `CLIENTE+DANMETRO+TERCEIRIZADO`, `Não definido`
  - **Tipo de serviço:** `Calibração rastreável`, `Calibração RBC`, `Manutenção corretiva`, `Manutenção preventiva`, `Mapeamento térmico`, `Qualificação térmica`
  - **Vendedor / Gestor**
  - **Ordenação:** Cliente, O.S., Data Abertura, Prazo, Status, Agendamento, Recentes, Cotação, Contrato, Realizado, Protocolo.
- **Ações em lote** (checkbox `Marcar todos`) + badges de vínculos na linha: Chamado, NFS-e, NF-e, Orçamento, Cotação, Protocolo, Certificado, Contrato.

### 2.2 Abertura de O.S. (`osAbrir.php`)
- Fluxo em etapas: **Passo 1: Localizar Cliente** (por Código, Nome/Razão Social, CNPJ, Telefone, Cidade) → selecionar/cadastrar Equipamento → preencher dados da O.S.

### 2.3 Visualização / Detalhe da O.S. (`osView.php`)
- **Barra de ações:** Navegação rápida (O.S. anterior/próxima), Alterar Status, Ver Equipamento, Ver Peças, Funções extras, Enviar por **WhatsApp** / **E-Mail**, **Imprimir** (PDF).
- **Linha do tempo / Marcos:** `Abertura` → `Prazo` → `Agendamento` (com Reagendar/Remover) → `Realizado` → `Gestor` → `Finalizado` (com data/hora).
- **Card Cliente:** Código, UF, Razão Social, CNPJ, Cidade/UF, Telefone, Endereço completo, Vendedor do cliente.
- **Card Equipamento:** Descrição, Localização, Modelo, Fabricante, Contrato (Sim/Não), Nr. Série, TAG, Patrimônio, Observação, Última calibração, Periodicidade (dias), Próxima calibração.
- **6 Abas de conteúdo:**
  1. **Dados:** Técnico, Tipo, Setor, Responsável pela devolução, Local de Execução, Problema/Defeito, Serviço Realizado, Causa, Observações, Hora Entrada, Hora Saída, Tempo Viagem, Km Rodado.
  2. **Comercial:** Vínculo com Cotação/Item, Orçamento e status, valores e faturamento.
  3. **Peças:** Peças utilizadas na manutenção/serviço.
  4. **Arquivos:** Anexos da O.S. (fotos, certificados, laudos).
  5. **Histórico:** Log de alterações de status e eventos.
  6. **Chamado:** Vínculo com chamado de origem.
- **Painéis laterais/inferiores:**
  - **Painel de Assinaturas** (assinatura digital do técnico e do cliente)
  - **Resumo da O.S.** (ex.: código de serviço + descrição + procedimento técnico `PTD-001`)
  - **Vínculos da O.S.:** Necessário faturamento (Sim/Não), Cotação + item, Chamado, Protocolo de entrada, Orçamento + status, Nota Fiscal de Serviço (NFS-e), Nota Fiscal de Peça (NF-e).
  - **Meus Campos (Checklist / Campos personalizados):** Limpeza realizada? (`Sim`/`Não`/`N.A`), Testes realizados? (`Sim`/`Não`), Problemas detectados?, Etiqueta trocada?, etc.

---

## 3. Equipamentos de Clientes (`cliEquipamentos.php`)
- **Volume atual observado:** ~5.183 equipamentos cadastrados.
- **Ações:** Adicionar equipamento (`cliEquipamentosAddStep01.php`), Abrir tarefas/importação (`cliEquipamentosImportarTask.php`), Busca rápida por ID.
- **Colunas e campos do equipamento:**
  - Cliente (Código, Razão Social, CNPJ)
  - Descrição do instrumento (ex.: Balança até 50 kg, Paquímetro, Termômetro digital, Fita métrica, Esfigmomanômetro, Célula de carga, Câmara de congelamento)
  - **Especificações metrológicas:** `Faixa de` + `Faixa até` + `Unidade` (ex.: `0 g` até `3200 g`, `-50` até `70 ºC`, `0` até `150 mm`), `Pontos de calibração`, `Critério de aceitação`, `Tempo de execução`, `Periodicidade (dias)`
  - Identificação: `Nr. Série`, `Patrimônio`, `TAG`
  - `Modelo` / `Fabricante`
  - `Localização` (ex.: Laboratório de Hematologia)
  - `Status`: `Ativo`, `Manutenção`, `Desativado`, `Excluído`
  - Vínculo com `Contrato`

---

## 4. Agendamento e Recursos/Padrões (`osAgendamentoHoje.php`, `osAgendador.php`, `agendamentoRecursos.php`)
- **Agenda do Dia (`osAgendamentoHoje.php`):** Seletor de data exibindo a programação agrupada por técnico + botão `+ Adicionar Avulso`.
- **Agendador (`osAgendador.php`):** Fila de O.S. pendentes de agendamento agrupadas por Cliente, com filtros por Setor, Tipo, Local de Execução, Contrato, Prazo (`Atrasado` / `Dentro do prazo` / `Sem prazo definido`), Cliente e Status da O.S. Exibe colunas metrológicas (Faixa de medição, Unidade, Tempo de execução, Pontos de calibração, Critério de aceitação) para o planejador alocar técnico e data.
- **Recursos e Padrões (`agendamentoRecursos.php`):** Matriz mensal (dias 1 a 30/31) de **padrões de calibração do laboratório** agrupados por grandeza/setor (ex.: Dimensional: `DM-0009 PAQUÍMETRO 0 até 300 mm`, `DM-0012 BLOCO PADRÃO`, `DM-0015 CALIBRADOR DE PAQUÍMETRO`), controlando reserva/disponibilidade diária de cada padrão!

---

## 5. Chamados (`chamadosNovos.php`)
- **Abertura:** Por cliente (`chamadosAddByCustomer.php`) ou por equipamento (`chamadosAddByEquipament.php`).
- **Filtros:** Número, Cliente, Status (`Novo`, `Aberto`, `Para agendamento`, `Agendado`, `Todos em andamento`), Responsável, Prioridade (`Baixa`, `Normal`, `Alta`), Setor, Categoria (`Atendimento ao cliente`, `Manutenção corretiva`), Origem (`Interno`, `Cliente`), Agrupamento flexível.
- **Campos do chamado:** Data Abertura, Responsável, Solicitante, Título, Setor, Descrição, Equipamento vinculado (Localização, Contrato, TAG, Série, Patrimônio, Observação), Status, Categoria, Origem, Prioridade.

---

## 6. Protocolo de Entrada (`protocolo.php`)
- Controle de entrada/recebimento de instrumentos enviados ao laboratório (`protocoloAddStep1.php`).
- **Campos/Filtros:** Número do Protocolo, Cliente, Status (`Aberto`, `Finalizado`), Número NF-e de Entrada, Data Entrada (De/Até), Prazo (De/Até), Finalizado (De/Até).
- Vincula-se diretamente às Ordens de Serviço geradas para os instrumentos recebidos.

---

## 7. Recursos com Acesso Restrito na Conta Atual (a detalhar futuramente)
- **CertWEB (`certwebUsuarios.php`) e Etiquetas QR (`certwebQR.php`)** — Portal de acesso do cliente aos certificados de calibração + geração de etiquetas QR Code para colar nos instrumentos (Permissão 83).
- **NFS-e (`nfse.php`)** — Emissão e gestão de Notas Fiscais de Serviço Eletrônicas vinculadas às O.S. (Permissão 65).
- **Módulo Calibração (`modulos/certificado/`)** — Planilhas/cálculos de incerteza, emissão de certificados de calibração e gestão de padrões.
