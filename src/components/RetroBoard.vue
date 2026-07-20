<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import type {
  ClientMessage,
  RetroCard,
  RetroPhase,
  RoomState,
} from "../../shared/types";
import { saveSession, type RetroRecord } from "../lib/db";
import { exportRetroPDF } from "../lib/pdf";
import { nanoid } from "nanoid";

const props = defineProps<{
  state: RoomState;
  participantId: string;
  isFacilitator: boolean;
}>();
const emit = defineEmits<{
  (e: "send", msg: ClientMessage): void;
  (e: "saved"): void;
}>();

const retro = computed(() => props.state.retro);
const drafts = reactive<Record<string, string>>({});

const phases: { id: RetroPhase; label: string }[] = [
  { id: "brainstorm", label: "1 · Brainstorm" },
  { id: "voting", label: "2 · Votação" },
  { id: "discuss", label: "3 · Discussão" },
];

function cardsOf(colId: string) {
  const list = retro.value.cards.filter((c) => c.columnId === colId);
  if (retro.value.phase !== "brainstorm") {
    return [...list].sort((a, b) => b.votes.length - a.votes.length);
  }
  return list;
}

function addCard(colId: string) {
  const text = (drafts[colId] ?? "").trim();
  if (!text) return;
  emit("send", { type: "retro:addCard", columnId: colId, text });
  drafts[colId] = "";
}

function canDelete(authorId: string) {
  return authorId === props.participantId || props.isFacilitator;
}

// ---- Merge (mesclar itens) — facilitador, fora do brainstorm ----
const mergeSourceId = ref<string | null>(null);
const canMerge = computed(
  () => props.isFacilitator && retro.value.phase !== "brainstorm",
);
const mergeSource = computed<RetroCard | null>(
  () => retro.value.cards.find((c) => c.id === mergeSourceId.value) ?? null,
);

function startMerge(id: string) {
  mergeSourceId.value = mergeSourceId.value === id ? null : id;
}
function cancelMerge() {
  mergeSourceId.value = null;
}
function mergeInto(targetId: string) {
  const src = mergeSourceId.value;
  if (!src || src === targetId) return;
  emit("send", { type: "retro:mergeCard", sourceId: src, targetId });
  mergeSourceId.value = null;
}
/** o card é um alvo válido de merge? (mesma coluna, não é a origem) */
function isMergeTarget(card: RetroCard) {
  return (
    !!mergeSource.value &&
    card.id !== mergeSource.value.id &&
    card.columnId === mergeSource.value.columnId
  );
}
function mergedCount(card: RetroCard) {
  return card.merged?.length ?? 0;
}

async function saveAndExport() {
  const record: RetroRecord = {
    id: nanoid(),
    kind: "retro",
    roomId: props.state.roomId,
    savedAt: Date.now(),
    columns: retro.value.columns.map((c) => ({ ...c })),
    cards: retro.value.cards.map((c) => ({
      columnId: c.columnId,
      text: c.text,
      authorName: c.authorName,
      votes: c.votes.length,
      merged: (c.merged ?? []).map((m) => m.text),
    })),
  };
  await saveSession(record);
  exportRetroPDF(record);
  emit("saved");
}
</script>

