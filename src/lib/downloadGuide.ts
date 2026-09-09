import { showToast } from './toast';
import { vibrate } from './haptics';

/**
 * Downloads guide markdown content as a .md file directly to the user's device.
 */
export function downloadMarkdownGuide(content: string, rawTitle?: string, tripCode?: string): boolean {
  if (!content) {
    showToast('Содержимое путеводителя пусто');
    return false;
  }

  try {
    // Generate a clean filename based on title or tripCode
    let cleanName = (rawTitle || '').replace(/[\\/*?:"<>|#]/g, '').trim();
    if (!cleanName) {
      cleanName = tripCode ? `guide-${tripCode}` : 'guide';
    }

    const fileName = cleanName.endsWith('.md') ? cleanName : `${cleanName}.md`;

    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Clean up blob URL after a short delay
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

    vibrate(15);
    showToast(`Файл "${fileName}" сохранён на устройство`);
    return true;
  } catch (err) {
    console.error('Failed to download markdown guide:', err);
    showToast('Не удалось скачать файл на устройство');
    return false;
  }
}
