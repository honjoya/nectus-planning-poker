<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import type { Mode, Role } from "../../shared/types";
import { useTheme } from "../lib/useTheme";
import { uuid } from "../lib/uuid";

const { theme, toggle: toggleTheme } = useTheme();

// Objetos simples que flutuam no fundo animado (naipes + números Fibonacci).
const floaters = [
  { s: "♠", left: 6, size: 42, dur: 26, delay: 0 },
  { s: "5", left: 16, size: 30, dur: 34, delay: 6 },
  { s: "♥", left: 27, size: 36, dur: 22, delay: 3 },
  { s: "8", left: 40, size: 26, dur: 30, delay: 10 },
  { s: "♦", left: 52, size: 44, dur: 28, delay: 1 },
  { s: "13", left: 63, size: 28, dur: 36, delay: 8 },
  { s: "♣", left: 74, size: 34, dur: 24, delay: 4 },
  { s: "3", left: 84, size: 30, dur: 32, delay: 12 },
  { s: "♠", left: 93, size: 40, dur: 27, delay: 7 },
];
function floaterStyle(o: (typeof floaters)[number]) {
  return {
    left: `${o.left}%`,
    fontSize: `${o.size}px`,
    animationDuration: `${o.dur}s`,
    animationDelay: `${o.delay}s`,
  };
}

const props = defineProps<{
  /** Se presente, a tela entra em modo "entrar via convite". */
  inviteRoom?: string;
  /** Este navegador é o dono/facilitador desta sala (reentrando). */
  ownsRoom?: boolean;
  kickedMessage?: string | null;
}>();

const emit = defineEmits<{
  (
    e: "join",
    payload: { room: string; name: string; role: Role; mode?: Mode },
  ): void;
}>();

const name = ref(localStorage.getItem("agile:name") ?? "");
const mode = ref<Mode>("poker");
// Convidado: tem ?room e NÃO é o dono. Dono reentrando volta como facilitador.
const isInvite = !!props.inviteRoom && !props.ownsRoom;
const isRejoinOwner = !!props.inviteRoom && !!props.ownsRoom;

// Feedback de carregamento/erro ao entrar/criar.
const submitting = ref(false);
const localError = ref<string | null>(null);
let submitTimer: ReturnType<typeof setTimeout> | undefined;

const submitLabel = isInvite
  ? "Entrar na sala"
  : isRejoinOwner
    ? "Reentrar na sala"
    : "Criar sala";
const submittingLabel = isInvite || isRejoinOwner ? "Entrando…" : "Criando sala…";

function submit() {
  const n = name.value.trim();
  if (!n || submitting.value) return;
  localStorage.setItem("agile:name", n);
  localError.value = null;
  submitting.value = true;

  try {
    if (props.inviteRoom) {
      emit("join", {
        room: props.inviteRoom,
        name: n,
        // Dono reentra como facilitador; convidado como participante.
        role: props.ownsRoom ? "facilitator" : "player",
      });
    } else {
      // Quem cria a sala é sempre o facilitador; a sala vira um UUID.
      emit("join", {
        room: uuid(),
        name: n,
        role: "facilitator",
        mode: mode.value,
      });
    }
  } catch {
    submitting.value = false;
    localError.value = "Não foi possível iniciar. Tente novamente.";
    return;
  }

  // Backstop: em caso de sucesso esta tela é desmontada (o App troca de view).
  // Se em ~9s ainda estivermos aqui, a conexão falhou/está lenta.
  clearTimeout(submitTimer);
  submitTimer = setTimeout(() => {
    submitting.value = false;
    localError.value =
      "A conexão está demorando. Verifique sua internet e tente novamente.";
  }, 9000);
}

onUnmounted(() => clearTimeout(submitTimer));
</script>

