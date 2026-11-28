# Modelos de Documentos Oficiais — Mapeamento SIVS → Software Danmetro

Levantamento dos **6 documentos principais** da operação da **DANMETRO**, extraído diretamente dos layouts e telas reais do SIVS (`cliCotacaoView.php`, `Hex_Cot.php`, `N48_CotOSExt.php`, `osView.php`, `Hex_OS.php`, `N48_FichaTempUmi.php`, `protocoloView.php`, `HEX_serProtocolo.php`, `HEX_serProtocoloDev.php`, `configReport.php`).

---

## Sistema de Numeração Própria por Tipo de Documento (`document_sequences`)

Cada tipo de documento possui uma sequência própria, padronizada e rastreável entre si no banco SQLite:

| Documento | Sigla | Formato de Numeração | Aba na Aplicação | Origem / Vínculo Principal |
| :--- | :---: | :--- | :--- | :--- |
| **Protocolo de Recebimento** | `PR` | `PR-26-0001` | `/protocolos` | Entrada física de instrumentos + NF-e + fotos/embalagem |
| **Protocolo de Devolução** | `PD` | `PD-26-0001` | `/protocolos-devolucao` | Vinculado ao Protocolo de Recebimento + O.S. + assinatura/CPF |
| **Cotação (Proposta)** | `COT` | `COT-26-0001` (`Rev. N`) | `/cotacoes` | Proposta comercial + itens + condições Danmetro |
| **Ordem de Serviço (O.S.)** | `OS` | `OS-26-00001` | `/ordens-servico` | Nasce da Cotação, Protocolo, Chamado ou avulsa |
| **Ordem de Execução (O.E.)** | `OE` | `OE-26-0001` | `/ordens-execucao` | Layout unificado **Cotação + O.S.** (`N48_CotOSExt`) + Acompanhamento/Financeiro |
| **Certificado de Calibração** | `CERT` | `CERT-26-00001` | `/certificados` | Vinculado à O.S. + Equipamento QR + Padrões RBC *(base pronta para modelos oficiais)* |

---

## 1. Protocolo de Recebimento (`PR`) — Base: `protocoloView.php` / `HEX_serProtocolo.php`
- **Campos:** Cliente, Data abertura, Prazo, Data finalização, Forma de recebimento (`Cliente`, `Transportadora`, `Correios`, `Coleta Danmetro`), Documento de recebimento (`NF-e`, `Declaração`, `Outros`), Número documento/NF-e, Descrição da embalagem, Observações gerais, Itens/O.S. vinculados, Responsável pelo recebimento, Portador/Entregador.
- **Reutilização de dados:** Gera O.S. vinculadas e alimenta automaticamente o **Protocolo de Devolução** (`PD`) sem redigitar cliente, entrada ou equipamentos.

## 2. Protocolo de Devolução (`PD`) — Base: `HEX_serProtocoloDev.php`
- **Campos:** Vínculo com `Protocolo de Recebimento (PR)` e `O.S.` devolvidas, Forma de saída (`Entrega Empresa`, `Retirada Cliente`, `Transportadora`, `Correios`, `In loco`), Documento de entrega, Número documento entrega, Transportador, Código localizador/rastreio, Descrição da embalagem de saída, Observações, Data de devolução, Data de recebimento pelo cliente, **Nome completo + CPF + Assinatura Digital do Responsável pelo Recebimento**.
- **PDF corporativo:** Reproduz cabeçalho, dados da entrada herdados do `PR`, tabela de O.S./Equipamentos devolvidos, dados da saída e bloco de assinatura/CPF.

## 3. Cotação (`COT`) — Base: `cliCotacaoView.php` / `Hex_Cot.php`
- **Campos:** Revisão (`Rev. N`), Data abertura/emissão/aprovação/finalização, Vendedor, Setor comercial, Contato/Depto/Telefone/E-mail, Distância em KM, Tempo de viagem, Canal de recebimento, Prazo pagamento, Validade proposta, Prazo entrega, Transporte, **Resumo e Planejamento** (reaproveitado automaticamente na Ordem de Execução), Itens com código de serviço + local + tipo + qtd + valores, Cláusulas comerciais Danmetro (A/B/C + dados bancários/PIX).
- **Ações 1-clique:** *Aprovar e Gerar O.S.* e *Gerar Ordem de Execução (O.E.)*.

## 4. Ordem de Serviço (`OS`) — Base: `osView.php` / `Hex_OS.php`
- **Campos:** 17 status configuráveis, Setor/Grandeza, Tipo, Local execução, Técnico, Equipamento (faixa, resolução, pontos, critério), Padrões RBC utilizados, Checklist técnico, Peças, Assinaturas digitais (Técnico + Cliente), Horários/KM, Certificado vinculado, PDF e WhatsApp.

## 5. Ordem de Execução (`OE`) — Base: `N48_CotOSExt.php` (Layout Customizado Danmetro)
- **Propósito:** Documento operacional/gerencial que **junta a Cotação + todas as O.S. vinculadas** em um único documento rastreável.
- **Página 1 (Operacional):** Cabeçalho Danmetro + `Ordem de Execução Nº OE-...` + Cotação vinculada; Dados do Cliente (Empresa, Endereço, Contato, Telefone, Endereço de Serviço, Prazo, `Resumo e Planejamento` herdado da Cotação); Tabela de Itens a executar (`Item`, `Nº O.S.`, `Descrição`, `Executada? Sim/Não`, `Observação`, `Localização/Tipo`); Parecer Técnico + Assinaturas Digitais (Técnico e Cliente).
- **Página 2 (Acompanhamento & Financeiro Danmetro):**
  - Quadro **Acompanhamento** (`Data` e `Responsável`): `Faturamento`, `Envio de Boleto`, `Pesquisa de Satisfação`.
  - Quadro **Resumo Financeiro**: `Nota Fiscal`, `Taxa de Mobilização`, `Diária Técnica`, `Desconto`, `Valor Total`, `Data de Pagamento`.

## 6. Certificado de Calibração (`CERT`) — Base Inicial + Ficha `FCA.023`
- **Fluxo real Danmetro:** `RASCUNHO` → `DIGITACAO` → `VERIFICACAO` → `EMITIDO` → `ENVIADO`.
- **Rastreabilidade automática:** Vinculado à `O.S.`, `Equipamento (QR)`, `Cliente` e `Padrões RBC utilizados`, captando faixa, unidade, resolução, modelo, série, TAG, fabricante, local, temperatura/umidade ambiente, executante, digitador e verificador.
- **Extensibilidade:** Estrutura preparada (`measurements_json` + `template_code`) para plugar os modelos oficiais de tabelas de medição e cálculo de incerteza fornecidos pela Danmetro.
