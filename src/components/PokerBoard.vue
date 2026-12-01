<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import {
  FIBONACCI_DECK,
  type ClientMessage,
  type Participant,
  type PokerCard,
  type RoomState,
} from "../../shared/types";

const props = defineProps<{
  state: RoomState;
  participantId: string;
  isFacilitator: boolean;
}>();
const emit = defineEmits<{ (e: "send", msg: ClientMessage): void }>();

const deck = FIBONACCI_DECK;
const poker = computed(() => props.state.poker);
const participants = computed(() => props.state.participants);

const me = computed<Participant | null>(
  () => participants.value.find((p) => p.id === props.participantId) ?? null,
);
const others = computed(() =>
  participants.value.filter((p) => p.id !== props.participantId),
);

const myVote = computed<PokerCard | null>(
  () => poker.value.votes[props.participantId] ?? null,
);
const votedCount = computed(() => poker.value.voted.length);
const total = computed(() => participants.value.length);

// ---- Estatísticas (apenas cartas numéricas) ----
const numericVotes = computed(() =>
  Object.values(poker.value.votes)
    .map((v) => Number(v))
    .filter((n) => !Number.isNaN(n)),
);
const average = computed(() =>
  numericVotes.value.length
    ? Math.round(
        (numericVotes.value.reduce((a, b) => a + b, 0) /
          numericVotes.value.length) *
          10,
      ) / 10
    : null,
);
const consensus = computed(
  () =>
    numericVotes.value.length >= 2 && new Set(numericVotes.value).size === 1,
);

// ---- Alterar nome ----
const editingName = ref(false);
const nameDraft = ref("");
const nameInputRef = ref<HTMLInputElement | null>(null);
function openNameEdit() {
  nameDraft.value = me.value?.name ?? "";
  editingName.value = true;
  nextTick(() => {
    nameInputRef.value?.focus();
    nameInputRef.value?.select();
  });
}
function saveName() {
  const n = nameDraft.value.trim().slice(0, 40);
  if (!n) return;
  emit("send", { type: "rename", name: n });
  editingName.value = false;
}
function cancelNameEdit() {
  editingName.value = false;
}

// ---- Remover participante (facilitador) ----
function kickParticipant(p: Participant) {
  if (!confirm(`Remover ${p.name} da sala?`)) return;
  emit("send", { type: "kick", targetId: p.id });
}

// ---- Voto ----
function vote(v: PokerCard) {
  if (poker.value.revealed) return;
  emit("send", { type: "poker:vote", value: v });
}

// ---- Cronômetro ----
const nowTick = ref(Date.now());
let timerId: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timerId = setInterval(() => (nowTick.value = Date.now()), 500);
});
onUnmounted(() => {
  if (timerId) clearInterval(timerId);
});
const timerMs = computed(() => {
  const t = poker.value.timer;
  const base = t.elapsedMs;
  return t.running && t.startedAt != null
    ? base + Math.max(0, nowTick.value - t.startedAt)
    : base;
});
const timerText = computed(() => {
  const s = Math.floor(timerMs.value / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
});

// ---- Avatares ----
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase() || "?";
}
const AVATAR_COLORS = [
  "#22c55e",
  "#3fc3ee",
  "#7de158",
  "#38bdf8",
  "#a78bfa",
  "#f59e0b",
  "#f472b6",
  "#2dd4bf",
];
function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

// ---- Posições dos assentos ao redor da mesa (elipse) ----
const seats = computed(() => {
  const list = others.value;
  const n = list.length;
  const rx = 47; // raio horizontal (%)
  const ry = 39; // raio vertical (%)
  return list.map((p, i) => {
    // Arco de 150° a 390° passando pelo topo (deixa a base livre p/ "você").
    const deg = n === 1 ? 270 : 150 + (i / (n - 1)) * 240;
    const rad = (deg * Math.PI) / 180;
    const x = 50 + rx * Math.cos(rad);
    const y = 50 + ry * Math.sin(rad);
    return {
      p,
      style: {
        left: `${x}%`,
        top: `${y}%`,
      },
    };
  });
});

function cardValueFor(pid: string): string {
  return poker.value.votes[pid] ?? "—";
}
</script>

