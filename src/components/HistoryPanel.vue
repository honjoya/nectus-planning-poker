<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  deleteSession,
  listSessions,
  clearSessions,
  type SessionRecord,
} from "../lib/db";
import { exportPokerPDF, exportRetroPDF } from "../lib/pdf";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "close"): void }>();

const sessions = ref<SessionRecord[]>([]);

async function refresh() {
  sessions.value = await listSessions();
}
onMounted(refresh);
defineExpose({ refresh });

function fmt(ts: number) {
  return new Date(ts).toLocaleString("pt-BR");
}

function exportPdf(rec: SessionRecord) {
  if (rec.kind === "poker") exportPokerPDF(rec);
  else exportRetroPDF(rec);
}

async function remove(id: string) {
  await deleteSession(id);
  await refresh();
}

async function clearAll() {
  if (!confirm("Apagar todo o histórico local?")) return;
  await clearSessions();
  await refresh();
}
</script>

<template>
  <div v-if="open" class="overlay" @click.self="emit('close')">
    <div
      class="card drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Histórico local de sessões"
    >
      <div class="row spread head">
        <h2 id="history-title">Histórico local</h2>
        <div class="row">
          <button
            class="danger"
            type="button"
            v-if="sessions.length"
            @click="clearAll"
          >
            Limpar tudo
          </button>
          <button
            class="ghost"
            type="button"
            title="Fechar histórico"
            aria-label="Fechar histórico"
            @click="emit('close')"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      </div>
      <p class="muted small">
        Salvo neste navegador (IndexedDB). Não sai do seu dispositivo.
      </p>

      <p v-if="!sessions.length" class="muted empty">
        Nenhuma sessão salva ainda.
      </p>

      <ul>
        <li v-for="s in sessions" :key="s.id" class="item">
          <div class="row spread">
            <span class="pill">{{
              s.kind === "poker" ? "🃏 Poker" : "🔄 Retro"
            }}</span>
            <span class="muted small">{{ fmt(s.savedAt) }}</span>
          </div>
          <div class="title">
            <template v-if="s.kind === 'poker'">
              {{ s.story || `Sala ${s.roomId.slice(0, 6)}` }}
              <span class="muted small"
                >— média {{ s.average ?? "—" }}, {{ s.votes.length }} votos</span
              >
            </template>
            <template v-else>
              Sala {{ s.roomId }}
              <span class="muted small">— {{ s.cards.length }} itens</span>
            </template>
          </div>
          <div class="row actions">
            <button
              type="button"
              title="Exportar esta sessão em PDF"
              aria-label="Exportar esta sessão em PDF"
              @click="exportPdf(s)"
            >
              <span aria-hidden="true">📄</span> PDF
            </button>
            <button
              class="danger ghost"
              type="button"
              title="Excluir sessão do histórico"
              aria-label="Excluir sessão do histórico"
              @click="remove(s.id)"
            >
              Excluir
            </button>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  justify-content: flex-end;
  z-index: 50;
}
.drawer {
  width: min(440px, 100%);
  height: 100%;
  border-radius: 0;
  padding: 1.25rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.small {
  font-size: 0.78rem;
}
h2 {
  margin: 0;
  font-size: 1.2rem;
}
ul {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.item {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.7rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.title {
  font-weight: 600;
}
.actions {
  gap: 0.4rem;
}
.empty {
  text-align: center;
  padding: 2rem 0;
}
</style>
