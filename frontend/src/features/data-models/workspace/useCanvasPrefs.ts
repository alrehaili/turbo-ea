/** Minimap and focus mode of a designer canvas. The minimap choice is kept per browser, shared by every model kind. */
import { useState } from "react";
import { minimapShown } from "../catalog/catalogLayout";

const KEY = "turboea.dataModels.minimap";

function read(): boolean | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === "1" ? true : raw === "0" ? false : null;
  } catch {
    return null;
  }
}

export function useCanvasPrefs(elements: number, canvasWidth: number) {
  const [choice, setChoice] = useState(read);
  const [focusMode, setFocusMode] = useState(false);
  const setMinimap = (shown: boolean) => {
    setChoice(shown);
    try {
      localStorage.setItem(KEY, shown ? "1" : "0");
    } catch {
      // Private mode or a full store: the choice still holds for this visit.
    }
  };
  return { minimap: minimapShown(choice, elements, canvasWidth), setMinimap, focusMode, setFocusMode };
}