<template>
  <div class="mesa" :class="{ revealed: poker.revealed }">
    <!-- Barra superior: timer · progresso -->
    <div class="mesa-top">
      <div class="timer" :class="{ ticking: poker.timer.running }">
        <span
          class="clock"
          role="timer"
          :aria-label="`Cronômetro da rodada: ${timerText}`"
        >
          <span aria-hidden="true">⏱</span> {{ timerText }}
        </span>
        <div v-if="isFacilitator" class="row timer-ctl">
          <button
            v-if="!poker.timer.running"
            class="ghost sm"
            type="button"
            title="Iniciar cronômetro"
            aria-label="Iniciar cronômetro"
            @click="emit('send', { type: 'poker:timerStart' })"
          >
            <span aria-hidden="true">▶</span>
          </button>
          <button
            v-else
            class="ghost sm"
            type="button"
            title="Pausar cronômetro"
            aria-label="Pausar cronômetro"
            @click="emit('send', { type: 'poker:timerPause' })"
          >
            <span aria-hidden="true">⏸</span>
          </button>
          <button
            class="ghost sm"
            type="button"
            title="Zerar cronômetro"
            aria-label="Zerar cronômetro"
            @click="emit('send', { type: 'poker:timerReset' })"
          >
            <span aria-hidden="true">↺</span>
          </button>
        </div>
      </div>

      <div class="votaram pill">{{ votedCount }}/{{ total }} votaram</div>
    </div>

    <!-- Mesa -->
    <div class="table-wrap">
      <div class="felt"></div>

      <!-- Assentos dos outros participantes -->
      <div
        v-for="seat in seats"
        :key="seat.p.id"
        class="seat"
        :style="seat.style"
        role="group"
        :aria-label="`${seat.p.name}${seat.p.role === 'facilitator' ? ', facilitador' : ''}. ${poker.voted.includes(seat.p.id) ? 'Já votou' : 'Ainda não votou'}${poker.revealed && poker.voted.includes(seat.p.id) ? ', carta ' + cardValueFor(seat.p.id) : ''}`"
      >
        <span class="seat-name" aria-hidden="true">{{ seat.p.name }}</span>
        <span
          class="avatar"
          :style="{ background: avatarColor(seat.p.id) }"
          :class="{ dim: !seat.p.online }"
        >
          <span aria-hidden="true">{{ initials(seat.p.name) }}</span>
          <span v-if="seat.p.role === 'facilitator'" class="crown" aria-hidden="true">⭐</span>
          <span v-if="poker.voted.includes(seat.p.id)" class="check" aria-hidden="true">✓</span>
          <button
            v-if="isFacilitator"
            class="seat-kick"
            type="button"
            :title="`Remover ${seat.p.name} da sala`"
            :aria-label="`Remover ${seat.p.name} da sala`"
            @click="kickParticipant(seat.p)"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </span>
        <span
          v-if="poker.voted.includes(seat.p.id)"
          class="card"
          :class="{ flipped: poker.revealed }"
          aria-hidden="true"
        >
          <span class="card-face back">♠</span>
          <span class="card-face front">{{ cardValueFor(seat.p.id) }}</span>
        </span>
        <span v-else class="card empty" aria-hidden="true"></span>
      </div>

      <!-- Centro da mesa -->
      <div class="center">
        <template v-if="!poker.revealed">
          <div class="center-hint">ESCOLHA SUA CARTA</div>
          <button
            v-if="isFacilitator"
            class="reveal-btn"
            type="button"
            :disabled="votedCount === 0"
            @click="emit('send', { type: 'poker:reveal' })"
          >
            Revelar cartas
          </button>
          <div class="center-sub">{{ votedCount }} de {{ total }} prontos</div>
        </template>
        <template v-else>
          <div class="result-avg">{{ average ?? "—" }}</div>
          <div class="center-hint">média</div>
          <div v-if="consensus" class="consensus">
            <span aria-hidden="true">🎉</span> Consenso!
          </div>
          <button
            v-if="isFacilitator"
            class="reveal-btn"
            type="button"
            @click="emit('send', { type: 'poker:reset' })"
          >
            Nova rodada
          </button>
        </template>
      </div>

      <!-- Você (base) -->
      <div
        v-if="me"
        class="seat me-seat"
        role="group"
        :aria-label="`Você${me.role === 'facilitator' ? ', facilitador' : ''}. ${myVote ? 'Sua estimativa: ' + myVote : 'Ainda não votou'}`"
      >
        <span
          v-if="myVote"
          class="card mine"
          :class="{ flipped: poker.revealed }"
          aria-hidden="true"
        >
          <span class="card-face back">♠</span>
          <span class="card-face front">{{ myVote }}</span>
        </span>
        <span v-else class="card empty dashed" aria-hidden="true"></span>
        <span
          class="avatar you"
          :style="{ background: avatarColor(me.id) }"
          aria-hidden="true"
        >
          {{ initials(me.name) }}
          <span v-if="me.role === 'facilitator'" class="crown">⭐</span>
          <span v-if="myVote" class="check">✓</span>
        </span>
        <div v-if="editingName" class="name-edit" @click.stop>
          <input
            ref="nameInputRef"
            v-model="nameDraft"
            maxlength="40"
            placeholder="Seu nome"
            aria-label="Novo nome"
            @keyup.enter="saveName"
            @keyup.esc="cancelNameEdit"
          />
          <button
            class="primary sm"
            type="button"
            :disabled="!nameDraft.trim()"
            aria-label="Salvar nome"
            @click="saveName"
          >
            OK
          </button>
          <button
            class="ghost sm"
            type="button"
            title="Cancelar"
            aria-label="Cancelar edição do nome"
            @click="cancelNameEdit"
          >
            ✕
          </button>
        </div>
        <button
          v-else
          class="seat-name-btn you-name"
          type="button"
          :title="`${me.name} — clique para alterar seu nome`"
          :aria-label="`Seu nome: ${me.name}. Clique para alterar`"
          @click="openNameEdit"
        >
          <span class="seat-name">{{ me.name }}</span>
          <span class="edit-icon" aria-hidden="true">✏️</span>
        </button>
      </div>
    </div>

    <!-- Mão de cartas (Fibonacci) -->
    <div
      v-if="!poker.revealed"
      class="hand"
      role="group"
      aria-label="Suas cartas para votar"
    >
      <button
        v-for="c in deck"
        :key="c"
        class="hand-card"
        type="button"
        :class="{ selected: myVote === c }"
        :aria-label="`Votar ${c}`"
        :aria-pressed="myVote === c"
        @click="vote(c)"
      >
        {{ c }}
      </button>
    </div>
    <p v-else class="muted small foot">
      <template v-if="isFacilitator"
        >Clique em “Nova rodada” para estimar o próximo item.</template
      >
      <template v-else>Aguarde o facilitador iniciar a próxima rodada.</template>
    </p>
  </div>
