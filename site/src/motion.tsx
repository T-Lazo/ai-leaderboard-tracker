import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

const KEY = "arena.motion";

interface Motion {
  reduce: boolean;
  toggle: () => void;
}

const MotionContext = createContext<Motion>({ reduce: true, toggle: () => {} });

function initial(): boolean {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "off") return true;
    if (saved === "on") return false;
  } catch {
    // storage blocked (private mode): fall back to the system setting
  }
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Motion on or off: starts from the system's reduced-motion setting; the visitor's choice is remembered. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(initial);

  useEffect(() => {
    document.documentElement.dataset.motion = reduce ? "off" : "on";
  }, [reduce]);

  const toggle = useCallback(() => {
    setReduce((was) => {
      try {
        localStorage.setItem(KEY, was ? "on" : "off");
      } catch {
        // not remembered; still applies for this visit
      }
      return !was;
    });
  }, []);

  return <MotionContext.Provider value={{ reduce, toggle }}>{children}</MotionContext.Provider>;
}

export const useMotion = () => useContext(MotionContext);
