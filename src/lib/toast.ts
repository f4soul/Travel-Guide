export interface ToastItem {
  id: string;
  message: string;
  duration?: number;
}

type ToastListener = (toasts: ToastItem[]) => void;
let currentToasts: ToastItem[] = [];
let activeTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<ToastListener>();

function notify() {
  const snapshot = [...currentToasts];
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener([...currentToasts]);
  return () => {
    listeners.delete(listener);
  };
}

export function removeToast(id: string): void {
  const next = currentToasts.filter((t) => t.id !== id);
  if (next.length === currentToasts.length) return;
  currentToasts = next;
  notify();
}

export const showToast = (message: string, duration = 2600): void => {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  const id = Math.random().toString(36).slice(2, 9);
  // Keep the latest toast active, cleanly replacing previous one
  currentToasts = [{ id, message, duration }];
  notify();

  activeTimer = setTimeout(() => {
    activeTimer = null;
    removeToast(id);
  }, duration);
};

export const copyToClipboard = (text: string, successMessage?: string): void => {
  let copied = false;

  // Try fallback first to ensure synchronous execution for iOS Safari
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    copied = document.execCommand('copy');
    document.body.removeChild(textarea);
  } catch (e) {
    console.warn('Fallback copy failed:', e);
  }

  if (copied) {
    showToast(successMessage || `Скопировано: ${text}`);
    return;
  }

  // If fallback failed, try modern API
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast(successMessage || `Скопировано: ${text}`);
      })
      .catch((e) => {
        console.warn('Clipboard API failed:', e);
        showToast('Не удалось скопировать текст');
      });
  } else {
    showToast('Не удалось скопировать текст');
  }
};
