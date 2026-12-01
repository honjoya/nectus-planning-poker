<script setup lang="ts">
import { computed, nextTick, ref, onUnmounted } from "vue";
import type { Mode, Role } from "../../shared/types";
import { useTheme } from "../lib/useTheme";
import { uuid } from "../lib/uuid";

const { theme, toggle: toggleTheme } = useTheme();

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
const isInvite = computed(() => !!props.inviteRoom && !props.ownsRoom);
const isRejoinOwner = computed(() => !!props.inviteRoom && !!props.ownsRoom);

// Modal para perguntar o nome do criador ao clicar em "Criar sala".
const showCreateModal = ref(false);
const createNameInputRef = ref<HTMLInputElement | null>(null);

function openCreateModal() {
  if (submitting.value) return;
  const saved = localStorage.getItem("agile:name") ?? "";
  if (!name.value.trim() && saved) name.value = saved;
  localError.value = null;
  showCreateModal.value = true;
  nextTick(() => {
    createNameInputRef.value?.focus();
    createNameInputRef.value?.select();
  });
}

function closeCreateModal() {
  if (submitting.value) return;
  showCreateModal.value = false;
}

// Feedback de carregamento/erro ao entrar/criar.
const submitting = ref(false);
const localError = ref<string | null>(null);
let submitTimer: ReturnType<typeof setTimeout> | undefined;

const submitLabel = computed(() =>
  isInvite.value
    ? "Entrar na sala"
    : isRejoinOwner.value
      ? "Reentrar na sala"
      : "Criar sala",
);
const submittingLabel = computed(() =>
  isInvite.value || isRejoinOwner.value ? "Entrando…" : "Criando sala…",
);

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
    showCreateModal.value = false;
    localError.value = "Não foi possível iniciar. Tente novamente.";
    return;
  }

  // Backstop: em caso de sucesso esta tela é desmontada (o App troca de view).
  // Se em ~9s ainda estivermos aqui, a conexão falhou/está lenta.
  clearTimeout(submitTimer);
  submitTimer = setTimeout(() => {
    submitting.value = false;
    showCreateModal.value = false;
    localError.value =
      "A conexão está demorando. Verifique sua internet e tente novamente.";
  }, 9000);
}

onUnmounted(() => clearTimeout(submitTimer));
</script>

