## Bulk WhatsApp Sender (rodar-lote)

Automação para envio de mensagens de WhatsApp em lote, com suporte a execução sequencial ou paralela (multi‑instâncias), logs estruturados e API HTTP opcional para disparo.

### Sumário
- Visão geral
- Arquitetura e fluxo
- Requisitos
- Configuração (.env e lote.json)
- Scripts de execução (CLI e API)
- Estrutura de banco de dados
- Logs e observabilidade
- Parametrizações e ajustes finos
- Boas práticas, segurança e LGPD
- Problemas comuns (troubleshooting)
- Como estender e manter

---

## Visão geral

Este projeto lê um lote de clientes a partir do banco de dados de cobrança (“banco do lote”), escolhe uma ou mais instâncias de WhatsApp disponíveis a partir do banco da API, e envia mensagens personalizadas. O processamento pode ser feito de duas formas:

- Sequencial: um fluxo único processando cliente a cliente.
- Paralelo: distribuição round‑robin dos clientes entre várias instâncias de WhatsApp com controle de erros, blacklist temporário por instância e intervalos de envio configuráveis.

Há também uma pequena API HTTP (Express) que expõe endpoints de health check e um POST para disparar o processamento usando a mesma `lote.json`.

---

## Arquitetura e fluxo

Componentes principais (pasta `src/`):

- `index.ts` (API): servidor Express que:
  - `GET /health`: status.
  - `POST /send-lote`: dispara o processamento paralelo carregando `lote.json`.
  - Ao iniciar, dispara automaticamente um processamento após ~2s.

- `sendLote.ts` (CLI): processamento sequencial do lote usando uma instância por vez.
- `sendLoteParallel.ts` (CLI): processamento paralelo com múltiplas instâncias.

- `services/databaseService.ts`: abstrai conexões e operações em 2 bancos:
  - Banco da API: controle de instâncias e registros auxiliares (`instancia_whatsapp`, `whatsapp_logs`, `pessoa_acionamento`, `etapa_conversa`).
  - Banco do lote: leitura dos clientes (`lotes_whats_ativo_oficial`, `pessoa`, `lojas`) e escrita em `pessoa_acionamento` (do lote) e atualização de status do cliente.

- `services/whatsappService.ts`: integra com a API Wuz (ou compatível) para validar números e enviar mensagens (`/user/check`, `/chat/send/text`). Tenta múltiplos formatos do telefone de forma resiliente.

- `services/loteService.ts`: pipeline sequencial: busca clientes, monta mensagem, envia, loga sucesso/erro e respeita intervalos entre envios.

- `services/parallelInstanceService.ts`: pipeline paralelo:
  - Carrega todas as instâncias disponíveis, distribui clientes round‑robin.
  - Cada instância roda como um “worker” com seu próprio logger, contabilização e limiar de erros.
  - Em caso de muitos erros consecutivos, a instância é “blacklisted” e os clientes restantes podem ser reprocessados numa nova execução.

- `services/loggerService.ts`: logger com Winston para console e arquivos (`logs/app.log`, `logs/error.log`, `logs/success.log`).

- `db/connection.ts` e `db/schema.ts`: conexão MySQL (via `mysql2` + `drizzle-orm`) e definição de tabelas utilizadas no banco da API.

Fluxo resumido (paralelo):
1. Ler `lote.json` → identifica banco do lote e identificadores do lote/loja.
2. Buscar instâncias de WhatsApp disponíveis (com `inwpp_disparos_disponiveis > 0`).
3. Buscar clientes pendentes do lote (status `P`).
4. Distribuir clientes entre instâncias e enviar mensagens com delays configuráveis.
5. Sucesso: registra etapa, pessoa_acionamento, decrementa disparos e marca o cliente como `E` (enviado) no banco do lote.
6. Erro: registra em `pessoa_acionamento` (API) como `ERRO_ENVIAR` e em logs.

---

## Requisitos

- Node.js 20+
- pnpm 10+ (ver `package.json` → `packageManager`)
- MySQL 5.7/8.0 compatível

Instalação de dependências:

```bash
pnpm install
```

Build (TypeScript → `dist/`):

```bash
pnpm build
```

---

## Configuração

### Variáveis de ambiente (.env)

Crie um arquivo `.env` na raiz, por exemplo:

```dotenv
# API HTTP
PORT=3000
LOG_LEVEL=info

# Banco da API (tabelas de controle e logs)
DB_API_HOST=127.0.0.1
DB_API_PORT=3306
DB_API_USER=usuario
DB_API_PASSWORD=senha
DB_API_NAME=sistema_api           # Usado em src/db/connection.ts
DB_API_DATABASE=sistema_api       # Usado em drizzle.config.ts

# Banco do lote (onde estão clientes/lotes)
DB_LOTE_HOST=127.0.0.1
DB_LOTE_PORT=3306
DB_LOTE_USER=usuario
DB_LOTE_PASSWORD=senha

# API de WhatsApp (normalmente vem da instância; usado como fallback)
WHATSAPP_API_URL=https://sua-api-wuz

# Intervalos e limiares (ms)
MIN_INTERVAL=45000               # delay mínimo entre sucessos
MAX_INTERVAL=120000              # delay máximo entre sucessos
ERROR_INTERVAL=6000              # delay após erro
MAX_ERRORS_PER_INSTANCE=5        # blacklist após N erros consecutivos
```

Observação: existem duas variáveis para o nome do banco da API (`DB_API_NAME` e `DB_API_DATABASE`) por causa de pontos distintos do código/ferramenta. Defina ambas com o mesmo valor.

### Arquivo de lote (lote.json)

Defina o arquivo `lote.json` na raiz do projeto com o contexto do disparo:

