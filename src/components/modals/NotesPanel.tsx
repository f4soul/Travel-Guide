import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore, Note, Attachment, isItemOwner } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useAppStore } from '../../store/useAppStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { vibrate } from '../../lib/haptics';
import { Trash2, Pencil, ChevronRight, MessageSquare, Paperclip, Loader2, X, MapPin, Map as MapIcon, AlertTriangle, Link2, Maximize2, Minimize2 } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { scrollToAndHighlight, escapeAttrValue } from '../../lib/scroll';
import { groupNotesByResolvedSection, resolveNoteSection, normalizeTitle, formatCategoryLabel } from '../../lib/sectionMatcher';
import { ReassignSectionModal } from './ReassignSectionModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ImageLightbox } from '../common/ImageLightbox';
import { TravelerAvatar } from '../common/TravelerAvatar';
import { composerTrayItem, noteMessageItem, popoverBottom, statusFlip } from '../../lib/motionPresets';
import { auth } from '../../lib/firebase';
import { resolveUserPhotoUrl } from '../../lib/authSync';
import { sanitizeDisplayName } from '../../lib/nameGuard';
import { PanelEmptyState } from '../ui/PanelEmptyState';

const ruPluralRules = new Intl.PluralRules('ru-RU');

function pluralizeRu(n: number, one: string, few: string, many: string): string {
  const rule = ruPluralRules.select(n);
  switch (rule) {
    case 'one': return `${n} ${one}`;
    case 'few': return `${n} ${few}`;
    default: return `${n} ${many}`;
  }
}

