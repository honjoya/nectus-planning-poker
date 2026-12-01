import { ref, shallowRef, computed } from "vue";
import { uuid } from "./uuid";
import type {
  ClientMessage,
  Mode,
  Role,
  RoomState,
  ServerMessage,
} from "../../shared/types";

export type ConnStatus = "connecting" | "online" | "offline";

/**
 * Gerencia a conexão WebSocket com o Durable Object da sala.
 * Reconecta automaticamente e reenvia o `join` ao reconectar.
 */
export function useRoom() {
  const status = ref<ConnStatus>("offline");
  const state = shallowRef<RoomState | null>(null);
  const participantId = ref<string | null>(null);
  const lastError = ref<string | null>(null);
  const kicked = ref<string | null>(null);

  // Identidade estável por aba: sobrevive a reload/reconexão, evitando
  // participantes duplicados. Abas diferentes = participantes diferentes.
  function clientId(): string {
    let id = sessionStorage.getItem("agile:clientId");
    if (!id) {
      id = uuid();
      sessionStorage.setItem("agile:clientId", id);
    }
    return id;
  }

  let ws: WebSocket | null = null;
  let roomId = "";
  let joinInfo: { name: string; role: Role } | null = null;
  let pendingMode: Mode | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let manuallyClosed = false;

  const me = computed(() =>
    state.value?.participants.find((p) => p.id === participantId.value) ?? null,
  );
  const isFacilitator = computed(() => me.value?.role === "facilitator");

  function connect(room: string, name: string, role: Role, mode?: Mode) {
    roomId = room;
    joinInfo = { name, role };
    // O facilitador aplica a modalidade escolhida na criação (uma única vez).
    pendingMode = role === "facilitator" ? (mode ?? null) : null;
    kicked.value = null;
    manuallyClosed = false;
    open();
  }

  function open() {
    status.value = "connecting";
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws?room=${encodeURIComponent(roomId)}`;
    ws = new WebSocket(url);

    ws.onopen = () => {
      status.value = "online";
      if (joinInfo) send({ type: "join", ...joinInfo, clientId: clientId() });
    };

    ws.onmessage = (ev) => {
      const msg: ServerMessage = JSON.parse(ev.data);
      if (msg.type === "welcome") {
        participantId.value = msg.participantId;
        state.value = msg.state;
        if (pendingMode && pendingMode !== msg.state.mode) {
          send({ type: "setMode", mode: pendingMode });
        }
        pendingMode = null;
      } else if (msg.type === "state") {
        state.value = msg.state;
      } else if (msg.type === "kicked") {
        kicked.value = msg.reason;
        manuallyClosed = true;
        state.value = null;
        participantId.value = null;
        ws?.close();
      } else if (msg.type === "error") {
        lastError.value = msg.message;
      }
    };

    ws.onclose = () => {
      status.value = "offline";
      if (!manuallyClosed) scheduleReconnect();
    };

    ws.onerror = () => ws?.close();
  }

  function scheduleReconnect() {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      open();
    }, 1500);
  }

  function send(msg: ClientMessage) {
    if (msg.type === "rename") {
      const clean = msg.name.trim().slice(0, 40);
      if (!clean) return;
      if (joinInfo) joinInfo.name = clean;
      localStorage.setItem("agile:name", clean);
      msg = { type: "rename", name: clean };
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function disconnect() {
    manuallyClosed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    ws?.close();
    ws = null;
    state.value = null;
    participantId.value = null;
    status.value = "offline";
  }

  return {
    status,
    state,
    participantId,
    lastError,
    kicked,
    me,
    isFacilitator,
    connect,
    disconnect,
    send,
  };
}
