# 🃏 Nectus Planning Poker

**Idiomas:** Português · [English](./README.en.md)

Planning Poker (Fibonacci) e Retrospectiva de Scrum — **multiusuário**, **tempo real**, com **cronômetro compartilhado**, **exportação em PDF** e **persistência local** (IndexedDB).

## Arquitetura

| Camada         | Tecnologia                                  | Papel                                                        |
| -------------- | ------------------------------------------- | ----------------------------------------------------------- |
| Tempo real     | **Cloudflare Workers + Durable Objects**    | 1 Durable Object por sala coordena o estado ao vivo via WebSocket (com Hibernation API). |
| Frontend       | **Vue 3 + Vite + TypeScript**               | UI reativa das cerimônias.                                  |
| Persistência   | **IndexedDB** (lib `idb`)                   | Histórico de sessões salvo no navegador de cada usuário.    |
| PDF            | **jsPDF + jspdf-autotable**                 | Exporta resultados de poker e retrospectiva.               |

> O estado ao vivo da sala é **efêmero** (no Durable Object); o **histórico** é salvo localmente em cada navegador. Assim atende "tempo real multiusuário" **e** "persistência em local storage / browser database".

## Funcionalidades

**Planning Poker**
- Baralho Fibonacci: `0 1 2 3 5 8 13 21 34 55 89 ? ☕`
- Layout de mesa com os jogadores ao redor
- Votos ocultos até o facilitador revelar
- Média e detecção de consenso
- Cronômetro compartilhado da rodada (inicia na história, pausa no reveal)

**Retrospectiva**
- Colunas: O que foi bem / O que melhorar / Ações
- Fases: Brainstorm → Votação → Discussão
- Opção de ocultar cards dos outros durante o brainstorm
- Votação em itens e exportação PDF

## Como rodar

```bash
npm install
npm run dev        # dev server (Vite + Worker + Durable Objects locais)
```

Abra o link mostrado, entre numa sala e compartilhe o link (`?room=...`) com o time.

## Produção

São dois caminhos. **A Cloudflare é o recomendado** para este stack, porque o
tempo real usa **Durable Objects** (recurso do runtime da Cloudflare) que
precisam do runtime gerenciado da Cloudflare para escalar entre regiões.

| Opção | Ideal para | Escala |
| ----- | ---------- | ------ |
| **Cloudflare (`wrangler deploy`)** | Produção gerenciada, global, sem ops | Automática, multi-região |
| **Docker (self-hosting)** | On-prem / servidor único simples | Uma instância só |

### Opção A — Cloudflare (recomendado)

```bash
npx wrangler login   # login uma vez (abre o navegador)
npm run deploy       # build + wrangler deploy
```

O Wrangler publica o Worker, os assets e o Durable Object `Room`, e imprime a
URL (ex.: `https://nectus-planning-poker.<seu-subdominio>.workers.dev`).
Para domínio próprio, configure a rota no painel da Cloudflare ou no
`wrangler.jsonc` e atualize as tags de SEO no `index.html`
(`canonical`, `og:url`, `og:image`).

### Opção B — Docker (self-hosting)

Roda o runtime da Cloudflare (`workerd`) dentro de **um único container** —
útil para on-prem ou um servidor simples.

```bash
docker compose up -d --build
# abra http://localhost:8787
```

**Atenção antes de usar em produção:**

- ⚠️ **Instância única.** As salas em tempo real vivem nos Durable Objects
  **dentro deste container**. Rodar múltiplas réplicas separaria as salas
  (usuários na "mesma" sala não se veriam). **Não** escale horizontalmente —
  para isso, use a Cloudflare.
- 🔒 **Coloque um reverse proxy na frente** (Caddy, Nginx, Traefik) para
  **HTTPS** e para encaminhar o **upgrade de WebSocket** (`/ws`). Em páginas
  HTTPS o navegador exige `wss://`.
- 💾 O estado ao vivo das salas persiste no volume `do-state`; o histórico de
  cada usuário fica no navegador (IndexedDB).

## Comandos úteis

```bash
npm run build      # type-check (vue-tsc) + build de produção
npm run check      # apenas type-check
```
