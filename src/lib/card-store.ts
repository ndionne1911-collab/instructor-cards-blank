import { createEmptyData, parseBackup } from "@/lib/cards";
import { saveAppData } from "@/lib/storage";
import { STORAGE_KEY, THEME_KEY, type AppData } from "@/lib/types";

type Listener = () => void;
type ThemeName = "light" | "dark";

const cardListeners = new Set<Listener>();
const themeListeners = new Set<Listener>();

let memoryRaw: string | null = null;
let themeOverride: ThemeName | null = null;

function emit(listeners: Set<Listener>) {
  for (const listener of listeners) listener();
}

export function subscribeCards(listener: Listener) {
  cardListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    cardListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function readCardsRaw(): string {
  if (memoryRaw !== null) return memoryRaw;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) return raw;
    const seeded = JSON.stringify(createEmptyData());
    localStorage.setItem(STORAGE_KEY, seeded);
    return seeded;
  } catch {
    memoryRaw = JSON.stringify(createEmptyData());
    return memoryRaw;
  }
}

export function readCards(): { data: AppData; problem: null | "corrupt" } {
  try {
    return { data: parseBackup(readCardsRaw()), problem: null };
  } catch {
    return { data: { version: 1, disciplines: [] }, problem: "corrupt" };
  }
}

export function writeCards(data: AppData): { ok: true } | { ok: false; message: string } {
  const serialized = JSON.stringify(data);
  try {
    saveAppData(localStorage, data);
    memoryRaw = null;
    emit(cardListeners);
    return { ok: true };
  } catch {
    memoryRaw = serialized;
    emit(cardListeners);
    return {
      ok: false,
      message: "Could not save on this device. Free some space in the browser and try again.",
    };
  }
}

export function subscribeTheme(listener: Listener) {
  themeListeners.add(listener);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onMedia = () => {
    if (!themeOverride) listener();
  };
  media.addEventListener("change", onMedia);
  return () => {
    themeListeners.delete(listener);
    media.removeEventListener("change", onMedia);
  };
}

export function readTheme(): ThemeName {
  if (themeOverride) return themeOverride;
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function writeTheme(theme: ThemeName) {
  themeOverride = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice still applies for this tab.
  }
  emit(themeListeners);
}
