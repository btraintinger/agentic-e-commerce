const MODEL_KEY = "chat-model";
const THINKING_KEY = "chat-thinking";

/** Thinking stays off until the user switches it on. */
export const DEFAULT_THINKING = false;

export function readSavedModelId(): string | null {
  try {
    return localStorage.getItem(MODEL_KEY);
  } catch {
    return null;
  }
}

export function saveModelId(id: string): void {
  try {
    localStorage.setItem(MODEL_KEY, id);
  } catch {
    // The choice is only a convenience; the chat works without it.
  }
}

export function readSavedThinking(): boolean {
  try {
    const saved = localStorage.getItem(THINKING_KEY);
    return saved === null ? DEFAULT_THINKING : saved === "true";
  } catch {
    return DEFAULT_THINKING;
  }
}

export function saveThinking(on: boolean): void {
  try {
    localStorage.setItem(THINKING_KEY, String(on));
  } catch {
    // The choice is only a convenience; the chat works without it.
  }
}
