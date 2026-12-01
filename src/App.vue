<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoom } from "./lib/useRoom";
import { useTheme } from "./lib/useTheme";
import type { Mode, Role } from "../shared/types";
import HomeView from "./components/HomeView.vue";
import PokerBoard from "./components/PokerBoard.vue";
import RetroBoard from "./components/RetroBoard.vue";
import HistoryPanel from "./components/HistoryPanel.vue";

const room = useRoom();
const { theme, toggle: toggleTheme } = useTheme();
const historyRef = ref<InstanceType<typeof HistoryPanel> | null>(null);
const showHistory = ref(false);
const showPeople = ref(false);
const copied = ref(false);

const inviteRoom = ref<string | undefined>(
  new URLSearchParams(location.search).get("room") ?? undefined,
);

// Guarda localmente que este navegador criou (é dono/facilitador) desta sala,
// para reentrar como facilitador após reload em vez de virar participante.
const ownsRoom = computed(
  () =>
    !!inviteRoom.value &&
    localStorage.getItem(`agile:owns:${inviteRoom.value}`) === "1",
);

const joined = computed(() => !!room.participantId.value && !!room.state.value);
const mode = computed<Mode>(() => room.state.value?.mode ?? "poker");
const participants = computed(() => room.state.value?.participants ?? []);
const onlineCount = computed(
  () => participants.value.filter((p) => p.online).length,
);

function onJoin(payload: {
  room: string;
  name: string;
  role: Role;
  mode?: Mode;
}) {
  const url = new URL(location.href);
  url.searchParams.set("room", payload.room);
  history.replaceState({}, "", url);
  if (payload.role === "facilitator") {
    localStorage.setItem(`agile:owns:${payload.room}`, "1");
  }
  room.connect(payload.room, payload.name, payload.role, payload.mode);
}

function kick(id: string) {
  const p = participants.value.find((x) => x.id === id);
  if (!confirm(`Remover ${p?.name ?? "este participante"} da sala?`)) return;
  room.send({ type: "kick", targetId: id });
}

function leave() {
  room.disconnect();
  inviteRoom.value = undefined;
  const url = new URL(location.href);
  url.searchParams.delete("room");
  history.replaceState({}, "", url);
}

function renameSelf() {
  const current = room.me.value?.name ?? "";
  const next = prompt("Alterar seu nome:", current);
  if (next === null) return;
  const clean = next.trim().slice(0, 40);
  if (!clean) return;
  room.send({ type: "rename", name: clean });
}

async function copyLink() {
  await navigator.clipboard.writeText(location.href);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}

function onSaved() {
  historyRef.value?.refresh();
}

// Limpa o erro após alguns segundos.
watch(
  () => room.lastError.value,
  (v) => {
    if (v) setTimeout(() => (room.lastError.value = null), 4000);
  },
);

// Fecha o menu de participantes ao clicar fora dele.
const closePeople = () => (showPeople.value = false);
onMounted(() => window.addEventListener("click", closePeople));
onUnmounted(() => window.removeEventListener("click", closePeople));
</script>