```json
{
  "emp_nome_banco": "cob_nacional_matriz",
  "emp_codigo": "3",
  "lol_codigo": 27066,
  "loj_codigo": "1001"
}
```

Campos:
- `emp_nome_banco`: nome do banco de dados do lote (onde estão as tabelas `lotes_whats_ativo_oficial`, `pessoa`, `lojas`, etc.).
- `emp_codigo`: código da empresa (string conforme convenção local).
- `lol_codigo`: identificador do lote a ser processado.
- `loj_codigo`: loja associada.

---

## Scripts de execução

Via CLI (direto):

- Sequencial:

```bash
pnpm send-lote
```

- Paralelo (desenvolvimento):

```bash
pnpm send-parallel
```

- Paralelo (produção, a partir de `dist/`):

```bash
pnpm build
pnpm send-parallel:prod
```

API HTTP (Express):

```bash
pnpm build
pnpm start
# ou, para hot-run em dev:
pnpm dev
```

Endpoints:
- `GET /` → informações básicas.
- `GET /health` → status e uptime.
- `POST /send-lote` → dispara processamento paralelo usando `lote.json` atual.

Exemplo de chamada:

```bash
curl -X POST http://localhost:3000/send-lote -H "Content-Type: application/json" -d '{}'
```

Observação: o servidor inicia e automaticamente agenda um processamento único ~2s após o start.

---

## Estrutura de banco de dados

Banco da API (controle/logs) – ver `src/db/schema.ts`. Um script inicial está em `database.sql` (cria `instancia_whatsapp` e `whatsapp_logs`). Além disso, o código utiliza:

- `pessoa_acionamento` (API): gravações de sucesso/erro de acionamento.
- `etapa_conversa` (API): upsert de etapa/conversa por telefone.

Banco do lote (cliente/dados de negócio):

- `lotes_whats_ativo_oficial` (lê pendentes status `P`, atualiza para `E` em sucesso)
- `pessoa` (join para nome/CPF)
- `lojas` (join para fantasia)
- `pessoa_acionamento` (LOTE): insere registro de acionamento do lote

Importante: a seleção de instâncias considera por padrão `inwpp_loj_nome = 'NACIONAL_SENFF'` e `inwpp_disparos_disponiveis > 0`. Ajuste conforme necessidade em `DatabaseService.getAllAvailableInstancias()` se for usar outro critério.

---

## Logs e observabilidade

Arquivos em `./logs/`:
- `app.log` (geral)
- `error.log` (apenas erros)
- `success.log` (mensagens marcadas como sucesso)

Console com cores e contexto (instância, cliente, telefone). Nível controlado por `LOG_LEVEL`.

---

## Parametrizações e ajustes finos

- **Intervalos de envio**: `MIN_INTERVAL`, `MAX_INTERVAL` (sucessos) e `ERROR_INTERVAL` (após erro).
- **Limiar de blacklist por instância**: `MAX_ERRORS_PER_INSTANCE`. Ao atingir o limite, a instância atual é marcada e o worker interrompe, permitindo reexecução posterior para os pendentes.
- **Mensagem enviada**: função `WhatsAppService.generateMessage(nome, loja)` em `src/services/whatsappService.ts`.
- **Formatação/validação de telefone**: `findValidPhoneFormat` e `validatePhoneNumberWithDetails` no mesmo serviço.
- **Filtro de instâncias**: `DatabaseService.getAllAvailableInstancias()`.
- **Query de clientes**: `DatabaseService.getClientes()` – use para adaptar joins/filtros/local do status.

---

## Boas práticas, segurança e LGPD

- Mantenha tokens de API e credenciais APENAS no `.env` (nunca commitar).
- Respeite limites da API de WhatsApp e políticas antispam; ajuste intervalos e paralelismo.
- Garanta base legal para mensagens (consentimento/legítimo interesse) e implemente exclusão/opt‑out.
- Audite logs regularmente e proteja dados pessoais.

---

## Problemas comuns (troubleshooting)

- **Nenhuma instância disponível**: verifique a tabela `instancia_whatsapp` (coluna `inwpp_disparos_disponiveis > 0`) e o filtro por `inwpp_loj_nome`.
- **Timeout ao enviar**: a API de envio usa timeout de 30s; valide conectividade, URL e token (`inwpp_api_url`, `inwpp_token`).
- **Telefone inválido**: veja logs; o serviço tenta múltiplos formatos. Ajuste regras em `findValidPhoneFormat` se necessário.
- **Tabelas faltando**: além de `database.sql`, crie `pessoa_acionamento` e `etapa_conversa` no banco da API conforme `src/db/schema.ts`.
- **Ambas variáveis de DB da API**: defina `DB_API_NAME` e `DB_API_DATABASE` igualmente para evitar inconsistências.

---

## Como estender e manter

- Para personalizar o conteúdo da mensagem, edite `src/services/whatsappService.ts` → `generateMessage`.
- Para mudar distribuição/estratégia de paralelismo, edite `src/services/parallelInstanceService.ts`.
- Para alterar consulta/fonte de clientes, ajuste `src/services/databaseService.ts` → `getClientes`.
- Para adicionar métricas/monitoramento, estenda `loggerService` ou integre com APM.

Estrutura de pastas relevante:

```
src/
  index.ts (API)
  sendLote.ts (CLI sequencial)
  sendLoteParallel.ts (CLI paralelo)
  services/
    databaseService.ts
    loggerService.ts
    loteService.ts
    parallelInstanceService.ts
    whatsappService.ts
  db/
    connection.ts
    schema.ts
  types/
    index.ts
```

---

## Licença e autoria

Veja `package.json` (`license: ISC`). Atualize conforme política interna da empresa.


