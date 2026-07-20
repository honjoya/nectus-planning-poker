// ============================================================================
// Tipos compartilhados entre o Worker (Durable Object) e o frontend Vue.
// Definem o protocolo de mensagens do WebSocket e o formato do estado da sala.
// ============================================================================

export type Mode = "poker" | "retro";
export type Role = "facilitator" | "player";

/** Sequência de Fibonacci usada no Planning Poker + cartas especiais. */
export const FIBONACCI_DECK = [
  "0",
  "1",
  "2",
  "3",
  "5",
  "8",
  "13",
  "21",
  "34",
  "55",
  "89",
  "?",
  "☕",
] as const;
export type PokerCard = (typeof FIBONACCI_DECK)[number];

export interface Participant {
  id: string;
  name: string;
  role: Role;
  online: boolean;
}

// ---------------------------------------------------------------------------
// Planning Poker
// ---------------------------------------------------------------------------
/** Cronômetro compartilhado da rodada (contagem crescente). */
export interface TimerState {
  running: boolean;
  /** epoch ms de quando começou a contar (quando running). */
  startedAt: number | null;
  /** ms acumulados enquanto pausado. */
  elapsedMs: number;
}

export interface PokerState {
  story: string;
  revealed: boolean;
  /** ids dos participantes que já votaram (os valores ficam ocultos até revelar). */
  voted: string[];
  /** só é preenchido quando `revealed === true`. */
  votes: Record<string, PokerCard>;
  timer: TimerState;
}

// ---------------------------------------------------------------------------
// Retrospectiva
// ---------------------------------------------------------------------------
export type RetroPhase = "brainstorm" | "voting" | "discuss";

export interface RetroColumn {
  id: string;
  title: string;
  /** cor/acento visual (hex). */
  color: string;
}

export interface RetroCard {
  id: string;
  columnId: string;
  text: string;
  authorId: string;
  authorName: string;
  votes: string[]; // ids de quem votou
  /** itens absorvidos ao mesclar (merge) neste card. */
  merged?: { text: string; authorName: string }[];
}

export interface RetroState {
  phase: RetroPhase;
  /** oculta o texto dos cards dos outros durante o brainstorm. */
  hideCardsInBrainstorm: boolean;
  columns: RetroColumn[];
  cards: RetroCard[];
}

// ---------------------------------------------------------------------------
// Estado completo da sala
// ---------------------------------------------------------------------------
export interface RoomState {
  roomId: string;
  mode: Mode;
  participants: Participant[];
  poker: PokerState;
  retro: RetroState;
}

// ---------------------------------------------------------------------------
// Mensagens Cliente -> Servidor
// ---------------------------------------------------------------------------
export type ClientMessage =
  | { type: "join"; name: string; role: Role; clientId: string }
  | { type: "setMode"; mode: Mode }
  | { type: "kick"; targetId: string }
  // Poker
  | { type: "poker:setStory"; title: string }
  | { type: "poker:vote"; value: PokerCard }
  | { type: "poker:reveal" }
  | { type: "poker:reset" }
  | { type: "poker:timerStart" }
  | { type: "poker:timerPause" }
  | { type: "poker:timerReset" }
  // Retro
  | { type: "retro:setPhase"; phase: RetroPhase }
  | { type: "retro:toggleHide"; value: boolean }
  | { type: "retro:addCard"; columnId: string; text: string }
  | { type: "retro:editCard"; id: string; text: string }
  | { type: "retro:deleteCard"; id: string }
  | { type: "retro:voteCard"; id: string }
  | { type: "retro:mergeCard"; sourceId: string; targetId: string }
  | { type: "retro:reset" };

// ---------------------------------------------------------------------------
// Mensagens Servidor -> Cliente
// ---------------------------------------------------------------------------
export type ServerMessage =
  | { type: "welcome"; participantId: string; state: RoomState }
  | { type: "state"; state: RoomState }
  | { type: "kicked"; reason: string }
  | { type: "error"; message: string };