const formatNoteTime = (timestamp: number) => {
  if (!timestamp) return '';
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${pluralizeRu(minutes, 'минуту', 'минуты', 'минут')} назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${pluralizeRu(hours, 'час', 'часа', 'часов')} назад`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'вчера';
  if (days < 30) return `${pluralizeRu(days, 'день', 'дня', 'дней')} назад`;
  return new Date(timestamp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
};

export const NotesPanel = () => {
  const { notes, addNote, updateNote, deleteNote, uploadFileChunked, getFileData } = useDataStore();
  const activeNoteSection = useUiStore((s) => s.activeNoteSection);
  const openNoteThread = useUiStore((s) => s.openNoteThread);
  const closePanel = useUiStore((s) => s.closePanel);
  const pendingNoteLocation = useUiStore((s) => s.pendingNoteLocation);
  const setPendingNoteLocation = useUiStore((s) => s.setPendingNoteLocation);
  const setIsSelectingLocation = useUiStore((s) => s.setIsSelectingLocation);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const headers = useUiStore((s) => s.headers);
  const sortOrder = useUiStore((s) => s.notesSortOrder);
  const setNotesSectionsCount = useUiStore((s) => s.setNotesSectionsCount);
  const notesNavDirection = useUiStore((s) => s.notesNavDirection);
  const { userUid, linkedUids, userName, userPhotoUrl, userAvatarPreset } = useAppStore();
  const effectiveUserPhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);
  const isDesktop = useIsDesktop();

  const prevActiveSectionRef = useRef(activeNoteSection);
  useEffect(() => {
    if (activeNoteSection) {
      prevActiveSectionRef.current = activeNoteSection;
    }
  }, [activeNoteSection]);

  const displaySection = activeNoteSection || prevActiveSectionRef.current;

  const [inputText, setInputText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isInputExpanded, setIsInputExpanded] = useState(false);
  const [isAnimatingExpand, setIsAnimatingExpand] = useState(false);
  const [expandedTextareaHeight, setExpandedTextareaHeight] = useState<number>(280);
  const expandAnimTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const threadRootRef = useRef<HTMLDivElement>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);
  const composerBoxRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollTrackRef = useRef<HTMLDivElement>(null);
  const isDraggingScrollbarRef = useRef(false);
  const [taScroll, setTaScroll] = useState({ top: 0, height: 0, client: 0 });

  const syncTextareaScroll = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    const top = el.scrollTop;
    const height = el.scrollHeight;
    const client = el.clientHeight;
    setTaScroll((prev) =>
      prev.top === top && prev.height === height && prev.client === client
        ? prev
        : { top, height, client }
    );
  }, []);

  const triggerExpandTransition = useCallback((nextExpanded: boolean | ((prev: boolean) => boolean)) => {
    if (expandAnimTimeoutRef.current) {
      clearTimeout(expandAnimTimeoutRef.current);
    }
    setIsAnimatingExpand(true);
    setIsInputExpanded(nextExpanded);
    expandAnimTimeoutRef.current = setTimeout(() => {
      setIsAnimatingExpand(false);
      syncTextareaScroll();
    }, 320);
  }, [syncTextareaScroll]);

  useEffect(() => {
    return () => {
      if (expandAnimTimeoutRef.current) {
        clearTimeout(expandAnimTimeoutRef.current);
      }
    };
  }, []);

  // Attachments State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingAttachments, setPendingAttachments] = useState<{file: File, uploading: boolean, result?: Attachment, previewUrl?: string}[]>([]);

  // Clear form state when closing thread (matching legacy behavior)
  useEffect(() => {
    if (!activeNoteSection) {
      const timer = setTimeout(() => {
        setInputText('');
        setPendingAttachments([]);
        setEditingId(null);
        setIsInputExpanded(false);
        setIsAnimatingExpand(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [activeNoteSection]);

  // Handle escape key to collapse expanded input
  useEffect(() => {
    if (!isInputExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        triggerExpandTransition(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isInputExpanded, triggerExpandTransition]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);
  const [reassignTarget, setReassignTarget] = useState<{ notes: Note[]; title: string } | null>(null);
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number, name?: string} | null>(null);
  useEffect(() => {
    if (pendingNoteLocation) {
      setCurrentLocation(pendingNoteLocation);
      setPendingNoteLocation(null);
    }
  }, [pendingNoteLocation, setPendingNoteLocation]);
  const { locate: fetchLocation, isLocating: isFetchingLocation } = useGeolocation();

  // Точный расчёт целевой высоты поля ввода для плавного split-view расширения (cubic-bezier(0.16, 1, 0.3, 1))
  // и мгновенной адаптации к виртуальной клавиатуре iOS/Android
  const updateExpandedHeight = useCallback(() => {
    const rootEl = threadRootRef.current;
    const formEl = composerFormRef.current;
    const boxEl = composerBoxRef.current || textareaRef.current;
    if (!rootEl || !formEl || !boxEl) return;
    const rootHeight = rootEl.clientHeight;
    const formChromeHeight = Math.max(0, formEl.offsetHeight - boxEl.offsetHeight);
    const nextHeight = Math.max(120, rootHeight - formChromeHeight);
    setExpandedTextareaHeight((prev) => (Math.abs(prev - nextHeight) > 1 ? nextHeight : prev));
  }, []);

  useLayoutEffect(() => {
    if (!activeNoteSection) return;
    updateExpandedHeight();
    syncTextareaScroll();
    const rootEl = threadRootRef.current;
    const formEl = composerFormRef.current;
    const taEl = textareaRef.current;
    if (!rootEl) return;
    const ro = new ResizeObserver(() => {
      updateExpandedHeight();
      syncTextareaScroll();
    });
    ro.observe(rootEl);
    if (formEl) ro.observe(formEl);
    if (taEl) ro.observe(taEl);

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const onVvResize = () => {
      updateExpandedHeight();
      syncTextareaScroll();
    };
    if (vv) {
      vv.addEventListener('resize', onVvResize);
    }

    return () => {
      ro.disconnect();
      if (vv) {
        vv.removeEventListener('resize', onVvResize);
      }
    };
  }, [
    activeNoteSection,
    isInputExpanded,
    editingId,
    pendingAttachments.length,
    currentLocation,
    updateExpandedHeight,
    syncTextareaScroll,
  ]);

  useLayoutEffect(() => {
    syncTextareaScroll();
  }, [inputText, isInputExpanded, expandedTextareaHeight, syncTextareaScroll]);
  const [showLocationMenu, setShowLocationMenu] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const readyAttachments = pendingAttachments.filter(a => !a.uploading && a.result).map(a => a.result!);
    
    if ((!inputText.trim() && readyAttachments.length === 0 && !currentLocation) || !activeNoteSection) return;
    if (pendingAttachments.some(a => a.uploading)) return;

    const textToSubmit = inputText;
    const attachmentsToSubmit = readyAttachments;
    const locationToSubmit = currentLocation;
    const currentEditId = editingId;

    // Instantly reset UI inputs for immediate responsiveness
    setInputText('');
    setPendingAttachments([]);
    setCurrentLocation(null);
    setIsInputExpanded(false);
    if (currentEditId) {
      setEditingId(null);
    }

    try {
      if (currentEditId) {
        await updateNote(currentEditId, textToSubmit, attachmentsToSubmit);
        vibrate(10);
      } else {
        await addNote(
          activeNoteSection.id, 
          activeNoteSection.title, 
          textToSubmit, 
          attachmentsToSubmit, 
          locationToSubmit,
          activeNoteSection.parentTitle
        );
        vibrate(10);
      }
    } catch (err) {
      console.warn("Failed to submit note", err);
      showToast("Не удалось сохранить заметку");
      setInputText(textToSubmit);
      if (currentEditId) {
        setEditingId(currentEditId);
        setIsInputExpanded(true);
      }
      if (locationToSubmit) setCurrentLocation(locationToSubmit);
    }
  };

  const handleEdit = (note: Note) => {
    setEditingId(note.id);
    setInputText(note.text || '');
    if ((note.text || '').length > 150) {
      setIsInputExpanded(true);
    }
    if (note.attachments) {
      setPendingAttachments(note.attachments.map(att => ({
        file: new File([], att.name, { type: att.type }),
        uploading: false,
        result: att,
        previewUrl: att.type.startsWith('image/') ? (att.thumbnail || att.fileId) : undefined
      })));
    } else {
      setPendingAttachments([]);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setInputText('');
    setPendingAttachments([]);
    setShowLocationMenu(false);
    setIsInputExpanded(false);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    
    const files = Array.from(e.target.files);
    e.target.value = '';
    
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        showToast(`Файл ${file.name} слишком большой (макс 10MB)`);
        continue;
      }
      
      let previewUrl: string | undefined;
      if (file.type.startsWith('image/')) {
        previewUrl = URL.createObjectURL(file);
      }

      const newAtt = { file, uploading: true, previewUrl };
      setPendingAttachments(prev => [...prev, newAtt]);
      
      try {
        const result = await uploadFileChunked(file);
        setPendingAttachments(prev => prev.map(p => 
          p.file === file ? { ...p, uploading: false, result } : p
        ));
      } catch (err) {
        console.warn("Upload failed", err);
        setPendingAttachments(prev => prev.filter(p => p.file !== file));
        showToast(`Ошибка загрузки ${file.name}`);
      }
    }
  };
  
  const removePendingAttachment = (index: number) => {
    setPendingAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleAttachLocation = async () => {
    try {
      const result = await fetchLocation(true);
      setCurrentLocation({
        lat: result.lat,
        lng: result.lng,
        name: result.name || "Моя геопозиция"
      });
      showToast('Координаты прикреплены');
    } catch (error) {
      console.warn('Error getting location', error);
      showToast('Не удалось получить координаты. Проверьте разрешения.');
    }
  };
  
  const handleViewAttachment = async (att: Attachment) => {
    const base64 = await getFileData(att.fileId);
    if (!base64) {
      showToast('Не удалось загрузить файл');
      return;
    }
    if (att.type.startsWith('image/')) {
      setLightboxImage(base64);
    } else {
      try {
        const byteString = atob(base64.split(',')[1]);
        const mimeString = base64.split(',')[0].split(':')[1].split(';')[0];
        const ab = new ArrayBuffer(byteString.length);
        const ia = new Uint8Array(ab);
        for (let i = 0; i < byteString.length; i++) {
          ia[i] = byteString.charCodeAt(i);
        }
        const blob = new Blob([ab], { type: mimeString });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = att.name;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      } catch (err) {
        console.warn(err);
        showToast('Ошибка при открытии файла');
      }
    }
  };

  const handleNavigateToSection = (sectionId: string) => {
    if (!isDesktop) {
      closePanel();
      setTimeout(() => {
        scrollToAndHighlight(sectionId, 100);
      }, 250);
    } else {
      scrollToAndHighlight(sectionId, 100);
    }
  };

  // Persistent synchronous cache for section snippets to prevent re-renders & layout shifts
  const snippetCacheRef = useRef<Map<string, string>>(new Map());

  // Clear cache if guide headers change
  useEffect(() => {
    snippetCacheRef.current.clear();
  }, [headers]);

  // Extract guide text snippet for a given section synchronously
  const getSectionSnippet = useCallback((sectionId: string, title?: string): string => {
    const cacheKey = `${sectionId}::${title || ''}`;
    if (snippetCacheRef.current.has(cacheKey)) {
      return snippetCacheRef.current.get(cacheKey)!;
    }
    if (typeof document === 'undefined') return '';
    let el: HTMLElement | null = null;
    const escapedId = escapeAttrValue(sectionId);
    try {
      el = document.getElementById(sectionId) 
        || (document.querySelector(`[data-flat-id="${escapedId}"]`) as HTMLElement | null)
        || (document.querySelector(`[data-legacy-id="${escapedId}"]`) as HTMLElement | null)
        || (title ? (document.querySelector(`[data-title="${escapeAttrValue(title)}"]`) as HTMLElement | null) : null);
    } catch {
      el = document.getElementById(sectionId);
    }
    if (!el) return '';

    let curr = el.nextElementSibling;
    let fallbackTableSnippet = '';

    while (curr) {
      if (['H1', 'H2', 'H3', 'H4'].includes(curr.tagName)) {
        break;
      }

      // 1. Prefer prose elements (paragraph, blockquote, or list item) for authentic editorial quotes
      const isParagraphOrQuote = ['P', 'BLOCKQUOTE', 'LI'].includes(curr.tagName);
      const proseEl = isParagraphOrQuote ? curr : curr.querySelector('p, blockquote, li');

      if (proseEl) {
        const clone = proseEl.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.header-actions, button, svg, .cn-copy, [data-panel-trigger]').forEach((n) => n.remove());
        const text = clone.textContent?.trim();
        if (text && text.length > 5) {
          const clean = text.replace(/\s+/g, ' ');
          const snippet = clean.length > 130 ? clean.slice(0, 127) + '…' : clean;
          snippetCacheRef.current.set(cacheKey, snippet);
          return snippet;
        }
      }

      // 2. If no prose found yet, check for a table and format cells cleanly with separators
      const table = curr.tagName === 'TABLE' ? (curr as HTMLTableElement) : curr.querySelector('table');
      if (table && !fallbackTableSnippet) {
        // Find first content data row
        const dataRow = table.querySelector('tbody tr') || table.querySelectorAll('tr')[1] || table.querySelector('tr');
        if (dataRow) {
          const cells = Array.from(dataRow.querySelectorAll('th, td'))
            .map((c) => c.textContent?.trim())
            .filter((c): c is string => Boolean(c && c.length > 0));

          if (cells.length > 0) {
            const rowText = cells.join(' · ').replace(/\s+/g, ' ');
            fallbackTableSnippet = rowText.length > 130 ? rowText.slice(0, 127) + '…' : rowText;
          }
        }
      }

      curr = curr.nextElementSibling;
    }

    if (fallbackTableSnippet) {
      snippetCacheRef.current.set(cacheKey, fallbackTableSnippet);
      return fallbackTableSnippet;
    }

    snippetCacheRef.current.set(cacheKey, '');
    return '';
  }, []);

  // Resiliently grouped notes using sectionMatcher
  const resolvedSections = useMemo(() => {
    return groupNotesByResolvedSection(notes, headers);
  }, [notes, headers]);

  const sections = useMemo(() => {
    return [...resolvedSections].sort((a, b) => {
      if (sortOrder === 'guide') {
        if (a.isOrphan !== b.isOrphan) {
          return a.isOrphan ? 1 : -1;
        }
        if (a.headerIndex !== b.headerIndex) return a.headerIndex - b.headerIndex;
        return b.latestTime - a.latestTime;
      }
      return b.latestTime - a.latestTime;
    });
  }, [resolvedSections, sortOrder]);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const chipsScrollRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const categories = useMemo(() => {
    const map = new Map<string, { 
      id: string; 
      name: string; 
      fullName: string; 
      count: number; 
      sectionsCount: number; 
      order: number 
    }>();
    let totalNotesCount = 0;

    sections.forEach((sec) => {
      totalNotesCount += sec.count;
      const rawCat = sec.category || 'Вне гида';
      const cleanName = formatCategoryLabel(rawCat);
      const existing = map.get(rawCat);
      if (!existing) {
        const headerIdx = headers.findIndex((h) => normalizeTitle(h.title) === normalizeTitle(rawCat));
        map.set(rawCat, {
          id: rawCat,
          name: cleanName,
          fullName: rawCat,
          count: sec.count,
          sectionsCount: 1,
          order: headerIdx !== -1 ? headerIdx : 9999,
        });
      } else {
        existing.count += sec.count;
        existing.sectionsCount += 1;
      }
    });

    const sorted = Array.from(map.values()).sort((a, b) => {
      if (a.name === 'Вне гида') return 1;
      if (b.name === 'Вне гида') return -1;
      if (a.order !== b.order) return a.order - b.order;
      return b.count - a.count;
    });

    return [
      {
        id: 'all',
        name: 'Все',
        fullName: 'Все разделы',
        count: totalNotesCount,
        sectionsCount: sections.length,
      },
      ...sorted,
    ];
  }, [sections, headers]);

  // If active filter is no longer in categories (e.g. notes deleted), reset to 'all'
  useEffect(() => {
    if (selectedCategory !== 'all' && !categories.some((c) => c.id === selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [categories, selectedCategory]);

  const filteredSections = useMemo(() => {
    if (selectedCategory === 'all') return sections;
    return sections.filter((s) => s.category === selectedCategory);
  }, [sections, selectedCategory]);

  useEffect(() => {
    setNotesSectionsCount(filteredSections.length);
  }, [filteredSections.length, setNotesSectionsCount]);

  // Enable mouse wheel horizontal scrolling on PC
  useEffect(() => {
    const el = chipsScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      // If user scrolls vertical mouse wheel over horizontal chips
      if (e.deltaY !== 0 && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        const canScroll = el.scrollWidth > el.clientWidth;
        if (canScroll) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [categories]);

  const handleSelectCategory = (catId: string) => {
    if (selectedCategory === catId) return;
    vibrate(8);
    setSelectedCategory(catId);
    const container = chipsScrollRef.current;
    if (!container) return;
    if (catId === 'all') {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    const btn = chipRefs.current[catId];
    if (btn) {
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      // Only gently scroll if the chip is actually clipped by the visible edges
      const isClippedLeft = bRect.left < cRect.left + 24;
      const isClippedRight = bRect.right > cRect.right - 24;
      if (isClippedLeft) {
        container.scrollTo({
          left: Math.max(0, container.scrollLeft + (bRect.left - cRect.left) - 24),
          behavior: 'smooth',
        });
      } else if (isClippedRight) {
        container.scrollTo({
          left: container.scrollLeft + (bRect.right - cRect.right) + 24,
          behavior: 'smooth',
        });
      }
    }
  };

  const threadResolution = useMemo(() => {
    if (!displaySection) return null;
    return resolveNoteSection({ 
      sectionId: displaySection.id, 
      title: displaySection.title, 
      parentTitle: displaySection.parentTitle 
    }, headers);
  }, [displaySection, headers]);

  const sectionNotes = useMemo(() => {
    if (!displaySection) return [];
    return notes
      .filter((n) => {
        const res = resolveNoteSection(n, headers);
        if (res.resolvedId === displaySection.id) return true;
        if (displaySection.flatId && res.resolvedId === displaySection.flatId) return true;
        if (n.sectionId === displaySection.id) return true;
        if (
          displaySection.legacyId &&
          n.sectionId === displaySection.legacyId &&
          normalizeTitle(n.title) === normalizeTitle(displaySection.title)
        ) {
          return true;
        }
        if (n.title && normalizeTitle(n.title) === normalizeTitle(displaySection.title)) {
          if (n.parentTitle && displaySection.parentTitle) {
            return normalizeTitle(n.parentTitle) === normalizeTitle(displaySection.parentTitle);
          }
          return true;
        }
        return false;
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [displaySection, notes, headers]);

  const isThreadOrphan = threadResolution?.isOrphan || false;
  const threadSnippet = displaySection 
    ? getSectionSnippet(threadResolution?.resolvedId || displaySection.id, displaySection.title)
    : '';

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activeNoteSection && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = 0;
    }
  }, [activeNoteSection?.id]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[var(--bg-color)]">
      {/* SCREEN 1: Notes List (Persistently mounted to preserve scroll position) */}
      <motion.div
        initial={false}
        animate={{
          x: activeNoteSection ? '-25%' : '0%',
          opacity: activeNoteSection ? (notesNavDirection === 'direct' ? 0 : 0.3) : 1,
        }}
        transition={
          notesNavDirection === 'direct'
            ? { duration: 0 }
            : { duration: 0.22, ease: [0.32, 0.72, 0, 1] }
        }
        style={{ willChange: 'transform' }}
        className={`absolute inset-0 w-full h-full flex flex-col overflow-hidden bg-[var(--bg-color)] ${
          activeNoteSection ? 'pointer-events-none' : ''
        }`}
        aria-hidden={!!activeNoteSection}
      >
        {sections.length === 0 ? (
          <PanelEmptyState
            icon={MessageSquare}
            title="У вас пока нет заметок"
            description="Чтобы добавить заметку, нажмите на иконку карандаша рядом с заголовком в тексте"
          />
        ) : (
          <>
            {/* Category / City Filter Chips (Horizontal swipeable track) */}
            {categories.length > 2 && (
              <div className="relative w-full shrink-0 border-b border-[var(--border-color)]/40 bg-[var(--bg-color)]">
                <div
                  ref={chipsScrollRef}
                  className="w-full overflow-x-auto overflow-y-hidden py-2 px-0 flex items-center select-none overscroll-x-contain touch-pan-x no-scrollbar shrink-0"
                  style={{
                    WebkitOverflowScrolling: 'touch',
                    scrollbarWidth: 'none',
                    msOverflowStyle: 'none',
                    touchAction: 'pan-x pan-y',
                    maskImage: 'linear-gradient(to right, transparent 0px, black 16px, black calc(100% - 16px), transparent 100%)',
                    WebkitMaskImage: 'linear-gradient(to right, transparent 0px, black 16px, black calc(100% - 16px), transparent 100%)',
                  }}
                >
                  <div className="inline-flex items-center gap-2 px-4 min-w-max">
                    {categories.map((cat) => {
                      const isSelected = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          ref={(el) => { chipRefs.current[cat.id] = el; }}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          style={{ touchAction: 'manipulation' }}
                          title={cat.fullName}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shrink-0 transition-colors duration-150 ease-out cursor-pointer border select-none ${
                            isSelected
                              ? 'bg-[var(--accent-color)] text-white border-[var(--accent-color)]'
                              : 'bg-[var(--surface-color)] text-[var(--text-color)] border-[var(--border-color)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-color)]'
                          }`}
                        >
                          <span className="whitespace-nowrap max-w-[170px] sm:max-w-[210px] truncate">{cat.name}</span>
                          <span
                            className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none border transition-colors duration-150 ease-out ${
                              isSelected
                                ? 'bg-white/25 text-white border-transparent'
                                : 'bg-[var(--bg-color)] text-[var(--text-muted)] border-[var(--border-color)]/60'
                            }`}
                          >
                            {cat.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {filteredSections.length === 0 ? (
              <PanelEmptyState
                icon={MessageSquare}
                title="В этой категории нет заметок"
                description="Выберите другой раздел выше или вернитесь ко всем заметкам"
                action={
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent-color)] text-white hover:opacity-90 transition-opacity cursor-pointer border-none shadow-xs"
                  >
                    Показать все заметки
                  </button>
                }
              />
            ) : (
              /* Scrollable List of Sections */
              <ul className="list-none p-4 m-0 pb-[calc(80px+env(safe-area-inset-bottom,0px))] flex-1 overflow-y-auto panel-content-scroll flex flex-col gap-3">
                {filteredSections.map((data) => {
                let preview = data.lastNoteText;
                if (!preview && data.attachmentsCount > 0) {
                  preview = `📎 ${data.attachmentsCount} файл(ов)`;
                }

                const breadcrumb = data.breadcrumb;
                const snippet = getSectionSnippet(data.sectionId, data.displayTitle);

                return (
                  <li 
                    key={data.sectionId} 
                    className={`shrink-0 bg-[var(--surface-color)] border rounded-xl transition-all duration-200 cursor-pointer flex flex-col group ${
                      data.isOrphan 
                        ? 'border-amber-500/40 hover:border-amber-500/70 bg-amber-500/[0.02]' 
                        : 'border-[var(--border-color)] hover:border-[var(--border-hover)]'
                    }`}
                    onClick={() => openNoteThread({ 
                      id: data.sectionId, 
                      title: data.displayTitle,
                      flatId: data.sectionId,
                      legacyId: data.originalSectionId,
                      parentTitle: data.parentTitle,
                      breadcrumb: data.breadcrumb
                    }, true)}
                  >
                    <div className="flex flex-col p-4 gap-2.5">
                      {/* Orphan notice bar */}
                      {data.isOrphan && (
                        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                            <span>Раздел изменен или удален</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReassignTarget({ notes: data.notes, title: data.displayTitle });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500 text-white hover:bg-amber-600 transition-colors border-none cursor-pointer shadow-2xs"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Привязать</span>
                          </button>
                        </div>
                      )}

                      {/* Breadcrumbs hierarchy path */}
                      {breadcrumb && (
                        <div className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1 leading-none tracking-wide min-w-0">
                          <span className="truncate flex-1 min-w-0">{breadcrumb}</span>
                        </div>
                      )}

                      {/* Section Title */}
                      <div className="flex justify-between items-start gap-2 min-w-0">
                        <h4 className="font-bold text-[15px] leading-snug m-0 text-[var(--text-color)] group-hover:text-[var(--accent-color)] transition-colors flex-1 min-w-0 break-words">
                          {data.displayTitle}
                        </h4>
                        <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>

                      {/* Guide Text Snippet Quote */}
                      {snippet && (
                        <div className="pl-2.5 pr-2 py-1.5 border-l-2 border-[var(--accent-color)]/60 bg-[var(--bg-color)]/50 rounded-r-md">
                          <p className="m-0 p-0 text-[12px] text-[var(--text-muted)] italic leading-[1.45] break-words line-clamp-3 overflow-hidden">
                            «{snippet}»
                          </p>
                        </div>
                      )}

                      {/* Last Note Preview */}
                      {preview && (() => {
                        const lastNote = data.notes?.[data.notes.length - 1] || data.notes?.[0];
                        const isLastOwner = isItemOwner(lastNote, userUid, userName, linkedUids);
                        return (
                          <div className="flex items-start gap-2 text-xs text-[var(--text-color)] mt-0.5 min-w-0">
                            {lastNote ? (
                              <TravelerAvatar
                                photoUrl={isLastOwner ? effectiveUserPhotoUrl : lastNote.authorPhotoUrl}
                                preset={isLastOwner ? userAvatarPreset : lastNote.authorAvatarPreset}
                                seed={
                                  isLastOwner
                                    ? userUid || lastNote.authorId || lastNote.authorName
                                    : lastNote.authorId || lastNote.authorName
                                }
                                alt={sanitizeDisplayName(lastNote.authorName, 'Попутчик')}
                                className="w-4 h-4 mt-0.5"
                                roundedClassName="rounded-md"
                              />
                            ) : (
                              <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                            )}
                            <p className="m-0 line-clamp-2 leading-relaxed text-[13px] text-[var(--text-color)]/90 break-words min-w-0 flex-1">
                              {preview}
                            </p>
                          </div>
                        );
                      })()}

                      {/* Footer Row */}
                      <div className="flex justify-between items-center text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-color)]/50 mt-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-medium bg-[var(--bg-color)] px-2 py-0.5 rounded-md border border-[var(--border-color)] whitespace-nowrap">
                            {pluralizeRu(data.count, 'заметка', 'заметки', 'заметок')}
                          </span>
                          <span className="whitespace-nowrap">
                            {formatNoteTime(data.latestTime)}
                          </span>
                        </div>

                        {!data.isOrphan ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNavigateToSection(data.sectionId);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--accent-color)] hover:bg-[var(--highlight-bg)] transition-colors border-none bg-transparent cursor-pointer whitespace-nowrap"
                            title="Перейти к этому месту в путеводителе"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>В путеводитель</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReassignTarget({ notes: data.notes, title: data.displayTitle });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors border-none bg-transparent cursor-pointer whitespace-nowrap"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Привязать к разделу</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      </motion.div>

      {/* SCREEN 2: Thread View (Slides in over the list from right only when navigating from list) */}
      <AnimatePresence initial={false}>
        {activeNoteSection && (
          <motion.div
            ref={threadRootRef}
            key="notes-screen-thread"
            initial={notesNavDirection === 'from-list' ? { x: '100%' } : false}
            animate={{ x: 0 }}
            exit={{ x: '102%' }}
            transition={
              notesNavDirection === 'direct'
                ? { duration: 0 }
                : { duration: 0.22, ease: [0.32, 0.72, 0, 1] }
            }
            style={{ willChange: 'transform' }}
            className="absolute inset-0 w-full h-full flex flex-col overflow-hidden bg-[var(--bg-color)] z-10 shadow-2xl"
          >
            {/* Верхняя панель (цитата главы + лента сообщений), плавно уступающая место при расширении поля ввода */}
            <div
              className={`flex-1 min-h-0 flex flex-col overflow-hidden transition-opacity duration-200 ease-out ${
                isInputExpanded ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'
              }`}
            >
              {/* Optional Orphan Notice or Guide Snippet Quote (Chapter Title & Jump button live in Unified SidePanel Header) */}
              {displaySection && (isThreadOrphan || threadSnippet) && (
                <div className="px-4 pt-3 pb-1 flex flex-col gap-2 shrink-0">
                  {isThreadOrphan && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                        <span>Раздел изменен или перемещен</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReassignTarget({ notes: sectionNotes, title: displaySection.title })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 transition-colors border-none cursor-pointer shadow-2xs"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Привязать</span>
                      </button>
                    </div>
                  )}
                  {threadSnippet && (
                    <div className="pl-2.5 pr-2.5 py-1.5 border-l-2 border-[var(--accent-color)]/60 bg-[var(--surface-color)]/60 rounded-r-lg">
                      <p className="m-0 p-0 text-[12px] text-[var(--text-muted)] italic leading-[1.45] break-words line-clamp-2 overflow-hidden">
                        «{threadSnippet}»
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Messages Feed */}
              <div ref={messagesContainerRef} className="flex-1 overflow-y-auto panel-content-scroll overscroll-contain flex flex-col gap-4 p-4 pb-4">
                {sectionNotes.length === 0 ? (
                  <div className="flex-1 flex flex-col my-auto">
                    <PanelEmptyState
                      icon={MessageSquare}
                      title="Здесь пока нет заметок"
                      description="Напишите первое сообщение или сохраните заметку для этого раздела"
                    />
                  </div>
                ) : (
              <AnimatePresence key={displaySection?.id || 'empty'} initial={false}>
                {sectionNotes.map(note => {
                  const isOwner = isItemOwner(note, userUid, userName, linkedUids);

                  const displayPhotoUrl = isOwner ? effectiveUserPhotoUrl || note.authorPhotoUrl : note.authorPhotoUrl;
                  const displayPreset = isOwner ? userAvatarPreset || note.authorAvatarPreset : note.authorAvatarPreset;
                  const rawAuthorName = isOwner && userName ? userName : note.authorName || (isOwner ? 'Вы' : 'Попутчик');
                  const displayAuthorName = sanitizeDisplayName(rawAuthorName, isOwner ? 'Вы' : 'Попутчик');
                  const noteAvatarSeed = isOwner
                    ? userUid || note.authorId || displayAuthorName
                    : note.authorId || displayAuthorName;

                  return (
                    <motion.div 
                      key={note.id} 
                      layout="position"
                      {...noteMessageItem}
                      className="flex gap-3 items-start w-full antialiased"
                    >
                      {/* Traveler Avatar (Google Photo or Unique Procedural SVG by UID) */}
                      <TravelerAvatar
                        photoUrl={displayPhotoUrl}
                        preset={displayPreset}
                        seed={noteAvatarSeed}
                        alt={displayAuthorName}
                        className="w-9 h-9 shadow-xs mt-0.5"
                        roundedClassName="rounded-xl"
                      />

                    {/* Note Content */}
                    <div className="flex-1 min-w-0 bg-[var(--surface-color)] p-3 rounded-xl border border-[var(--border-color)] relative">
                      {/* Author & Time Header */}
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <strong className="text-[var(--text-color)] font-semibold truncate">
                            {displayAuthorName}
                          </strong>
                          {isOwner && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--accent-color)]/15 text-[var(--accent-color)] font-semibold shrink-0">
                              Вы
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] shrink-0">{formatNoteTime(note.createdAt)}</span>
                      </div>

                      {/* Text Body */}
                      {note.text && (
                        <div className="text-[14px] text-[var(--text-color)] whitespace-pre-wrap break-words leading-relaxed mb-2">
                          {note.text}
                        </div>
                      )}

                      {/* Location Chip — Compact single-line row */}
                      {note.location && (
                        <a 
                          href={`https://www.google.com/maps/search/?api=1&query=${note.location.lat},${note.location.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex flex-row items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-color)] hover:bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg text-xs font-medium text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors mb-2 max-w-full no-underline group shadow-2xs"
                          title={note.location.name || "Локация"}
                        >
                          <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                          <span className="truncate">{note.location.name || "Локация"}</span>
                        </a>
                      )}

                      {/* Attachments: Legacy Images as square thumbnails & Files as capsules */}
                      {note.attachments && note.attachments.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 my-2">
                          {note.attachments.map((att, idx) => {
                            const isImage = att.type && att.type.startsWith('image/');
                            if (isImage) {
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleViewAttachment(att)}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="w-[60px] h-[60px] rounded-lg overflow-hidden border border-[var(--border-color)] p-0 bg-[var(--bg-color)] cursor-pointer hover:opacity-90 active:scale-95 transition-all shrink-0 relative select-none"
                                  style={{
                                    WebkitTouchCallout: 'none',
                                    WebkitUserSelect: 'none',
                                    userSelect: 'none',
                                    touchAction: 'manipulation',
                                  }}
                                  title={att.name}
                                >
                                  <img
                                    src={att.thumbnail || att.fileId}
                                    alt={att.name}
                                    draggable={false}
                                    className="w-full h-full object-cover pointer-events-none select-none"
                                    style={{
                                      WebkitTouchCallout: 'none',
                                      userSelect: 'none',
                                    } as React.CSSProperties}
                                  />
                                </button>
                              );
                            } else {
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleViewAttachment(att)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--bg-color)] border border-[var(--border-color)] rounded-lg text-xs font-medium text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer max-w-full"
                                >
                                  <Paperclip className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                                  <span className="truncate max-w-[160px]">{att.name}</span>
                                </button>
                              );
                            }
                          })}
                        </div>
                      )}

                      {/* Owner Action Buttons (Text Links) */}
                      {isOwner && (
                        <div className="flex items-center gap-3 pt-2 border-t border-[var(--border-color)]/40 mt-2 text-xs text-[var(--text-muted)]">
                          <button
                            type="button"
                            onClick={() => handleEdit(note)}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-color)] transition-colors border-none bg-transparent p-0 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Изменить</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteToDelete(note)}
                            className="inline-flex items-center gap-1 hover:text-red-400 transition-colors border-none bg-transparent p-0 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Удалить</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            )}
              </div>
            </div>

          {/* Единая форма ввода с плавным split-view расширением высоты (cubic-bezier(0.16, 1, 0.3, 1)) */}
          <form 
            ref={composerFormRef}
            onSubmit={handleSubmit} 
            className={`shrink-0 p-3 sm:p-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-[calc(16px+env(safe-area-inset-bottom,0px))] bg-[var(--bg-color)] border-t transition-[border-color] duration-200 flex flex-col ${
              isInputExpanded ? 'border-transparent' : 'border-[var(--border-color)]'
            }`}
          >
            {/* Верхний трей (плашка редактирования + вложения): плоский AnimatePresence без внешнего gap,
                отступ pb-2 живёт ВНУТРИ каждого overflow-hidden блока — нулевой скачок при размонтировании */}
            <div className="flex flex-col max-h-40 overflow-y-auto overflow-x-hidden panel-content-scroll shrink-0">
              <AnimatePresence initial={false}>
                {editingId && (
                  <motion.div
                    key="editing-note-banner"
                    {...composerTrayItem}
                    className="overflow-hidden shrink-0"
                  >
                    <div className="flex justify-between items-center text-xs text-[var(--accent-color)] font-medium px-1 pb-2">
                      <div className="flex items-center gap-1.5">
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Редактирование заметки</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="underline hover:opacity-80 border-none bg-transparent cursor-pointer p-0 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors"
                      >
                        Отмена
                      </button>
                    </div>
                  </motion.div>
                )}

                {currentLocation && (
                  <motion.div
                    key="attached-gps-location"
                    {...composerTrayItem}
                    className="overflow-hidden shrink-0"
                  >
                    <div className="pb-2">
                      <div className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--accent-color)] rounded-lg">
                        <div className="w-[36px] h-[36px] bg-[var(--accent-color)]/10 rounded-md flex items-center justify-center shrink-0">
                          <MapPin className="w-4 h-4 text-[var(--accent-color)]" />
                        </div>
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-xs text-[var(--text-color)] truncate font-medium" title={currentLocation.name || "Моя геопозиция"}>{currentLocation.name || "Моя геопозиция"}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">Прикреплено</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentLocation(null)}
                          className="w-6 h-6 flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 transition-colors border-none bg-transparent cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {pendingAttachments.map((att, idx) => (
                  <motion.div
                    key={`${att.file.name}-${att.file.lastModified}-${idx}`}
                    {...composerTrayItem}
                    className="overflow-hidden shrink-0"
                  >
                    <div className="pb-2">
                      <div className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg select-none">
                        {att.previewUrl ? (
                          <img 
                            src={att.previewUrl} 
                            alt="preview" 
                            draggable={false}
                            className="w-[36px] h-[36px] object-cover rounded-md shrink-0 pointer-events-none select-none"
                            style={{ WebkitTouchCallout: 'none', userSelect: 'none' }}
                          />
                        ) : (
                          <div className="w-[36px] h-[36px] bg-[var(--bg-color)] rounded-md flex items-center justify-center shrink-0">
                            <Paperclip className="w-4 h-4 text-[var(--text-muted)]" />
                          </div>
                        )}
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-xs text-[var(--text-color)] truncate">{att.file.name}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {att.uploading ? 'Загрузка...' : 'Готово'}
                          </span>
                        </div>
                        {att.uploading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)] shrink-0 mx-1" />
                        ) : (
                          <button
                            type="button"
                            onClick={() => removePendingAttachment(idx)}
                            className="w-6 h-6 flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 transition-colors border-none bg-transparent cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Smoothly Expanding Composer Card with custom pill scrollbar below the Maximize/Minimize button */}
            <div
              ref={composerBoxRef}
              style={{
                height: isInputExpanded ? `${expandedTextareaHeight}px` : '86px',
              }}
              className={`relative w-full bg-[var(--surface-color)] border border-[var(--border-color)] focus-within:border-[var(--accent-color)] rounded-xl overflow-hidden flex flex-col pt-2.5 ${
                isInputExpanded && inputText.length > 0 ? 'pb-1.5' : 'pb-2.5'
              } ${
                isAnimatingExpand
                  ? 'transition-[height,border-color,background-color] duration-280 ease-[cubic-bezier(0.16,1,0.3,1)]'
                  : 'transition-[border-color,background-color] duration-150'
              }`}
            >
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  syncTextareaScroll();
                }}
                onScroll={syncTextareaScroll}
                placeholder={editingId ? "Текст заметки..." : "Новая заметка..."}
                autoCapitalize="sentences"
                autoComplete="off"
                autoCorrect="on"
                className="w-full flex-1 min-h-0 bg-transparent border-none pl-3 pr-10 py-0 text-sm text-[var(--text-color)] focus:outline-none resize-none font-inherit leading-relaxed note-textarea-scroll"
                onFocus={() => {
                  if (typeof window !== 'undefined' && !isDesktop) {
                    setTimeout(() => window.scrollTo(0, 0), 50);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
                }}
              />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  vibrate(8);
                  setShowLocationMenu(false);
                  updateExpandedHeight();
                  triggerExpandTransition((prev) => !prev);
                  requestAnimationFrame(() => {
                    textareaRef.current?.focus({ preventScroll: true });
                  });
                }}
                title={isInputExpanded ? "Свернуть поле ввода (Esc)" : "Развернуть поле ввода"}
                aria-label={isInputExpanded ? "Свернуть поле ввода" : "Развернуть поле ввода"}
                aria-expanded={isInputExpanded}
                className={`absolute top-2 right-2 w-7 h-7 flex items-center justify-center rounded-lg transition-colors border-none cursor-pointer z-10 ${
                  isInputExpanded
                    ? 'text-[var(--accent-color)] bg-[var(--highlight-bg)] hover:opacity-90'
                    : 'text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:bg-[var(--highlight-bg)] bg-transparent'
                }`}
              >
                {isInputExpanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Кастомная пилюльная полоса прокрутки: начинается строго ниже кнопки раскрытия (top-[40px]) и заканчивается выше счётчика символов */}
              {taScroll.height > taScroll.client + 2 && (() => {
                const thumbHeightPct = Math.max(20, Math.min(100, (taScroll.client / taScroll.height) * 100));
                const maxScroll = Math.max(1, taScroll.height - taScroll.client);
                const scrollRatio = Math.min(1, Math.max(0, taScroll.top / maxScroll));
                const thumbTopPct = scrollRatio * (100 - thumbHeightPct);

                const scrollFromPointer = (clientY: number) => {
                  const track = scrollTrackRef.current;
                  const ta = textareaRef.current;
                  if (!track || !ta) return;
                  const rect = track.getBoundingClientRect();
                  if (rect.height <= 0) return;
                  const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
                  ta.scrollTop = ratio * (ta.scrollHeight - ta.clientHeight);
                  syncTextareaScroll();
                };

                return (
                  <div
                    ref={scrollTrackRef}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      isDraggingScrollbarRef.current = true;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      scrollFromPointer(e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingScrollbarRef.current) return;
                      scrollFromPointer(e.clientY);
                    }}
                    onPointerUp={(e) => {
                      isDraggingScrollbarRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {}
                    }}
                    onPointerCancel={(e) => {
                      isDraggingScrollbarRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {}
                    }}
                    className={`absolute right-3 top-[40px] ${
                      isInputExpanded && inputText.length > 0 ? 'bottom-[26px]' : 'bottom-2.5'
                    } w-[3.5px] rounded-full bg-[var(--border-color)]/35 cursor-pointer select-none touch-none z-10`}
                  >
                    <div
                      style={{
                        top: `${thumbTopPct}%`,
                        height: `${thumbHeightPct}%`,
                      }}
                      className="
                        absolute inset-x-0 rounded-full
                        bg-[var(--text-muted)]/45 hover:bg-[var(--accent-color)]/80 active:bg-[var(--accent-color)]
                        transition-colors
                      "
                    />
                  </div>
                );
              })()}

              <AnimatePresence initial={false}>
                {isInputExpanded && inputText.length > 0 && (
                  <motion.div
                    key="composer-char-counter"
                    {...statusFlip}
                    className="shrink-0 px-3 pt-1 flex justify-end pointer-events-none select-none"
                  >
                    <span className="text-[11px] font-medium text-[var(--text-muted)]/80 tabular-nums leading-none">
                      {pluralizeRu(inputText.length, 'символ', 'символа', 'символов')}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Actions Row */}
            <div className="flex items-center justify-between gap-3 mt-2.5 pt-0.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Прикрепить файл"
                  className="h-9 px-3 bg-transparent border border-dashed border-[var(--border-color)] rounded-lg text-[13px] font-medium text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Paperclip className="w-4 h-4 text-[var(--text-muted)]" />
                  <span className="hidden sm:inline">Файл</span>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                  multiple
                  accept="image/*,.pdf,.doc,.docx,.txt"
                />
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowLocationMenu(!showLocationMenu)}
                    disabled={isFetchingLocation || currentLocation !== null}
                    title="Прикрепить локацию"
                    className={`h-9 px-3 bg-transparent border border-dashed border-[var(--border-color)] rounded-lg text-[13px] font-medium transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 ${
                      isFetchingLocation || currentLocation !== null
                        ? 'text-[var(--text-muted)] opacity-50 cursor-not-allowed'
                        : 'text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] cursor-pointer'
                    }`}
                  >
                    {isFetchingLocation ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)]" />
                    ) : (
                      <MapPin className="w-4 h-4 text-[var(--text-muted)]" />
                    )}
                    <span className="hidden sm:inline">Локация</span>
                  </button>
                  
                  <AnimatePresence>
                    {showLocationMenu && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setShowLocationMenu(false)} />
                        <motion.div
                          {...popoverBottom}
                          className="absolute bottom-full left-0 mb-2 w-52 p-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl z-50 overflow-hidden flex flex-col gap-0.5 select-none antialiased"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowLocationMenu(false);
                              handleAttachLocation();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left cursor-pointer"
                          >
                            <MapPin className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                            <span>Я здесь (GPS)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { 
                              setShowLocationMenu(false);
                              setIsSelectingLocation(true); 
                              setActivePanel('map'); 
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left cursor-pointer"
                          >
                            <MapIcon className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            <span>Выбрать на карте</span>
                          </button>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <button
                type="submit"
                disabled={(!inputText.trim() && pendingAttachments.length === 0) || pendingAttachments.some(a => a.uploading)}
                className="h-9 px-4 bg-[var(--accent-color)] text-white font-medium text-[13px] rounded-lg hover:opacity-90 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer border-none inline-flex items-center justify-center shrink-0"
              >
                {editingId ? 'Сохранить' : 'Отправить'}
              </button>
            </div>
          </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox for images */}
      <ImageLightbox
        isOpen={!!lightboxImage}
        src={lightboxImage || ''}
        alt="Фото из заметки"
        onClose={() => setLightboxImage(null)}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        isOpen={!!noteToDelete}
        title="Удалить заметку?"
        description={
          noteToDelete?.text || (noteToDelete?.attachments?.length ? 'Заметка с прикрепленными файлами' : 'Заметка будет удалена безвозвратно.')
        }
        confirmText="Удалить"
        cancelText="Отмена"
        variant="danger"
        onClose={() => setNoteToDelete(null)}
        onConfirm={async () => {
          if (!noteToDelete) return;
          vibrate([10, 30, 10]);
          const id = noteToDelete.id;
          try {
            await deleteNote(id);
            showToast("Заметка удалена");
          } catch {
            showToast("Не удалось удалить заметку");
          }
        }}
      />

      {/* Reassign Section Modal */}
      <ReassignSectionModal
        isOpen={!!reassignTarget}
        onClose={() => setReassignTarget(null)}
        notesToReassign={reassignTarget?.notes || []}
        currentTitle={reassignTarget?.title || ''}
        onSuccess={(newSectionId, newTitle, newParentTitle) => {
          if (activeNoteSection) {
            openNoteThread({
              id: newSectionId,
              title: newTitle,
              flatId: newSectionId,
              parentTitle: newParentTitle
            });
          }
        }}
      />
    </div>
  );
};