<template>
  <div class="retro">
    <!-- Controles de fase -->
    <div class="card toolbar">
      <div class="row wrap phases" role="group" aria-label="Fase da retrospectiva">
        <button
          v-for="ph in phases"
          :key="ph.id"
          type="button"
          :class="{ primary: retro.phase === ph.id }"
          :disabled="!isFacilitator"
          :aria-pressed="retro.phase === ph.id"
          :title="`Ir para a fase ${ph.label}`"
          @click="emit('send', { type: 'retro:setPhase', phase: ph.id })"
        >
          {{ ph.label }}
        </button>
      </div>
      <div class="row wrap">
        <label
          v-if="isFacilitator"
          class="row hide-toggle"
          title="Ocultar cards dos outros durante o brainstorm"
        >
          <input
            type="checkbox"
            :checked="retro.hideCardsInBrainstorm"
            @change="
              emit('send', {
                type: 'retro:toggleHide',
                value: ($event.target as HTMLInputElement).checked,
              })
            "
          />
          Ocultar no brainstorm
        </label>
        <button
          v-if="isFacilitator"
          class="danger"
          type="button"
          title="Remover todos os itens do quadro"
          aria-label="Limpar quadro (remover todos os itens)"
          @click="emit('send', { type: 'retro:reset' })"
        >
          Limpar quadro
        </button>
        <button
          type="button"
          title="Salvar sessão e exportar PDF"
          aria-label="Salvar sessão e exportar PDF"
          @click="saveAndExport"
        >
          <span aria-hidden="true">📄</span> Salvar + Exportar PDF
        </button>
      </div>
    </div>

    <!-- Aviso do modo mesclar -->
    <div v-if="mergeSource" class="merge-bar card" role="status">
      <span>
        <span aria-hidden="true">⛓</span>
        Mesclando <strong>“{{ mergeSource.text }}”</strong> — escolha o item de
        destino na mesma coluna.
      </span>
      <button type="button" class="ghost" @click="cancelMerge">Cancelar</button>
    </div>

    <!-- Colunas -->
    <div class="columns">
      <section
        v-for="col in retro.columns"
        :key="col.id"
        class="card column"
        :aria-label="`Coluna ${col.title}, ${cardsOf(col.id).length} itens`"
      >
        <h2 class="col-head" :style="{ borderColor: col.color }">
          <span :style="{ color: col.color }" aria-hidden="true">●</span>
          {{ col.title }}
          <span class="pill" :aria-label="`${cardsOf(col.id).length} itens`">{{
            cardsOf(col.id).length
          }}</span>
        </h2>

        <div class="add">
          <textarea
            v-model="drafts[col.id]"
            rows="2"
            placeholder="Escreva um item…"
            :aria-label="`Novo item em ${col.title}`"
            @keydown.enter.exact.prevent="addCard(col.id)"
          ></textarea>
          <button
            class="primary"
            type="button"
            :aria-label="`Adicionar item em ${col.title}`"
            @click="addCard(col.id)"
          >
            Adicionar
          </button>
        </div>

        <ul class="cards">
          <li
            v-for="c in cardsOf(col.id)"
            :key="c.id"
            class="retro-card"
            :class="{
              'is-source': mergeSourceId === c.id,
              'is-target': isMergeTarget(c),
            }"
          >
            <p class="text">{{ c.text }}</p>

            <!-- Itens agrupados via merge -->
            <ul v-if="c.merged && c.merged.length" class="merged">
              <li v-for="(m, mi) in c.merged" :key="mi">{{ m.text }}</li>
            </ul>

            <div class="row spread meta">
              <span class="muted small">
                {{ c.authorName }}
                <span
                  v-if="mergedCount(c)"
                  class="pill group-pill"
                  :title="`${mergedCount(c) + 1} itens agrupados`"
                  >⛓ {{ mergedCount(c) + 1 }}</span
                >
              </span>
              <span class="row actions">
                <!-- Alvo do merge -->
                <button
                  v-if="isMergeTarget(c)"
                  class="merge-target"
                  type="button"
                  :aria-label="`Mesclar item selecionado em: ${c.text}`"
                  @click="mergeInto(c.id)"
                >
                  ⤵ Mesclar aqui
                </button>

                <template v-else>
                  <button
                    class="ghost vote"
                    type="button"
                    :class="{ voted: c.votes.includes(participantId) }"
                    :disabled="retro.phase === 'brainstorm'"
                    :title="
                      c.votes.includes(participantId)
                        ? 'Remover seu voto'
                        : 'Votar neste item'
                    "
                    :aria-label="`${c.votes.length} votos. ${c.votes.includes(participantId) ? 'Remover seu voto' : 'Votar neste item'}`"
                    :aria-pressed="c.votes.includes(participantId)"
                    @click="emit('send', { type: 'retro:voteCard', id: c.id })"
                  >
                    <span aria-hidden="true">👍</span> {{ c.votes.length }}
                  </button>
                  <button
                    v-if="canMerge"
                    class="ghost merge-btn"
                    type="button"
                    :class="{ active: mergeSourceId === c.id }"
                    :title="
                      mergeSourceId === c.id
                        ? 'Cancelar mesclagem'
                        : 'Mesclar este item em outro'
                    "
                    :aria-label="
                      mergeSourceId === c.id
                        ? 'Cancelar mesclagem'
                        : 'Mesclar este item em outro'
                    "
                    :aria-pressed="mergeSourceId === c.id"
                    @click="startMerge(c.id)"
                  >
                    <span aria-hidden="true">⛓</span>
                  </button>
                  <button
                    v-if="canDelete(c.authorId)"
                    class="ghost del"
                    type="button"
                    title="Excluir item"
                    aria-label="Excluir item"
                    @click="emit('send', { type: 'retro:deleteCard', id: c.id })"
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                </template>
              </span>
            </div>
          </li>
          <li v-if="!cardsOf(col.id).length" class="muted small empty">
            Sem itens ainda.
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.retro {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.small {
  font-size: 0.78rem;
}
.toolbar {
  padding: 0.75rem 1rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: space-between;
  align-items: center;
}
.hide-toggle {
  gap: 0.4rem;
  font-size: 0.85rem;
}
.hide-toggle input {
  width: auto;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 1rem;
  align-items: start;
}
.column {
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.col-head {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding-bottom: 0.5rem;
  border-bottom: 2px solid;
}
.col-head .pill {
  margin-left: auto;
}
.add {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.cards {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.retro-card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.6rem 0.7rem;
}
.text {
  margin: 0 0 0.4rem;
  white-space: pre-wrap;
  word-break: break-word;
}
.meta {
  gap: 0.4rem;
}
.actions {
  gap: 0.15rem;
}
.vote.voted {
  color: var(--primary);
  font-weight: 700;
}
.del {
  color: var(--danger);
}
.empty {
  text-align: center;
  padding: 0.5rem 0;
}

/* ---- Merge ---- */
.merged {
  list-style: none;
  margin: 0 0 0.4rem;
  padding: 0.3rem 0 0.1rem 0.6rem;
  border-left: 2px solid var(--border-strong);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.merged li {
  font-size: 0.85rem;
  color: var(--muted);
  white-space: pre-wrap;
  word-break: break-word;
}
.merged li::before {
  content: "↳ ";
  opacity: 0.6;
}
.group-pill {
  margin-left: 0.35rem;
}
.merge-btn.active {
  color: var(--acc-1, var(--primary));
  background: var(--surface-hover);
}
.retro-card.is-source {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}
.retro-card.is-target {
  border-style: dashed;
  border-color: var(--primary);
}
.merge-target {
  border: none;
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 600;
  font-size: 0.8rem;
  padding: 0.3rem 0.6rem;
  border-radius: 8px;
}
.merge-target:hover {
  background: var(--primary-hover);
}
.merge-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0.9rem;
  border: 1px solid var(--primary);
  background: color-mix(in srgb, var(--primary) 8%, var(--surface));
}
</style>
