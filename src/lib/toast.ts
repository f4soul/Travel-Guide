export const showToast = (message: string) => {
  const existingToasts = document.querySelectorAll('.app-toast');
  existingToasts.forEach((t) => t.remove());

  const el = document.createElement('div');
  el.textContent = message;
  el.className = 'toast app-toast';
  document.body.appendChild(el);

  // Force reflow for smooth transition
  void el.offsetWidth;
  el.classList.add('show');

  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => {
      el.remove();
    }, 300);
  }, 2200);
};

export const copyToClipboard = (text: string, successMessage?: string) => {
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
    showToast(successMessage || ('Скопировано: ' + text));
    return;
  }

  // If fallback failed, try modern API
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(successMessage || ('Скопировано: ' + text));
    }).catch(e => {
      console.warn('Clipboard API failed:', e);
      showToast('Не удалось скопировать текст');
    });
  } else {
    showToast('Не удалось скопировать текст');
  }
};
