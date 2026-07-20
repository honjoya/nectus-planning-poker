/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from "cloudflare:workers";
import type {
  ClientMessage,
  Participant,
  Role,
  RoomState,
  ServerMessage,
} from "../shared/types";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
}

const DEFAULT_RETRO_COLUMNS = [
  { id: "went-well", title: "O que foi bem", color: "#22c55e" },
  { id: "to-improve", title: "O que melhorar", color: "#f59e0b" },
  { id: "action-items", title: "Ações", color: "#3b82f6" },
];

function newRoomState(roomId: string): RoomState {
  return {
    roomId,
    mode: "poker",
    participants: [],
    poker: {
      story: "",
      revealed: false,
      voted: [],
      votes: {},
      timer: { running: false, startedAt: null, elapsedMs: 0 },
    },
    retro: {
      phase: "brainstorm",
      hideCardsInBrainstorm: true,
      columns: DEFAULT_RETRO_COLUMNS.map((c) => ({ ...c })),
      cards: [],
    },
  };
}

// Metadados anexados a cada WebSocket (sobrevivem à hibernação).
interface Attachment {
  participantId: string;
}

export class Room extends DurableObject<Env> {
  private state: RoomState;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.state = newRoomState("");
    // Carrega o estado persistido antes de aceitar requisições.
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<RoomState>("state");
      if (stored) this.state = stored;
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const roomId = url.searchParams.get("room") ?? "sala";
    if (!this.state.roomId) this.state.roomId = roomId;

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Esperado WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    // Hibernation API: o runtime pode hibernar o DO entre mensagens.
    // A identidade real (clientId) só é definida quando chega o "join".
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ participantId: "" } satisfies Attachment);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.send(ws, { type: "error", message: "JSON inválido" });
    }

    const att = ws.deserializeAttachment() as Attachment;
    let pid = att.participantId;

    // O "join" define/relembra a identidade estável do cliente (clientId).
    if (msg.type === "join") {
      pid = msg.clientId;
      ws.serializeAttachment({ participantId: pid } satisfies Attachment);
    }
    // Ignora qualquer mensagem antes do join.
    if (!pid) return;

    try {
      this.handle(ws, pid, msg);
    } catch (err) {
      this.send(ws, {
        type: "error",
        message: err instanceof Error ? err.message : "Erro desconhecido",
      });
      return;
    }

    await this.persist();
    this.broadcast();
  }

  webSocketClose(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att) {
      const p = this.state.participants.find((x) => x.id === att.participantId);
      if (p) p.online = false;
    }
    this.persist();
    this.broadcast();
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }

  // -------------------------------------------------------------------------
  // Lógica de negócio
  // -------------------------------------------------------------------------
  private handle(ws: WebSocket, pid: string, msg: ClientMessage) {
    const s = this.state;
    const me = () => s.participants.find((p) => p.id === pid);

    switch (msg.type) {
      case "join": {
        const name = msg.name.trim().slice(0, 40) || "Anônimo";
        const existing = me();
        if (existing) {
          // Reconexão/reload: preserva o papel original (não rebaixa o
          // facilitador que reentrou pelo próprio link).
          existing.name = name;
          existing.online = true;
        } else {
          // O servidor é a autoridade sobre o papel: o PRIMEIRO a entrar numa
          // sala sem facilitador vira facilitador (é o criador da sala); os
          // demais entram como participantes. Assim o criador é sempre o
          // moderador, mesmo após reload ou perda de estado.
          const hasFacilitator = s.participants.some(
            (p) => p.role === "facilitator",
          );
          const role: Role = hasFacilitator ? "player" : "facilitator";
          const participant: Participant = { id: pid, name, role, online: true };
          s.participants.push(participant);
        }
        this.send(ws, { type: "welcome", participantId: pid, state: this.viewFor(pid) });
        return;
      }

      case "setMode":
        if (me()?.role !== "facilitator") return;
        s.mode = msg.mode;
        return;

      case "kick": {
        if (me()?.role !== "facilitator" || msg.targetId === pid) return;
        const idx = s.participants.findIndex((p) => p.id === msg.targetId);
        if (idx === -1) return;
        s.participants.splice(idx, 1);
        // Limpa rastros do usuário removido.
        delete s.poker.votes[msg.targetId];
        s.poker.voted = s.poker.voted.filter((x) => x !== msg.targetId);
        for (const c of s.retro.cards) {
          c.votes = c.votes.filter((v) => v !== msg.targetId);
        }
        // Notifica e fecha a(s) conexão(ões) do alvo.
        for (const w of this.ctx.getWebSockets()) {
          const a = w.deserializeAttachment() as Attachment | null;
          if (a?.participantId === msg.targetId) {
            this.send(w, {
              type: "kicked",
              reason: "Você foi removido da sala pelo facilitador.",
            });
            try {
              w.close(1000, "kicked");
            } catch {
              /* já fechado */
            }
          }
        }
        return;
      }

      // ---- Planning Poker ----
      case "poker:setStory":
        s.poker.story = msg.title.trim().slice(0, 200);
        s.poker.revealed = false;
        s.poker.votes = {};
        s.poker.voted = [];
        // Nova história: zera e inicia o cronômetro automaticamente.
        s.poker.timer = { running: true, startedAt: Date.now(), elapsedMs: 0 };
        return;

      case "poker:vote": {
        s.poker.votes[pid] = msg.value;
        if (!s.poker.voted.includes(pid)) s.poker.voted.push(pid);
        return;
      }

      case "poker:reveal":
        s.poker.revealed = true;
        this.pauseTimer(); // reveal para a contagem
        return;

      case "poker:reset":
        s.poker.revealed = false;
        s.poker.votes = {};
        s.poker.voted = [];
        s.poker.timer = { running: false, startedAt: null, elapsedMs: 0 };
        return;

      case "poker:timerStart":
        if (me()?.role !== "facilitator") return;
        if (!s.poker.timer.running) {
          s.poker.timer.running = true;
          s.poker.timer.startedAt = Date.now();
        }
        return;

      case "poker:timerPause":
        if (me()?.role !== "facilitator") return;
        this.pauseTimer();
        return;

      case "poker:timerReset":
        if (me()?.role !== "facilitator") return;
        s.poker.timer = { running: false, startedAt: null, elapsedMs: 0 };
        return;

      // ---- Retrospectiva ----
      case "retro:setPhase":
        s.retro.phase = msg.phase;
        return;

      case "retro:toggleHide":
        s.retro.hideCardsInBrainstorm = msg.value;
        return;

      case "retro:addCard": {
        const author = me();
        const text = msg.text.trim().slice(0, 500);
        if (!text) return;
        if (!s.retro.columns.some((c) => c.id === msg.columnId)) return;
        s.retro.cards.push({
          id: crypto.randomUUID(),
          columnId: msg.columnId,
          text,
          authorId: pid,
          authorName: author?.name ?? "Anônimo",
          votes: [],
        });
        return;
      }

      case "retro:editCard": {
        const card = s.retro.cards.find((c) => c.id === msg.id);
        if (card && card.authorId === pid) card.text = msg.text.trim().slice(0, 500);
        return;
      }

      case "retro:deleteCard": {
        const idx = s.retro.cards.findIndex((c) => c.id === msg.id);
        if (idx === -1) return;
        const card = s.retro.cards[idx];
        const isFacilitator = me()?.role === "facilitator";
        if (card.authorId === pid || isFacilitator) s.retro.cards.splice(idx, 1);
        return;
      }

      case "retro:voteCard": {
        const card = s.retro.cards.find((c) => c.id === msg.id);
        if (!card) return;
        const i = card.votes.indexOf(pid);
        if (i === -1) card.votes.push(pid);
        else card.votes.splice(i, 1);
        return;
      }

      case "retro:mergeCard": {
        // Mescla o item de origem no de destino (mesma coluna). Facilitador.
        if (me()?.role !== "facilitator") return;
        if (msg.sourceId === msg.targetId) return;
        const source = s.retro.cards.find((c) => c.id === msg.sourceId);
        const target = s.retro.cards.find((c) => c.id === msg.targetId);
        if (!source || !target) return;
        if (source.columnId !== target.columnId) return;

        // Absorve o texto (e os já mesclados) do card de origem.
        target.merged = [
          ...(target.merged ?? []),
          { text: source.text, authorName: source.authorName },
          ...(source.merged ?? []),
        ];
        // Soma os votos (sem duplicar quem votou nos dois).
        for (const v of source.votes) {
          if (!target.votes.includes(v)) target.votes.push(v);
        }
        // Remove o card de origem.
        s.retro.cards = s.retro.cards.filter((c) => c.id !== source.id);
        return;
      }

      case "retro:reset":
        s.retro.cards = [];
        s.retro.phase = "brainstorm";
        return;
    }
  }

  /** Acumula o tempo decorrido e para o cronômetro. */
  private pauseTimer() {
    const t = this.state.poker.timer;
    if (t.running && t.startedAt != null) {
      t.elapsedMs += Date.now() - t.startedAt;
    }
    t.running = false;
    t.startedAt = null;
  }

  // -------------------------------------------------------------------------
  // Envio / broadcast com máscara de dados sensíveis por destinatário
  // -------------------------------------------------------------------------
  private viewFor(pid: string): RoomState {
    const s = this.state;
    const poker = {
      ...s.poker,
      // Até o reveal, cada um enxerga apenas o PRÓPRIO voto (os demais ficam
      // ocultos). Assim o usuário vê a carta que escolheu e pode trocar.
      votes: s.poker.revealed
        ? s.poker.votes
        : pid in s.poker.votes
          ? { [pid]: s.poker.votes[pid] }
          : {},
    };

    const hide = s.retro.hideCardsInBrainstorm && s.retro.phase === "brainstorm";
    const cards = s.retro.cards.map((c) => {
      if (hide && c.authorId !== pid) {
        return {
          ...c,
          text: "•••",
          authorName: "•••",
          merged: c.merged?.map(() => ({ text: "•••", authorName: "•••" })),
        };
      }
      return c;
    });

    return { ...s, poker, retro: { ...s.retro, cards } };
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket já fechado */
    }
  }

  private broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att) continue;
      this.send(ws, { type: "state", state: this.viewFor(att.participantId) });
    }
  }

  private async persist() {
    await this.ctx.storage.put("state", this.state);
  }
}

// ===========================================================================
// Worker de entrada
// ===========================================================================
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Esperado WebSocket", { status: 426 });
      }
      const roomId = (url.searchParams.get("room") ?? "sala")
        .trim()
        .toLowerCase()
        .slice(0, 60);
      const id = env.ROOM.idFromName(roomId || "sala");
      const stub = env.ROOM.get(id);
      return stub.fetch(request);
    }

    // Demais rotas: servidas pelo SPA (assets).
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