<template>
  <div class="home">
    <!-- Fundo animado (objetos simples) -->
    <div class="bg" aria-hidden="true">
      <span class="blob blob-1"></span>
      <span class="blob blob-2"></span>
      <span class="blob blob-3"></span>
      <span
        v-for="(o, i) in floaters"
        :key="i"
        class="floater"
        :style="floaterStyle(o)"
        >{{ o.s }}</span
      >
    </div>

    <div class="card panel">
      <div class="row spread head-row">
        <h1>🃏 Nectus Planning Poker</h1>
        <button
          class="ghost theme-toggle"
          type="button"
          :title="theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'"
          :aria-label="
            theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'
          "
          @click="toggleTheme"
        >
          <span aria-hidden="true">{{ theme === "dark" ? "☀️" : "🌙" }}</span>
        </button>
      </div>

      <div v-if="kickedMessage" class="banner kicked" role="alert">
        <span aria-hidden="true">⚠️</span> {{ kickedMessage }}
      </div>
      <div v-if="localError" class="banner kicked" role="alert">
        <span aria-hidden="true">⚠️</span> {{ localError }}
      </div>

      <!-- ================= REENTRAR NA PRÓPRIA SALA (DONO) ================= -->
      <template v-if="isRejoinOwner">
        <p class="muted">
          Bem-vindo de volta. Você é o <strong>facilitador</strong> desta sala.
        </p>
        <div class="banner invite">
          <span class="muted small">Sala</span>
          <code>{{ inviteRoom!.slice(0, 8) }}…</code>
        </div>

        <label>Seu nome</label>
        <input
          v-model="name"
          placeholder="Seu nome"
          aria-label="Seu nome"
          autocomplete="name"
          @keyup.enter="submit"
        />

        <button
          class="primary submit"
          type="button"
          :disabled="!name.trim() || submitting"
          @click="submit"
        >
          <span v-if="submitting" class="spinner" aria-hidden="true"></span>
          {{ submitting ? submittingLabel : submitLabel }}
        </button>
      </template>

      <!-- ===================== ENTRAR VIA CONVITE ===================== -->
      <template v-else-if="isInvite">
        <p class="muted">Você foi convidado para uma sala.</p>
        <div class="banner invite">
          <span class="muted small">Sala</span>
          <code>{{ inviteRoom!.slice(0, 8) }}…</code>
        </div>

        <label>Seu nome</label>
        <input
          v-model="name"
          placeholder="Seu nome"
          aria-label="Seu nome"
          autocomplete="name"
          @keyup.enter="submit"
        />

        <button
          class="primary submit"
          type="button"
          :disabled="!name.trim() || submitting"
          @click="submit"
        >
          <span v-if="submitting" class="spinner" aria-hidden="true"></span>
          {{ submitting ? submittingLabel : submitLabel }}
        </button>
        <p class="muted hint">
          Você entrará como <strong>participante</strong>. O facilitador conduz a
          cerimônia.
        </p>
      </template>

      <!-- ===================== CRIAR SALA (FACILITADOR) ===================== -->
      <template v-else>
        <p class="muted">
          Crie uma sala e conduza a cerimônia. Você será o
          <strong>facilitador</strong>.
        </p>

        <label id="ceremony-label">Escolha a cerimônia</label>
        <div class="modalities" role="radiogroup" aria-labelledby="ceremony-label">
          <button
            class="modality"
            type="button"
            role="radio"
            :aria-checked="mode === 'poker'"
            aria-label="Planning Poker — estimativa com Fibonacci"
            :class="{ selected: mode === 'poker' }"
            @click="mode = 'poker'"
          >
            <span class="emoji" aria-hidden="true">🃏</span>
            <strong>Planning Poker</strong>
            <span class="muted small">Estimativa com Fibonacci</span>
          </button>
          <button
            class="modality"
            type="button"
            role="radio"
            :aria-checked="mode === 'retro'"
            aria-label="Retrospectiva — o que foi bem, melhorar e ações"
            :class="{ selected: mode === 'retro' }"
            @click="mode = 'retro'"
          >
            <span class="emoji" aria-hidden="true">🔄</span>
            <strong>Retrospectiva</strong>
            <span class="muted small">O que foi bem / melhorar / ações</span>
          </button>
        </div>

        <label>Seu nome</label>
        <input
          v-model="name"
          placeholder="Seu nome"
          aria-label="Seu nome"
          autocomplete="name"
          @keyup.enter="submit"
        />

        <button
          class="primary submit"
          type="button"
          :disabled="!name.trim() || submitting"
          @click="submit"
        >
          <span v-if="submitting" class="spinner" aria-hidden="true"></span>
          {{ submitting ? submittingLabel : submitLabel }}
        </button>
        <p class="muted hint">
          Ao criar, você recebe um link único para compartilhar com o time.
        </p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.home {
  position: relative;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 1rem;
  overflow: hidden;
}

