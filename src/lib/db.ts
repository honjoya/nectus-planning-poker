import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { PokerCard, RetroCard, RetroColumn } from "../../shared/types";

// ---------------------------------------------------------------------------
// Registros salvos localmente (por navegador) via IndexedDB.
// ---------------------------------------------------------------------------
export interface PokerRecord {
  id: string;
  kind: "poker";
  roomId: string;
  story?: string;
  savedAt: number;
  votes: { name: string; value: PokerCard }[];
  average: number | null;
  consensus: boolean;
}

export interface RetroRecord {
  id: string;
  kind: "retro";
  roomId: string;
  savedAt: number;
  columns: RetroColumn[];
  cards: (Pick<RetroCard, "columnId" | "text" | "authorName"> & {
    votes: number;
    merged?: string[];
  })[];
}

export type SessionRecord = PokerRecord | RetroRecord;

interface AgileDB extends DBSchema {
  sessions: {
    key: string;
    value: SessionRecord;
    indexes: { "by-savedAt": number };
  };
}

let dbp: Promise<IDBPDatabase<AgileDB>> | null = null;

function db() {
  if (!dbp) {
    dbp = openDB<AgileDB>("agile-ceremonies", 1, {
      upgrade(database) {
        const store = database.createObjectStore("sessions", { keyPath: "id" });
        store.createIndex("by-savedAt", "savedAt");
      },
    });
  }
  return dbp;
}

export async function saveSession(record: SessionRecord) {
  await (await db()).put("sessions", record);
}

export async function listSessions(): Promise<SessionRecord[]> {
  const all = await (await db()).getAllFromIndex("sessions", "by-savedAt");
  return all.reverse(); // mais recentes primeiro
}

export async function deleteSession(id: string) {
  await (await db()).delete("sessions", id);
}

export async function clearSessions() {
  await (await db()).clear("sessions");
}
