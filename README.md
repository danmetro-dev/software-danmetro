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
