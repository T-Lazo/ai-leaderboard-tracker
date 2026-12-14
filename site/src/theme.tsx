import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type Theme = "dark" | "light";

export interface RippleOrigin {
  x: number;
  y: number;
}

const KEY = "arena.theme";
const THEME_COLORS: Record<Theme, string> = {
  dark: "#0F1016",
  light: "#F5F1E8",
};

interface ThemeContextValue {
  theme: Theme;
  toggle: (origin?: RippleOrigin) => void;
}

const ThemeContext = createContext<ThemeContextValue>({ theme: "dark", toggle: () => {} });

export function resolveTheme(saved: string | null, prefersLight: boolean): Theme {
  if (saved === "light" || saved === "dark") return saved;
  return prefersLight ? "light" : "dark";
}

function applyThemeDom(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[theme];
}

function initial(): Theme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // storage blocked (private mode): fall back to system setting
  }
  const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)").matches ?? false;
  return resolveTheme(saved, prefersLight);
}

/** Dark (night) or light (day) theme: starts from saved choice or system preference, remembered locally. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;

  useEffect(() => {
    applyThemeDom(theme);
  }, [theme]);

  const toggle = useCallback((origin?: RippleOrigin) => {
    const next: Theme = themeRef.current === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // not remembered; still applies for this visit
    }

    const reduced =
      document.documentElement.dataset.motion === "off" ||
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

    if (reduced || !origin || typeof document.startViewTransition !== "function") {
      applyThemeDom(next);
      setTheme(next);
      return;
    }

    const { x, y } = origin;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    const transition = document.startViewTransition(() => {
      applyThemeDom(next);
      flushSync(() => setTheme(next));
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
          },
          {
            duration: 540,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {
        // transition skipped or aborted; theme is already applied
      });
  }, []);

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
