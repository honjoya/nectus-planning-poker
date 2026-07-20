import { ref } from "vue";

export type Theme = "light" | "dark";
const STORAGE_KEY = "agile:theme";

function initial(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

const theme = ref<Theme>(initial());

function apply(t: Theme) {
  document.documentElement.dataset.theme = t;
}
apply(theme.value);

/** Alterna entre tema claro e escuro e persiste a escolha. */
export function useTheme() {
  function toggle() {
    theme.value = theme.value === "dark" ? "light" : "dark";
    localStorage.setItem(STORAGE_KEY, theme.value);
    apply(theme.value);
  }
  return { theme, toggle };
}