<template>
  <HomeView
    v-if="!joined"
    :invite-room="inviteRoom"
    :owns-room="ownsRoom"
    :kicked-message="room.kicked.value"
    @join="onJoin"
  />

  <div v-else class="app">
    <header class="topbar">
      <nav class="container bar" aria-label="Barra da sala">
        <!-- Marca + cerimônia + sala -->
        <div class="brand-group">
          <span class="logo" aria-hidden="true">{{
            mode === "poker" ? "♠" : "↻"
          }}</span>
          <div class="titles">
            <h1 class="ceremony-title">
              {{ mode === "poker" ? "Planning Poker" : "Retrospectiva" }}
            </h1>
            <button
              class="room-sub"
              type="button"
              :title="`Sala ${room.state.value?.roomId} — clique para copiar o link do convite`"
              :aria-label="
                copied
                  ? 'Link copiado'
                  : 'Copiar link do convite da sala'
              "
              @click="copyLink"
            >
              <span class="room-code"
                >Sala {{ room.state.value?.roomId?.slice(0, 6) }}</span
              >
              <span class="sep" aria-hidden="true">·</span>
              <span class="link-txt">{{
                copied ? "✓ Copiado" : "Copiar link"
              }}</span>
            </button>
          </div>
        </div>

        <!-- Ações -->
        <div class="actions">
          <div class="people-wrap" @click.stop>
            <button
              id="people-toggle"
              class="chip status-btn"
              type="button"
              :class="room.status.value"
              :title="`${onlineCount} participante(s) online`"
              :aria-label="`Participantes: ${onlineCount} online. Abrir lista`"
              aria-haspopup="menu"
              :aria-expanded="showPeople"
              aria-controls="people-menu"
              @click="showPeople = !showPeople"
            >
              <span
                class="dot"
                :class="room.status.value === 'online' ? 'online' : 'offline'"
                aria-hidden="true"
              ></span>
              <span class="ppl" aria-hidden="true">👥</span>
              <span class="count">{{ onlineCount }}</span>
            </button>

            <div
              v-if="showPeople"
              id="people-menu"
              class="card people"
              role="menu"
              aria-label="Participantes da sala"
              @click.stop
            >
              <div class="people-head muted small" role="presentation">
                Participantes ({{ participants.length }})
              </div>
              <div
                v-for="p in participants"
                :key="p.id"
                class="row spread person"
                role="menuitem"
              >
                <span class="row">
                  <span
                    class="dot"
                    :class="p.online ? 'online' : 'offline'"
                    :title="p.online ? 'Online' : 'Offline'"
                    :aria-label="p.online ? 'Online' : 'Offline'"
                  ></span>
                  {{ p.name }}
                  <span
                    v-if="p.role === 'facilitator'"
                    class="pill"
                    title="Facilitador"
                    aria-label="Facilitador"
                    >⭐</span
                  >
                  <span
                    v-if="p.id === room.participantId.value"
                    class="muted small"
                    >(você)</span
                  >
                </span>
                <button
                  v-if="p.id === room.participantId.value"
                  class="ghost edit-self"
                  type="button"
                  title="Alterar seu nome"
                  aria-label="Alterar seu nome"
                  @click="renameSelf"
                >
                  <span aria-hidden="true">✏️</span>
                </button>
                <button
                  v-if="
                    room.isFacilitator.value &&
                    p.id !== room.participantId.value
                  "
                  class="ghost kick"
                  type="button"
                  :title="`Remover ${p.name} da sala`"
                  :aria-label="`Remover ${p.name} da sala`"
                  @click="kick(p.id)"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </div>
            </div>
          </div>

          <button
            class="icon-btn"
            type="button"
            :title="theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'"
            :aria-label="
              theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'
            "
            aria-pressed="false"
            @click="toggleTheme"
          >
            <span aria-hidden="true">{{ theme === "dark" ? "☀️" : "🌙" }}</span>
          </button>
          <button
            class="icon-btn"
            type="button"
            title="Histórico de sessões"
            aria-label="Abrir histórico de sessões"
            @click="showHistory = true"
          >
            <span aria-hidden="true">🗂</span>
          </button>
          <button
            class="icon-btn leave-btn"
            type="button"
            title="Sair da sala"
            aria-label="Sair da sala"
            @click="leave"
          >
            <span aria-hidden="true">🚪</span>
          </button>
        </div>
      </nav>
    </header>

    <main class="container container--board">
      <PokerBoard
        v-if="mode === 'poker' && room.state.value"
        :state="room.state.value"
        :participant-id="room.participantId.value!"
        :is-facilitator="room.isFacilitator.value"
        @send="room.send"
      />
      <RetroBoard
        v-else-if="room.state.value"
        :state="room.state.value"
        :participant-id="room.participantId.value!"
        :is-facilitator="room.isFacilitator.value"
        @send="room.send"
        @saved="onSaved"
      />
    </main>

    <footer class="app-footer">
      developed by <strong>Honjoya Tecnologia</strong>
    </footer>

    <HistoryPanel
      ref="historyRef"
      :open="showHistory"
      @close="showHistory = false"
    />

    <transition name="toast">
      <div v-if="room.lastError.value" class="toast" role="alert" aria-live="assertive">
        <span aria-hidden="true">⚠️</span> {{ room.lastError.value }}
      </div>
    </transition>
  </div>
</template>

<style scoped>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.topbar {
  background: color-mix(in srgb, var(--surface) 80%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 10;
  flex: none;
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding-top: 0.65rem;
  padding-bottom: 0.65rem;
}
.small {
  font-size: 0.8rem;
}

/* Marca / cerimônia */
.brand-group {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}
.logo {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: var(--acc-grad);
  color: var(--card-back-text);
  font-size: 1.35rem;
  font-weight: 800;
  box-shadow: 0 4px 12px color-mix(in srgb, var(--acc-1) 30%, transparent);
}
.titles {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}
.ceremony-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
}
.room-sub {
  align-self: flex-start;
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  color: var(--muted);
  font-size: 0.76rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}
.room-sub:hover {
  background: transparent;
  color: var(--acc-1);
}
.room-code {
  font-weight: 600;
}
.sep {
  opacity: 0.45;
}

/* Ações */
.actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.people-wrap {
  position: relative;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.42rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-weight: 600;
  font-size: 0.85rem;
}
.chip .ppl {
  font-size: 0.9rem;
}
.chip .count {
  font-variant-numeric: tabular-nums;
}
.icon-btn {
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-size: 1.05rem;
  line-height: 1;
  border: 1px solid transparent;
  background: transparent;
}
.icon-btn:hover {
  background: var(--surface-2);
  border-color: transparent;
}
.leave-btn:hover {
  background: color-mix(in srgb, var(--danger) 14%, transparent);
}
.people {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  width: 260px;
  padding: 0.5rem;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  box-shadow: var(--shadow-md);
}
.people-head {
  padding: 0.25rem 0.4rem 0.35rem;
  border-bottom: 1px solid var(--border);
  margin-bottom: 0.25rem;
}
.person {
  padding: 0.35rem 0.4rem;
  border-radius: 8px;
}
.person:hover {
  background: var(--surface-2);
}
.kick {
  color: var(--danger);
  padding: 0.1rem 0.45rem;
}
.edit-self {
  padding: 0.1rem 0.4rem;
  font-size: 0.85rem;
}
main {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-top: 1.25rem;
  padding-bottom: 2rem;
}
main > * {
  flex: 1;
}
.app-footer {
  flex: none;
  text-align: center;
  padding: 1rem;
  font-size: 0.78rem;
  color: var(--muted);
  border-top: 1px solid var(--border);
}
.app-footer strong {
  color: var(--text);
  font-weight: 600;
}
.toast {
  position: fixed;
  bottom: 1.5rem;
  left: 50%;
  transform: translateX(-50%);
  background: var(--danger);
  color: #fff;
  padding: 0.7rem 1.1rem;
  border-radius: 10px;
  box-shadow: var(--shadow-md);
  z-index: 100;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.3s, transform 0.3s;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate3d(-50%, 10px, 0);
}
</style>
