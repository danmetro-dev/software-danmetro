# Software Danmetro — LIMS & SGQ (ABNT NBR ISO/IEC 17025:2017)

Aplicação web integrada para gestão metrológica e sistema da qualidade da **DANMETRO (Soluções em Metrologia e Qualidade)**, construída em **Next.js 15 + React 19 + TypeScript + Tailwind CSS 4 + SQLite (`node:sqlite`)**, com foco em **zero retrabalho**, **rastreabilidade ponta a ponta**, **conformidade ABNT NBR ISO/IEC 17025:2017** e **cibersegurança corporativa (OWASP / LGPD)**.

> **Trabalhando em equipe?** Leia primeiro o guia oficial em **[FLUXO_DE_TRABALHO.md](./FLUXO_DE_TRABALHO.md)** antes de criar sua primeira branch ou Pull Request.

---

## Módulos Implementados

### Operação Metrológica & Documentos Principais
- **Painel Executivo & Guia Rápido:** KPIs ao vivo, gráficos por setor/técnico, funil comercial, trilha de auditoria e roteiro interativo em 5 passos.
- **Protocolos de Recebimento (`PR`) e Devolução (`PD`) (§7.4):** inspeção de desvios na entrada (§7.4.3), consulta formal ao cliente, ressalva propagada automaticamente ao certificado, fotos anexas e assinatura digital na saída.
- **Cotações & Propostas (`COT`) (§7.1):** funil Kanban/Lista, análise crítica de pedido/contrato (§7.1.3 regra de decisão e §7.8.4.3 acordo de intervalo), PDF da proposta e conversão em 1 clique para O.S. (1 O.S. por instrumento — §7.4.2).
- **Ordens de Serviço (`OS`) & Ordens de Execução (`OE`):** Kanban arrastável com 17 status, vínculo com padrões RBC (com bloqueio automático de padrões vencidos/em quarentena — §6.4.6/§6.4.9), verificação de competência do técnico (§6.2.6), procedimento vigente no ponto de uso (§8.3.2 d) e assinaturas digitais.
- **Folha de Coleta Digital & Motor GUM (§7.5 / §7.6):** cálculo automático de média, erro, incertezas Tipo A/B, graus de liberdade efetivos (νeff), fator `k` (Student 95,45%), incerteza expandida `U`, regra de decisão ILAC-G8, ensaios extras de balança (`CCD92`) e pressão, histórico imutável de revisões (§7.5.2) e geração do Certificado em 1 clique.
- **Certificados de Calibração (`CERT`) (§7.8):** segregação obrigatória entre Executante e Signatário Autorizado (§6.2.6 / §7.8.1.1), congelamento pós-emissão com hash SHA-256, fluxo formal de Emendas/Revisões (§7.8.8) e impressão em PDF com QR Code de autenticidade.
- **Equipamentos Multifaixa & Etiquetas QR:** múltiplas faixas/grandezas, acessórios, controle de confidencialidade QR (§4.2.1) e portal de rastreabilidade (`/rastreio/[token]`).
- **Condições Ambientais (§6.3):** monitoramento por sala/turno e in loco (§6.3.5), alertas de desvio, importação CSV de datalogger e herança automática na Folha de Coleta.
- **Padrões RBC, Agenda Técnica & FNC (§6.4 / §6.5 / §7.10):** reserva mensal, checagens intermediárias (PCI), quarentena com análise de impacto em O.S./Certificados e abertura automática de FNC.

### Qualidade & ISO/IEC 17025 (Fase 3)
- **Competência & Autorizações (`/competencia` — §6.2):** matriz viva de autorizações conectada às travas de O.S. e emissão de Certificados, mais histórico de treinamentos e eficácia.
- **Lista Mestra, Documentos & Métodos (`/documentos` — §8.3 / §7.2):** controle de revisões, bloqueio de obsoletos, distribuição automática na bancada, verificações/validações e desvios de método (§7.2.1.7).
- **Provedores Externos (`/provedores` — §6.6):** qualificação e monitoramento de laboratórios RBC, terceirizados, provedores de EP e análise crítica de certificados recebidos.
- **Garantia da Validade & EP (`/validade` — §7.7):** cartas de controle SVG sincronizadas com as checagens PCI, cálculo automático de Erro Normalizado (`En`) com abertura de FNC quando `|En| > 1` e plano anual de monitoramento.

### Cibersegurança & Governança (§4.2 / §7.11 / LGPD)
- **Central de Cibersegurança (`/seguranca`):** monitoramento de eventos, políticas de senha/lockout, gestão de sessões ativas com revogação instantânea e geração/download de **backups atômicos criptografados em AES-256-GCM (`.dmbak.enc`)**.
- **Autenticação Hardened:** RBAC em 6 perfis, **2FA TOTP (RFC 6238)** com QR Code e códigos de recuperação, proteção anti força bruta por IP/conta, proteção CSRF (`Origin`/`Sec-Fetch-Site`), headers OWASP + CSP, validação Magic-Byte + SHA-256 em uploads e **trilha de auditoria encadeada SHA-256** verificável em `/rastreabilidade`.

---

## Como Executar Localmente (Windows PowerShell)

```powershell
# 1. Instalar dependências
npm.cmd install

# 2. Gerar chaves criptográficas locais de 256 bits em .env.local
node scripts/generate-secrets.mjs

# 3. Validar build de produção (TypeScript + ESLint)
npm.cmd run build

# 4. Rodar em modo desenvolvimento
npm.cmd run dev
```

Acesse: `http://localhost:3000/login`

- O banco SQLite (`data/danmetro.db`) é criado automaticamente na primeira execução com registros fictícios `[EXEMPLO]` para explorar todo o fluxo.
- Para reiniciar a base didática do zero (mantendo `.env.local` e `data/backups/` intactos):

```powershell
# Pare o servidor (Ctrl+C) antes de executar
node scripts/reset-didactic-db.mjs
npm.cmd run dev
```

---

## Contas Didáticas Iniciais (Desenvolvimento)

Senha inicial padrão para ambiente de desenvolvimento: `Danmetro@2026` *(em produção, altere a senha, ative 2FA em `/perfil` e desative as contas didáticas em `/usuarios`)*.

| Nome | E-mail | Perfil | Setor |
| --- | --- | --- | --- |
| Admin Danmetro | `admin@danmetro.com.br` | `ADMIN` | Diretoria / Administração |
| Gestor Operacional | `gestor@danmetro.com.br` | `GESTOR` | Operações |
| Equipe Comercial (Exemplo) | `comercial@danmetro.com.br` | `COMERCIAL` | Comercial |
| Técnico Temperatura & Pressão | `tecnico@danmetro.com.br` | `TECNICO` | Temperatura e Umidade |
| Analista Financeiro (Exemplo) | `financeiro@danmetro.com.br` | `FINANCEIRO` | Financeiro |
| Coordenação da Qualidade | `qualidade@danmetro.com.br` | `QUALIDADE` | Qualidade / ISO 17025 |

---

## Variáveis de Ambiente

Veja o modelo completo em [.env.example](./.env.example). As chaves sensíveis devem ficar apenas em `.env.local` (ignorado pelo Git) e podem ser geradas automaticamente com `node scripts/generate-secrets.mjs`.