/* ---------- Fundo animado ---------- */
.bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(70px);
  opacity: 0.5;
  will-change: transform;
}
.blob-1 {
  width: 46vmax;
  height: 46vmax;
  top: -14vmax;
  left: -10vmax;
  background: radial-gradient(circle at 30% 30%, var(--acc-1), transparent 70%);
  animation: drift1 24s ease-in-out infinite alternate;
}
.blob-2 {
  width: 40vmax;
  height: 40vmax;
  bottom: -16vmax;
  right: -12vmax;
  background: radial-gradient(circle at 60% 40%, var(--acc-2), transparent 70%);
  animation: drift2 30s ease-in-out infinite alternate;
}
.blob-3 {
  width: 30vmax;
  height: 30vmax;
  top: 40%;
  left: 55%;
  background: radial-gradient(circle at 50% 50%, var(--primary), transparent 70%);
  opacity: 0.28;
  animation: drift3 34s ease-in-out infinite alternate;
}
.floater {
  position: absolute;
  bottom: -8%;
  color: var(--acc-1);
  opacity: 0;
  font-weight: 800;
  line-height: 1;
  will-change: transform, opacity;
  animation-name: rise;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
  user-select: none;
}
.floater:nth-child(even) {
  color: var(--acc-2);
}

@keyframes drift1 {
  from {
    transform: translate(0, 0) scale(1);
  }
  to {
    transform: translate(8vmax, 6vmax) scale(1.15);
  }
}
@keyframes drift2 {
  from {
    transform: translate(0, 0) scale(1.1);
  }
  to {
    transform: translate(-9vmax, -5vmax) scale(1);
  }
}
@keyframes drift3 {
  from {
    transform: translate(0, 0);
  }
  to {
    transform: translate(-7vmax, 4vmax);
  }
}
@keyframes rise {
  0% {
    transform: translateY(0) rotate(0deg);
    opacity: 0;
  }
  12% {
    opacity: 0.5;
  }
  88% {
    opacity: 0.5;
  }
  100% {
    transform: translateY(-116vh) rotate(220deg);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .blob,
  .floater {
    animation: none;
  }
  .floater {
    display: none;
  }
}

.panel {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 440px;
  padding: 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  background: color-mix(in srgb, var(--surface) 82%, transparent);
  backdrop-filter: blur(12px);
  box-shadow: var(--shadow-md);
}
.head-row {
  margin-bottom: 0.25rem;
}
h1 {
  margin: 0;
  font-size: 1.5rem;
}
.theme-toggle {
  font-size: 1rem;
  line-height: 1;
  padding: 0.4rem 0.55rem;
}
label {
  font-size: 0.8rem;
  font-weight: 600;
  margin-top: 0.9rem;
}
.small {
  font-size: 0.75rem;
}
.banner {
  border-radius: 10px;
  padding: 0.7rem 0.9rem;
  margin: 0.5rem 0;
}
.banner.kicked {
  background: color-mix(in srgb, var(--danger) 15%, transparent);
  border: 1px solid var(--danger);
}
.banner.invite {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.banner.invite code {
  font-size: 1rem;
  font-weight: 700;
}
.modalities {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
  margin-top: 0.35rem;
}
.modality {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
  padding: 0.9rem;
  text-align: left;
  border-radius: 12px;
}
.modality .emoji {
  font-size: 1.5rem;
}
.modality.selected {
  border-color: var(--primary);
  box-shadow: inset 0 0 0 1px var(--primary);
  background: color-mix(in srgb, var(--primary) 8%, var(--surface));
}
.submit {
  margin-top: 1.25rem;
  padding: 0.7rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}
.spinner {
  width: 15px;
  height: 15px;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  flex: none;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation-duration: 1.6s;
  }
}
.hint {
  font-size: 0.78rem;
  text-align: center;
  margin: 0.75rem 0 0;
}
</style>