</template>

<style scoped>
.mesa {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  background: var(--mesa-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 1.5rem 1.25rem 1.5rem;
}
.small {
  font-size: 0.8rem;
}
.sm {
  padding: 0.3rem 0.5rem;
  font-size: 0.85rem;
}

/* ---- Barra superior ---- */
.mesa-top {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.75rem;
}
.timer {
  grid-column: 2;
  justify-self: center;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.8rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 60%, transparent);
  backdrop-filter: blur(4px);
}
.timer .clock {
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  font-size: 1.15rem;
  letter-spacing: 0.04em;
}
.timer.ticking .clock {
  color: var(--acc-1);
}
.timer-ctl {
  gap: 0.15rem;
}
.votaram {
  grid-column: 3;
  justify-self: end;
}

/* ---- Mesa ---- */
.table-wrap {
  position: relative;
  width: 100%;
  max-width: 920px;
  margin: 0.5rem auto 0;
  aspect-ratio: 16 / 10; /* trava a proporção — felt/assentos não distorcem */
  flex: none; /* altura derivada da proporção (antes era flex: 1) */
  padding-bottom: 40px; /* espaço para o nome "Você" */
}
.felt {
  position: absolute;
  left: 50%;
  top: 47%;
  /* Altura fixa + aspect-ratio 1 mantém a mesa sempre redonda (círculo),
     independente da proporção do container (16/10 no desktop, 1/1 no mobile). */
  height: 60%;
  aspect-ratio: 1 / 1;
  width: auto;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background:
    radial-gradient(
      ellipse at 50% 42%,
      var(--felt-1),
      var(--felt-2)
    );
  border: 2px dashed var(--felt-edge);
  box-shadow:
    inset 0 0 60px rgba(0, 0, 0, 0.25),
    0 0 40px color-mix(in srgb, var(--acc-1) 12%, transparent);
}

/* ---- Assentos ---- */
.seat {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.28rem;
  width: 84px;
}
.seat-name {
  font-size: 0.8rem;
  font-weight: 600;
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.avatar {
  position: relative;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.9rem;
  color: #07271b;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}
.avatar.dim {
  opacity: 0.5;
  filter: grayscale(0.4);
}
.avatar.you {
  outline: 2px solid var(--acc-2);
  outline-offset: 2px;
}
.crown {
  position: absolute;
  top: -8px;
  right: -6px;
  font-size: 0.7rem;
}
.check {
  position: absolute;
  bottom: -4px;
  right: -4px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--success);
  color: #fff;
  font-size: 0.62rem;
  display: grid;
  place-items: center;
  border: 2px solid var(--felt-2);
}
.seat-kick {
  position: absolute;
  top: -6px;
  left: -6px;
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--danger);
  font-size: 0.62rem;
  line-height: 1;
  display: grid;
  place-items: center;
  opacity: 0.75;
  box-shadow: var(--shadow-sm);
}
.seat-kick:hover,
.seat-kick:focus-visible {
  opacity: 1;
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
}