<template>
  <div class="home">
    <div class="card panel">
      <div class="row spread head-row">
        <div class="brand">
          <span class="brand-logo" aria-hidden="true">♠</span>
          <div>
            <h1>Nectus Agile</h1>
            <span class="muted subtitle">Planning Poker &amp; Retrospectiva</span>
          </div>
        </div>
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
        <p class="lead muted">
          Bem-vindo de volta. Você é o <strong>facilitador</strong> desta sala.
        </p>
        <div class="banner invite">
          <span class="muted small">Sala</span>
          <code>{{ inviteRoom!.slice(0, 8) }}…</code>
        </div>

        <label for="rejoin-name">Seu nome</label>
        <input
          id="rejoin-name"
          v-model="name"
          maxlength="40"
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
        <p class="lead muted">Você foi convidado para participar de uma sala.</p>
        <div class="banner invite">
          <span class="muted small">Sala</span>
          <code>{{ inviteRoom!.slice(0, 8) }}…</code>
        </div>

        <label for="invite-name">Seu nome</label>
        <input
          id="invite-name"
          v-model="name"
          maxlength="40"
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
        <p class="lead muted">
          Crie uma sala em segundos e conduza a cerimônia em tempo real com seu time.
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
            <span class="mod-top">
              <span class="mod-icon" aria-hidden="true">♠</span>
              <span class="mod-check" aria-hidden="true">{{ mode === "poker" ? "✓" : "" }}</span>
            </span>
            <strong>Planning Poker</strong>
            <span class="muted small">Estimativa com cartas Fibonacci</span>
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
            <span class="mod-top">
              <span class="mod-icon" aria-hidden="true">↻</span>
              <span class="mod-check" aria-hidden="true">{{ mode === "retro" ? "✓" : "" }}</span>
            </span>
            <strong>Retrospectiva</strong>
            <span class="muted small">O que foi bem, melhorar e ações</span>
          </button>
        </div>

        <button
          class="primary submit"
          type="button"
          :disabled="submitting"
          @click="openCreateModal"
        >
          <span v-if="submitting" class="spinner" aria-hidden="true"></span>
          {{ submitting ? submittingLabel : submitLabel }}
        </button>
        <p class="muted hint">
          Ao criar, você recebe um link único para compartilhar com o time.
        </p>
      </template>
    </div>

    <footer class="home-footer">
      developed by <strong>Honjoya Tecnologia</strong>
    </footer>

    <!-- Modal: perguntar o nome do criador ao criar a sala -->
    <div
      v-if="showCreateModal"
      class="modal-overlay"
      @click.self="closeCreateModal"
    >
      <div
        class="card modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-name-title"
      >
        <div class="row spread">
          <h2 id="create-name-title">Qual é o seu nome?</h2>
          <button
            class="ghost"
            type="button"
            title="Fechar"
            aria-label="Fechar"
            :disabled="submitting"
            @click="closeCreateModal"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <p class="muted small">
          Informe seu nome como criador da sala de
          <strong>{{
            mode === "poker" ? "Planning Poker" : "Retrospectiva"
          }}</strong
          >.
        </p>
        <label for="creator-name-input">Seu nome</label>
        <input
          id="creator-name-input"
          ref="createNameInputRef"
          v-model="name"
          maxlength="40"
          placeholder="Digite seu nome"
          aria-label="Nome do criador da sala"
          autocomplete="name"
          @keyup.enter="submit"
          @keyup.esc="closeCreateModal"
        />
        <div class="row modal-actions">
          <button
            class="ghost"
            type="button"
            :disabled="submitting"
            @click="closeCreateModal"
          >
            Cancelar
          </button>
          <button
            class="primary"
            type="button"
            :disabled="!name.trim() || submitting"
            @click="submit"
          >
            <span v-if="submitting" class="spinner" aria-hidden="true"></span>
            {{ submitting ? submittingLabel : "Criar sala" }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.home {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.5rem;
  padding: 2rem 1rem;
  background:
    radial-gradient(
      900px 420px at 50% -8%,
      color-mix(in srgb, var(--acc-1) 14%, transparent),
      transparent 70%
    ),
    radial-gradient(
      700px 380px at 85% 105%,
      color-mix(in srgb, var(--acc-2) 10%, transparent),
      transparent 70%
    ),
    var(--bg);
}

.panel {
  width: 100%;
  max-width: 460px;
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-md);
}
.head-row {
  margin-bottom: 0.35rem;
  align-items: center;
}
.brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.brand-logo {
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--acc-grad);
  color: var(--card-back-text);
  font-size: 1.4rem;
  font-weight: 800;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--acc-1) 30%, transparent);
}
h1 {
  margin: 0;
  font-size: 1.35rem;
  line-height: 1.15;
}
.subtitle {
  font-size: 0.8rem;
  display: block;
  margin-top: 0.1rem;
}
.lead {
  margin: 0.35rem 0 0.25rem;
  font-size: 0.92rem;
  line-height: 1.5;
}
.theme-toggle {
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-size: 1.05rem;
  line-height: 1;
}
label {
  font-size: 0.8rem;
  font-weight: 600;
  margin-top: 0.9rem;
  color: var(--text);
}
.small {
  font-size: 0.78rem;
  line-height: 1.35;
}
.banner {
  border-radius: 10px;
  padding: 0.7rem 0.9rem;
  margin: 0.5rem 0;
  font-size: 0.88rem;
}
.banner.kicked {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
}
.banner.invite {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.banner.invite code {
  font-size: 0.95rem;
  font-weight: 700;
}
.modalities {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  margin-top: 0.45rem;
}
.modality {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 1rem;
  text-align: left;
  border-radius: 14px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.12s ease;
}
.modality:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
}
.mod-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.2rem;
}
.mod-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 1.15rem;
  font-weight: 800;
}
.mod-check {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  display: grid;
  place-items: center;
  font-size: 0.7rem;
  font-weight: 800;
  color: transparent;
}
.modality.selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary), var(--shadow-sm);
  background: color-mix(in srgb, var(--primary) 8%, var(--surface));
}
.modality.selected .mod-icon {
  background: var(--acc-grad);
  border-color: transparent;
  color: var(--card-back-text);
}
.modality.selected .mod-check {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--on-primary);
}
.submit {
  margin-top: 1.35rem;
  padding: 0.8rem 1.2rem;
  border-radius: 10px;
  font-weight: 600;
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
.home-footer {
  font-size: 0.78rem;
  color: var(--muted);
  text-align: center;
}
.home-footer strong {
  color: var(--text);
  font-weight: 600;
}
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 1rem;
  z-index: 50;
}
.modal {
  width: 100%;
  max-width: 400px;
  padding: 1.5rem;
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  box-shadow: var(--shadow-md);
}
.modal h2 {
  margin: 0;
  font-size: 1.15rem;
}
.modal p {
  margin: 0.1rem 0 0;
}
.modal-actions {
  justify-content: flex-end;
  margin-top: 1rem;
}
.modal-actions .primary {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}
@media (max-width: 420px) {
  .panel {
    padding: 1.4rem;
  }
  .modalities {
    grid-template-columns: 1fr;
  }
}
</style>
