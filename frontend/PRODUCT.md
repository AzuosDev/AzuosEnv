# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Equipe da Azuos Dev (agência/estúdio de software, time pequeno). Três situações de uso:

- **Dono/admin (Felipe e sócios):** abre o app várias vezes por dia para saber onde o trabalho está travado, quem está sobrecarregado, o que venceu e o que a equipe mexeu.
- **Membro (dev/projetos):** abre para saber o que é dele hoje e retomar o que estava fazendo. Não quer gerir ninguém.
- **Atendente do WhatsApp:** o trabalho dele é a Central do WhatsApp, não tarefas. Tem nível próprio (`atendente|supervisor|gestor` em `wa_access`) e precisa chegar na fila de conversas sem passar por telas de projeto.

Cada pessoa trabalha em vários clientes ao mesmo tempo (Spaces/Folders por cliente: GB Móveis, Fome da Peste, InvenTech, AK LavaJato...).

## Product Purpose

Substituir o ClickUp por um sistema interno próprio: hierarquia Space → Folder → List → Task, views, colaboração, tempo, dashboards, automações, docs, chat, metas, formulários, IA e Central de atendimento do WhatsApp — tudo multi-tenant por workspace. Sucesso é a equipe parar de usar o ClickUp porque o Azuos Env é mais rápido e cobre o fluxo inteiro, inclusive o atendimento.

## Positioning

Nenhuma ferramenta de projeto de prateleira junta, no mesmo workspace e com a mesma permissão, a gestão de projetos da agência e a Central de atendimento do WhatsApp (Evolution API, bot, filas, SLA). Essa união é o que o produto tem e o ClickUp não.

## Operating Context

- Trabalho de agência: muitos clientes pequenos em paralelo, prioridade trocando no dia, demanda chegando pelo WhatsApp do cliente.
- O app é usado no desktop (principal) e no celular (atendimento e consulta rápida); PWA instalável.
- Tempo real por Socket.IO em todo o app (tarefas, chat, inbox, Central).
- Português em toda a interface; datas, números e moeda em pt-BR, no fuso do usuário.

## Capabilities and Constraints

- **Pronto e em produção:** backend Etapas 1–21 e front F0–F21. 365 endpoints em `docs/openapi.json`.
- **Dados que uma tela inicial pode usar hoje, sem backend novo:** `my-tasks` (seções por prazo), `inbox/counts`, `favorites`, `recent`, `tasks/query` (filtros, agrupamento, cursor), `workload`, `activity`, `planner`/`calendar-events`, `time/timer` e `timesheets`, `goals`, `dashboards` (11 tipos de card com agregação pronta), `whatsapp/conversations` + `whatsapp/access/me`, `chat` não lidas, `tree` com contagem de tarefas abertas.
- **Stack do front (fixa):** Vite 8 + React 19 + TS strict, TanStack Router/Query/Table/Virtual, Tailwind 3.4, shadcn/ui sobre Radix, lucide-react, dnd-kit, Tiptap, socket.io-client, date-fns.
- **Tipos da API nunca são escritos à mão:** gerados de `docs/openapi.json` (openapi-typescript + openapi-fetch) em `src/api`.
- **Estado de servidor mora só no TanStack Query;** o socket invalida/atualiza o cache, nunca duplica estado.
- **Permissão é do backend:** recurso invisível responde 404; a interface nunca pode supor que o usuário vê tudo do workspace.
- **A Home de `/w/$wsId` é hoje um placeholder da F1** (nome do workspace + estado vazio "Comece por uma List") e nunca foi revisitada.

## Brand Commitments

- Nome **Azuos Dev** / produto **Azuos Env**.
- Tokens de cor da Azuos Dev em triplets RGB (`--paper`, `--surface`, `--line`, `--ink`, `--body`, `--muted`, `--accent`, `--signal`, `--scene`, `--dot` + `--success/--warning/--danger/--info`), tema escuro padrão, claro em `[data-theme="light"]`, opção Sistema. **Nunca usar cor fora dos tokens.**
- Fonte Inter (`--font-display`), provisória, trocada só no `globals.css`.
- Ícones só de `lucide-react`.
- Protótipos de referência em `docs/prototipo/<Tela>.dc.html`.

## Evidence on Hand

- Dados reais do workspace "Azuos Dev": Spaces Azuos e FOME DA PESTE; Folders AZUOS FIT, AZUOS FARMA; Lists Azuos ERP – GB Móveis (5), MeuGasto, InvenTech (1), Azuos PDV (1), Ações – Azuos Dev (1), OSFServiços (1), AK LavaJato (1), Fome da Peste (10), Central Motos (1), Azuos Trimbook (2), Azuos Env (4).
- IDs visíveis de tarefa no formato `PREFIXO-n` (ex.: `AZD-142`).
- Não existem métricas de negócio, depoimentos ou números de receita para exibir — não inventar.

## Product Principles

1. **Primeiro clique com destino.** A tela inicial existe para tirar a pessoa dela; nada que apenas enfeite.
2. **O papel decide o conteúdo.** Membro vê o próprio trabalho; admin ganha o pulso do time; atendente cai na Central.
3. **Tempo real sem recarregar.** O que muda no backend muda na tela, pelo cache do Query.
4. **Permissão é verdade do servidor.** A tela se adapta ao que voltou, nunca esconde 403 com texto genérico.
5. **Velocidade é parte do design.** Abrir precisa ser instantâneo: esqueleto, poucas consultas, nada bloqueando a primeira pintura.

## Accessibility & Inclusion

Contraste AA nos dois temas, foco visível, elementos nativos (`button`, `a`, `input` + `label`), `aria-label` em botão só de ícone, alvos de toque ≥ 44 px, e nenhuma tela pode rolar na horizontal em 360/768/1280 (spec Playwright obrigatório).