/* ---- Cartas na mesa ---- */
.card {
  position: relative;
  width: 50px;
  height: 70px;
  border-radius: 9px;
  perspective: 500px;
}
.card.empty {
  border: 1px dashed color-mix(in srgb, var(--felt-text) 45%, transparent);
  background: transparent;
}
/* Cartas "suas" (voto e slot vazio) um pouco maiores para destaque. */
.card.mine,
.card.empty.dashed {
  width: 58px;
  height: 80px;
}
.card.empty.dashed {
  border-width: 2px;
}
.card-face {
  position: absolute;
  inset: 0;
  border-radius: 8px;
  display: grid;
  place-items: center;
  backface-visibility: hidden;
  transition: transform 0.4s ease;
}
.card-face.back {
  background: var(--acc-grad);
  color: var(--card-back-text);
  font-size: 1.7rem;
  transform: rotateY(0deg);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}
.card-face.front {
  background: var(--surface);
  border: 1px solid var(--border-strong);
  color: var(--text);
  font-weight: 800;
  font-size: 1.35rem;
  transform: rotateY(180deg);
}
.card.flipped .card-face.back {
  transform: rotateY(180deg);
}
.card.flipped .card-face.front {
  transform: rotateY(0deg);
}
/* A própria carta ("mine") mostra o valor pra você mesmo antes do reveal. */
.card.mine .card-face.back {
  transform: rotateY(180deg);
}
.card.mine .card-face.front {
  transform: rotateY(0deg);
}
.card.mine.flipped .card-face.front {
  border-color: var(--acc-2);
}

/* ---- Você (base) ---- */
.me-seat {
  left: 50%;
  top: 86%;
  z-index: 5;
}
.you-name {
  color: var(--acc-2);
}
.seat-name-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  max-width: 180px;
}
.seat-name-btn:hover {
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  border-color: var(--border);
}
.seat-name-btn .seat-name {
  max-width: 140px;
}
.edit-icon {
  font-size: 0.7rem;
  opacity: 0.8;
  flex: none;
}
.name-edit {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.25rem;
  box-shadow: var(--shadow-md);
  z-index: 20;
}
.name-edit input {
  width: 150px;
  padding: 0.3rem 0.5rem;
  font-size: 0.85rem;
}

/* ---- Centro ---- */
.center {
  position: absolute;
  left: 50%;
  top: 47%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  text-align: center;
}
.center-hint {
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--felt-text);
  font-weight: 600;
}
.center-sub {
  font-size: 0.78rem;
  color: var(--felt-text);
}
.reveal-btn {
  background: var(--acc-grad);
  color: #06231a;
  border: none;
  font-weight: 800;
  padding: 0.6rem 1.4rem;
  border-radius: 999px;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--acc-1) 35%, transparent);
}
.reveal-btn:hover {
  filter: brightness(1.05);
}
.reveal-btn:disabled {
  filter: grayscale(0.5);
  opacity: 0.6;
}
.result-avg {
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1;
  background: var(--acc-grad);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.consensus {
  color: var(--success);
  font-weight: 700;
  font-size: 0.85rem;
}

/* ---- Mão de cartas ---- */
.hand {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.25rem;
}
.hand-card {
  width: 52px;
  height: 72px;
  border-radius: 10px;
  font-size: 1.15rem;
  font-weight: 800;
  display: grid;
  place-items: center;
  background: var(--surface);
  border: 1px solid var(--border);
  transition:
    transform 0.12s ease,
    box-shadow 0.12s ease,
    border-color 0.12s ease;
}
.hand-card:hover {
  transform: translateY(-6px);
  border-color: var(--acc-1);
}
.hand-card.selected {
  transform: translateY(-10px);
  border-color: transparent;
  background: var(--acc-grad);
  color: #06231a;
  box-shadow: 0 10px 22px color-mix(in srgb, var(--acc-1) 40%, transparent);
}
.foot {
  text-align: center;
  margin: 0.5rem 0 0;
}

@media (max-width: 640px) {
  .table-wrap {
    aspect-ratio: 1 / 1;
  }
  .mesa-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .timer,
  .votaram {
    grid-column: auto;
    justify-self: start;
  }
  .avatar {
    width: 38px;
    height: 38px;
    font-size: 0.78rem;
  }
  .seat {
    width: 64px;
  }
}
</style>
