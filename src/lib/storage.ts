import { createEmptyData, parseBackup } from "@/lib/cards";
import { STORAGE_KEY, type AppData } from "@/lib/types";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

export type LoadResult = {
  data: AppData;
  problem: null | "corrupt";
};

export function loadAppData(storage: KeyValueStore): LoadResult {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) {
    const data = createEmptyData();
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return { data, problem: null };
  }

  try {
    return { data: parseBackup(raw), problem: null };
  } catch {
    return { data: { version: 1, disciplines: [] }, problem: "corrupt" };
  }
}

export function saveAppData(storage: KeyValueStore, data: AppData): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(data));
}
