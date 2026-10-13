import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore, Note, Attachment } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useAppStore } from '../../store/useAppStore';
import { useScrollLock } from '../../hooks/useScrollLock';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { vibrate } from '../../lib/haptics';
import { Trash2, Pencil, ChevronRight, MessageSquare, Paperclip, Loader2, X, MapPin, Map as MapIcon, BookOpen, Clock, AlertTriangle, Link2, Maximize2, Minimize2 } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { scrollToAndHighlight, escapeAttrValue } from '../../lib/scroll';
import { groupNotesByResolvedSection, resolveNoteSection, normalizeTitle, formatCategoryLabel } from '../../lib/sectionMatcher';
import { ReassignSectionModal } from './ReassignSectionModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ImageLightbox } from '../common/ImageLightbox';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { sheetExpandOverlay } from '../../lib/motionPresets';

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
  const setSortOrder = useUiStore((s) => s.setNotesSortOrder);
  const setNotesSectionsCount = useUiStore((s) => s.setNotesSectionsCount);
  const { userUid, userName, userColor } = useAppStore();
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
        setIsInputExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isInputExpanded]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);
  const [reassignTarget, setReassignTarget] = useState<{ notes: Note[]; title: string } | null>(null);
  useScrollLock(!!lightboxImage || !!noteToDelete || !!reassignTarget);

  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [lightboxImage]);

  useEffect(() => {
    if (!noteToDelete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setNoteToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [noteToDelete]);

  useEffect(() => {
    if (!reassignTarget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setReassignTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [reassignTarget]);
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number, name?: string} | null>(null);
  useEffect(() => {
    if (pendingNoteLocation) {
      setCurrentLocation(pendingNoteLocation);
      setPendingNoteLocation(null);
    }
  }, [pendingNoteLocation, setPendingNoteLocation]);
  const { locate: fetchLocation, isLocating: isFetchingLocation } = useGeolocation();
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
    while (curr) {
      if (['H1', 'H2', 'H3', 'H4'].includes(curr.tagName)) {
        break;
      }
      const clone = curr.cloneNode(true) as HTMLElement;
      clone.querySelector('.header-actions')?.remove();
      const text = clone.textContent?.trim();
      if (text && text.length > 5) {
        const clean = text.replace(/\s+/g, ' ');
        const snippet = clean.length > 130 ? clean.slice(0, 127) + '…' : clean;
        snippetCacheRef.current.set(cacheKey, snippet);
        return snippet;
      }
      curr = curr.nextElementSibling;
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

  const threadBreadcrumb = displaySection?.breadcrumb || threadResolution?.breadcrumb;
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
        animate={{
          x: activeNoteSection ? '-25%' : '0%',
          opacity: activeNoteSection ? 0.3 : 1,
        }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        style={{ willChange: 'transform' }}
        className={`absolute inset-0 w-full h-full flex flex-col overflow-hidden bg-[var(--bg-color)] ${
          activeNoteSection ? 'pointer-events-none' : ''
        }`}
        aria-hidden={!!activeNoteSection}
      >
            {sections.length === 0 ? (
          <div className="text-center py-12 px-4 text-[var(--text-muted)] flex flex-col items-center justify-center h-full">
            <MessageSquare className="w-12 h-12 mb-3 opacity-20" />
            <p className="text-sm font-medium">У вас пока нет заметок</p>
            <p className="text-xs opacity-75 mt-1 max-w-[240px]">Чтобы добавить заметку, нажмите на иконку карандаша около заголовка в тексте.</p>
          </div>
        ) : (
          <>
            {/* Segmented Control Header (Mobile only; on desktop integrated into SidePanel header) */}
            <div className="px-4 pt-3 pb-2 flex md:hidden items-center justify-between gap-2 shrink-0 border-b border-[var(--border-color)]/40 bg-[var(--bg-color)]">
              <SegmentedTabs
                size="sm"
                fullWidth={false}
                value={sortOrder}
                onChange={setSortOrder}
                options={[
                  { value: 'guide', label: 'По гиду', icon: <BookOpen className="w-3.5 h-3.5" /> },
                  { value: 'recent', label: 'Недавние', icon: <Clock className="w-3.5 h-3.5" /> },
                ]}
              />

              <span className="text-[11px] text-[var(--text-muted)] font-medium whitespace-nowrap">
                {pluralizeRu(filteredSections.length, 'раздел', 'раздела', 'разделов')}
              </span>
            </div>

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
              <div className="text-center py-12 px-4 text-[var(--text-muted)] flex flex-col items-center justify-center flex-1">
                <MessageSquare className="w-10 h-10 mb-2.5 opacity-20" />
                <p className="text-sm font-medium">В этой категории нет заметок</p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="mt-3 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-color)] text-white hover:opacity-90 transition-opacity cursor-pointer border-none shadow-xs"
                >
                  Показать все заметки
                </button>
              </div>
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
                    })}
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
                        <div className="text-[12px] text-[var(--text-muted)] italic leading-relaxed pl-2.5 border-l-2 border-[var(--accent-color)]/60 bg-[var(--bg-color)]/50 py-1.5 pr-2 rounded-r-md break-words line-clamp-3">
                          «{snippet}»
                        </div>
                      )}

                      {/* Last Note Preview */}
                      {preview && (
                        <div className="flex items-start gap-2 text-xs text-[var(--text-color)] mt-0.5 min-w-0">
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                          <p className="m-0 line-clamp-2 leading-relaxed text-[13px] text-[var(--text-color)]/90 break-words min-w-0 flex-1">
                            {preview}
                          </p>
                        </div>
                      )}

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

      {/* SCREEN 2: Thread View (Slides in over the list from right) */}
      <AnimatePresence>
        {activeNoteSection && (
          <motion.div
            key={`notes-screen-thread-${displaySection?.id}`}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '102%' }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            style={{ willChange: 'transform' }}
            className="absolute inset-0 w-full h-full flex flex-col overflow-hidden bg-[var(--bg-color)] z-10 shadow-2xl"
          >
            {/* Guide Context Banner in Thread */}
            {displaySection && (
              <div className="mx-4 mt-3 mb-1 p-3.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl flex flex-col gap-2 shrink-0 shadow-xs">
                {isThreadOrphan && (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 mb-1">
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
                <div className="flex items-center justify-between gap-2 min-w-0">
                  {threadBreadcrumb ? (
                    <div className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1.5 leading-none tracking-wide min-w-0 flex-1">
                      <BookOpen className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span className="truncate">{threadBreadcrumb}</span>
                    </div>
                  ) : (
                    <div className="flex-1" />
                  )}
                  {!isThreadOrphan && (
                    <button
                      type="button"
                      onClick={() => handleNavigateToSection(displaySection.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[var(--accent-color)] bg-[var(--bg-color)] hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] transition-colors cursor-pointer shrink-0 shadow-2xs"
                      title="Перейти к этому месту в путеводителе"
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="whitespace-nowrap">В путеводитель</span>
                    </button>
                  )}
                </div>
                <h3 className="text-[15px] font-bold text-[var(--text-color)] m-0 leading-snug break-words">
                  {displaySection.title}
                </h3>
                {threadSnippet && (
                  <div className="text-[12px] text-[var(--text-muted)] italic leading-relaxed pl-2.5 border-l-2 border-[var(--accent-color)]/60 bg-[var(--bg-color)]/50 py-1.5 pr-2 rounded-r-md break-words">
                    «{threadSnippet}»
                  </div>
                )}
              </div>
            )}

          {/* Messages Feed */}
          <div ref={messagesContainerRef} className="flex-1 overflow-y-auto panel-content-scroll overscroll-contain flex flex-col gap-4 p-4 pb-4">
            {sectionNotes.length === 0 ? (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-center py-10 text-[var(--text-muted)] flex flex-col items-center my-auto"
              >
                <MessageSquare className="w-12 h-12 mb-3 opacity-20" />
                <p className="text-sm font-medium">Здесь пока нет заметок</p>
                <p className="text-xs opacity-75 mt-1">Напишите первое сообщение или сохраните заметку для этого раздела.</p>
              </motion.div>
            ) : (
              <AnimatePresence initial={false}>
                {sectionNotes.map(note => {
                  const isOwner = note.authorId === userUid || (note.authorName && userName && note.authorName.toLowerCase() === userName.toLowerCase());
                  const authorLetter = (note.authorName || 'А').charAt(0).toUpperCase();
                  const avatarColor = note.authorColor || (isOwner ? userColor || 'var(--accent-gold)' : '#9ca3af');

                  return (
                    <motion.div 
                      key={note.id} 
                      layout="position"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
                      className="flex gap-3 items-start w-full"
                    >
                      {/* Avatar Circle */}
                    <div 
                      className="w-9 h-9 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0 select-none shadow-xs mt-0.5"
                      style={{ backgroundColor: avatarColor }}
                    >
                      {authorLetter}
                    </div>

                    {/* Note Content */}
                    <div className="flex-1 min-w-0 bg-[var(--surface-color)] p-3 rounded-xl border border-[var(--border-color)] relative">
                      {/* Author & Time Header */}
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1.5">
                        <strong className="text-[var(--text-color)] font-semibold">
                          {note.authorName || (isOwner ? 'Вы' : 'Попутчик')}
                        </strong>
                        <span className="text-[11px]">{formatNoteTime(note.createdAt)}</span>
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

          {/* Compact Input Form in document flow */}
          <form 
            onSubmit={handleSubmit} 
            className="shrink-0 p-3 sm:p-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-[calc(16px+env(safe-area-inset-bottom,0px))] bg-[var(--bg-color)] border-t border-[var(--border-color)] flex flex-col gap-2.5"
          >
            {/* Top row when editing in compact mode */}
            {editingId && (
              <div className="flex justify-between items-center text-xs text-[var(--accent-color)] font-medium px-1">
                <div className="flex items-center gap-1.5">
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Редактирование заметки</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      vibrate(8);
                      setIsInputExpanded(true);
                    }}
                    title="Развернуть поле на весь экран"
                    aria-label="Развернуть поле на весь экран"
                    className="w-7 h-7 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:bg-[var(--highlight-bg)] rounded-lg transition-colors border-none bg-transparent cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={handleCancelEdit} className="underline hover:opacity-80 border-none bg-transparent cursor-pointer p-0 text-[11px] text-[var(--text-muted)]">
                    Отмена
                  </button>
                </div>
              </div>
            )}

            {/* Attachments preview list in compact mode */}
            {(pendingAttachments.length > 0 || currentLocation) && (
              <div className="flex flex-col gap-2">
                {currentLocation && (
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
                )}
                {pendingAttachments.map((att, idx) => (
                  <div key={idx} className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg select-none">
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
                ))}
              </div>
            )}

            {/* Compact Textarea with Maximize icon button */}
            <div className="relative">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={editingId ? "Текст заметки..." : "Новая заметка..."}
                autoCapitalize="sentences"
                autoComplete="off"
                autoCorrect="on"
                className="w-full bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl p-3 pr-9 text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] resize-none font-inherit leading-relaxed transition-colors"
                rows={2}
                onFocus={() => {
                  if (typeof window !== 'undefined' && !isDesktop) {
                    setTimeout(() => window.scrollTo(0, 0), 50);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
                }}
              />

              {!editingId && (
                <button
                  type="button"
                  onClick={() => {
                    vibrate(8);
                    setIsInputExpanded(true);
                  }}
                  title="Развернуть поле на весь экран"
                  aria-label="Развернуть поле на весь экран"
                  className="absolute top-2.5 right-2.5 w-7 h-7 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:bg-[var(--highlight-bg)] rounded-lg transition-colors border-none bg-transparent cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Bottom Actions Row in compact mode */}
            <div className="flex items-center justify-between gap-3 pt-0.5 shrink-0">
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
                  
                  {showLocationMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowLocationMenu(false)} />
                      <div className="absolute bottom-full left-0 mb-2 w-48 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-lg z-50 overflow-hidden flex flex-col py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setShowLocationMenu(false);
                            handleAttachLocation();
                          }}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left"
                        >
                          <MapPin className="w-4 h-4 text-[var(--text-muted)]" />
                          <span>Я здесь</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { 
                            setShowLocationMenu(false);
                            setIsSelectingLocation(true); 
                            setActivePanel('map'); 
                          }}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left"
                        >
                          <MapIcon className="w-4 h-4 text-[var(--text-muted)]" />
                          <span>Выбрать на карте</span>
                        </button>
                      </div>
                    </>
                  )}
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

          {/* Smooth Dedicated Expanded Fullscreen Editor Overlay */}
          <AnimatePresence>
            {isInputExpanded && (
              <motion.form 
                key="expanded-editor-overlay"
                {...sheetExpandOverlay}
                onSubmit={handleSubmit} 
                className="absolute inset-0 z-30 p-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] bg-[var(--bg-color)] flex flex-col"
              >
                {/* Header bar: Icon-only Minimize button, plenty of breathing room */}
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]/60 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 mr-2">
                    {editingId ? (
                      <span className="text-sm font-semibold text-[var(--accent-color)] flex items-center gap-1.5 truncate">
                        <Pencil className="w-4 h-4 shrink-0" />
                        <span className="truncate">Редактирование заметки</span>
                      </span>
                    ) : (
                      <span className="text-sm font-semibold text-[var(--text-color)] flex items-center gap-1.5 truncate">
                        <MessageSquare className="w-4 h-4 shrink-0 text-[var(--accent-color)]" />
                        <span className="truncate">Новая заметка</span>
                      </span>
                    )}
                    {displaySection?.title && (
                      <span className="text-xs text-[var(--text-muted)] truncate hidden sm:inline" title={displaySection.title}>
                        · {displaySection.title}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      vibrate(8);
                      setIsInputExpanded(false);
                    }}
                    title="Свернуть поле ввода (Esc)"
                    aria-label="Свернуть поле ввода"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer border-none bg-transparent shrink-0"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Sub-header service row: Symbol count cleanly positioned on the right above the textarea */}
                <div className="flex items-center justify-between pt-2 pb-1 text-xs shrink-0">
                  <span className="text-[11px] text-[var(--text-muted)] truncate">
                    {editingId ? 'Режим редактирования' : 'Текст заметки'}
                  </span>
                  {inputText.length > 0 && (
                    <span className="text-[11px] text-[var(--text-muted)] font-medium whitespace-nowrap ml-2">
                      {pluralizeRu(inputText.length, 'символ', 'символа', 'символов')}
                    </span>
                  )}
                </div>

                {/* Fullscreen Expanded Textarea */}
                <div className="flex-1 min-h-0 flex flex-col my-1">
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={editingId ? "Текст заметки..." : "Новая заметка..."}
                    autoCapitalize="sentences"
                    autoComplete="off"
                    autoCorrect="on"
                    autoFocus
                    className="flex-1 min-h-0 w-full bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl p-3.5 text-sm md:text-base text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] resize-none font-inherit leading-relaxed transition-colors panel-content-scroll"
                    onFocus={() => {
                      if (typeof window !== 'undefined' && !isDesktop) {
                        setTimeout(() => window.scrollTo(0, 0), 50);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
                    }}
                  />
                </div>

                {/* Attachments preview list in expanded mode */}
                {(pendingAttachments.length > 0 || currentLocation) && (
                  <div className="flex flex-col gap-2 my-2 max-h-32 overflow-y-auto panel-content-scroll shrink-0">
                    {currentLocation && (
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
                    )}
                    {pendingAttachments.map((att, idx) => (
                      <div key={idx} className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg select-none">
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
                    ))}
                  </div>
                )}

                {/* Bottom Actions Row in expanded mode */}
                <div className="flex items-center justify-between gap-3 pt-2 shrink-0 border-t border-[var(--border-color)]/50">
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
                      
                      {showLocationMenu && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setShowLocationMenu(false)} />
                          <div className="absolute bottom-full left-0 mb-2 w-48 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-lg z-50 overflow-hidden flex flex-col py-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShowLocationMenu(false);
                                handleAttachLocation();
                              }}
                              className="flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left"
                            >
                              <MapPin className="w-4 h-4 text-[var(--text-muted)]" />
                              <span>Я здесь</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { 
                                setShowLocationMenu(false);
                                setIsSelectingLocation(true); 
                                setActivePanel('map'); 
                              }}
                              className="flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors text-left"
                            >
                              <MapIcon className="w-4 h-4 text-[var(--text-muted)]" />
                              <span>Выбрать на карте</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {editingId && (
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="h-9 px-3 bg-transparent border border-[var(--border-color)] text-[var(--text-color)] hover:bg-[var(--highlight-bg)] font-medium text-[13px] rounded-lg transition-colors cursor-pointer"
                      >
                        Отмена
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={(!inputText.trim() && pendingAttachments.length === 0) || pendingAttachments.some(a => a.uploading)}
                      className="h-9 px-4 bg-[var(--accent-color)] text-white font-medium text-[13px] rounded-lg hover:opacity-90 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer border-none inline-flex items-center justify-center shrink-0"
                    >
                      {editingId ? 'Сохранить' : 'Отправить'}
                    </button>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox for images */}
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage}
          alt="Фото из заметки"
          onClose={() => setLightboxImage(null)}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        isOpen={!!noteToDelete}
        title="Удалить заметку?"
        description={
          noteToDelete?.text || (noteToDelete?.attachments?.length ? 'Заметка с прикрепленными файлами' : 'Заметка будет удалена безвозвратно.')
        }
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        isDestructive={true}
        onClose={() => setNoteToDelete(null)}
        onConfirm={async () => {
          if (!noteToDelete) return;
          vibrate([10, 30, 10]);
          const id = noteToDelete.id;
          setNoteToDelete(null);
          try {
            await deleteNote(id);
            showToast("Заметка удалена");
          } catch (e) {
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
