import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore, Note, Attachment } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useAppStore } from '../../store/useAppStore';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';
import { Trash2, Pencil, ChevronRight, MessageSquare, Paperclip, Loader2, X, MapPin, Map } from 'lucide-react';
import { showToast } from '../../lib/toast';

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
  const { activeNoteSection, openNoteThread, pendingNoteLocation, setPendingNoteLocation, setIsSelectingLocation, setActivePanel } = useUiStore();
  const { userUid, userName, userColor } = useAppStore();

  const prevActiveSectionRef = useRef(activeNoteSection);
  useEffect(() => {
    if (activeNoteSection) {
      prevActiveSectionRef.current = activeNoteSection;
    }
  }, [activeNoteSection]);

  const displaySection = activeNoteSection || prevActiveSectionRef.current;

  const [inputText, setInputText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  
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
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [activeNoteSection]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);
  useScrollLock(!!lightboxImage || !!noteToDelete);

  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImage]);

  useEffect(() => {
    if (!noteToDelete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setNoteToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [noteToDelete]);
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number, name?: string} | null>(null);
  useEffect(() => {
    if (pendingNoteLocation) {
      setCurrentLocation(pendingNoteLocation);
      setPendingNoteLocation(null);
    }
  }, [pendingNoteLocation, setPendingNoteLocation]);
  const { locate: fetchLocation, isLocating: isFetchingLocation } = useGeolocation();
  const [showLocationMenu, setShowLocationMenu] = useState(false);

  const isPushed = !!activeNoteSection;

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
    if (currentEditId) {
      setEditingId(null);
    }

    try {
      if (currentEditId) {
        await updateNote(currentEditId, textToSubmit, attachmentsToSubmit);
        vibrate(10);
      } else {
        await addNote(activeNoteSection.id, activeNoteSection.title, textToSubmit, attachmentsToSubmit, locationToSubmit);
        vibrate(10);
      }
    } catch (err) {
      console.warn("Failed to submit note", err);
      showToast("Не удалось сохранить заметку");
      setInputText(textToSubmit);
      if (currentEditId) setEditingId(currentEditId);
      if (locationToSubmit) setCurrentLocation(locationToSubmit);
    }
  };

  const handleEdit = (note: Note) => {
    setEditingId(note.id);
    setInputText(note.text || '');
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

  // Grouped Notes for List Screen
  const groupedNotes = notes.reduce((acc, note) => {
    if (!acc[note.sectionId]) {
      acc[note.sectionId] = { title: note.title, count: 0, latestTime: 0, lastNoteText: '', attachmentsCount: 0 };
    }
    acc[note.sectionId].count++;
    if (note.createdAt > acc[note.sectionId].latestTime) {
      acc[note.sectionId].latestTime = note.createdAt;
      acc[note.sectionId].lastNoteText = note.text;
      acc[note.sectionId].attachmentsCount = note.attachments?.length || 0;
    }
    return acc;
  }, {} as Record<string, { title: string, count: number, latestTime: number, lastNoteText: string, attachmentsCount: number }>);

  const sections = Object.entries(groupedNotes)
    .sort((a, b) => b[1].latestTime - a[1].latestTime);

  const sectionNotes = displaySection
    ? notes.filter(n => n.sectionId === displaySection.id || (displaySection.legacyId && n.sectionId === displaySection.legacyId)).sort((a, b) => a.createdAt - b.createdAt)
    : [];

  return (
    <div className={`notes-panel-stack ${isPushed ? 'pushed' : ''}`}>
      {/* SCREEN 1: Notes List */}
      <div className="notes-screen-list">
        {sections.length === 0 ? (
          <div className="text-center py-12 px-4 text-[var(--text-muted)] flex flex-col items-center justify-center h-full">
            <MessageSquare className="w-12 h-12 mb-3 opacity-20" />
            <p className="text-sm font-medium">У вас пока нет заметок</p>
            <p className="text-xs opacity-75 mt-1 max-w-[240px]">Чтобы добавить заметку, нажмите на иконку карандаша около заголовка в тексте.</p>
          </div>
        ) : (
          <ul className="list-none p-4 m-0 pb-[calc(80px+env(safe-area-inset-bottom,0px))] h-full overflow-y-auto panel-content-scroll flex flex-col gap-3">
            {sections.map(([sectionId, data]) => {
              let preview = data.lastNoteText;
              if (!preview && data.attachmentsCount > 0) {
                preview = `📎 ${data.attachmentsCount} файл(ов)`;
              }

              return (
                <li 
                  key={sectionId} 
                  className="bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl overflow-hidden transition-all duration-200 hover:border-[var(--text-muted)] cursor-pointer flex flex-col"
                  onClick={() => openNoteThread({ id: sectionId, title: data.title })}
                >
                  <div className="flex flex-col p-4 cursor-pointer gap-2">
                    <div className="flex justify-between items-start gap-2">
                      <h4 className="font-bold text-[15px] leading-tight m-0 text-[var(--text-color)] flex-1 min-w-0 truncate">
                        {data.title}
                      </h4>
                      <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                    </div>

                    {preview && (
                      <p className="text-xs text-[var(--text-muted)] m-0 truncate leading-normal">
                        {preview}
                      </p>
                    )}

                    <div className="flex justify-between items-center text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-color)]/50 mt-1">
                      <span className="font-medium bg-[var(--bg-color)] px-2 py-0.5 rounded-md border border-[var(--border-color)]">
                        {data.count} {data.count === 1 ? 'заметка' : data.count > 1 && data.count < 5 ? 'заметки' : 'заметок'}
                      </span>
                      <span>
                        {formatNoteTime(data.latestTime)}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* SCREEN 2: Thread View */}
      <div className="notes-screen-thread">
        <div className="flex flex-col h-full min-h-0 bg-[var(--bg-color)]">
          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto panel-content-scroll overscroll-contain flex flex-col gap-4 p-4 pb-4">
            {sectionNotes.length === 0 ? (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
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
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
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

                      {/* Location Chip */}
                      {note.location && (
                        <a 
                          href={`https://www.google.com/maps/search/?api=1&query=${note.location.lat},${note.location.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-[var(--bg-color)] border border-[var(--border-color)] rounded-lg text-[13px] font-medium text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors mb-2 w-fit no-underline"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                          <span>{note.location.name || "Локация"}</span>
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
                                  className="w-[60px] h-[60px] rounded-lg overflow-hidden border border-[var(--border-color)] p-0 bg-[var(--bg-color)] cursor-pointer hover:opacity-90 transition-opacity shrink-0 relative"
                                  title={att.name}
                                >
                                  <img
                                    src={att.thumbnail || att.fileId}
                                    alt={att.name}
                                    className="w-full h-full object-cover"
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

          {/* Input Form matching Legacy behavior & uniform button height */}
          <form onSubmit={handleSubmit} className="shrink-0 p-3 sm:p-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-[calc(16px+env(safe-area-inset-bottom,0px))] bg-[var(--bg-color)] border-t border-[var(--border-color)] flex flex-col gap-2.5">
            {(pendingAttachments.length > 0 || currentLocation) && (
              <div className="flex flex-col gap-2">
                {currentLocation && (
                  <div className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--accent-color)] rounded-lg">
                    <div className="w-[40px] h-[40px] bg-[var(--accent-color)]/10 rounded-md flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5 text-[var(--accent-color)]" />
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
                  <div key={idx} className="flex items-center gap-2 p-[6px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg">
                    {att.previewUrl ? (
                      <img src={att.previewUrl} alt="preview" className="w-[40px] h-[40px] object-cover rounded-md shrink-0" />
                    ) : (
                      <div className="w-[40px] h-[40px] bg-[var(--bg-color)] rounded-md flex items-center justify-center shrink-0">
                        <Paperclip className="w-5 h-5 text-[var(--text-muted)]" />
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

            {editingId && (
              <div className="flex justify-between items-center text-xs text-[var(--accent-color)] font-medium px-1">
                <span>Редактирование заметки</span>
                <button type="button" onClick={handleCancelEdit} className="underline hover:opacity-80 border-none bg-transparent cursor-pointer p-0">
                  Отмена
                </button>
              </div>
            )}

            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onFocus={() => {
                // Fix for iOS Safari PWA scroll jumping
                setTimeout(() => {
                  window.scrollTo(0, 0);
                  document.body.scrollTop = 0;
                }, 50);
              }}
              placeholder="Новая заметка..."
              autoCapitalize="sentences"
              className="w-full bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl p-3 text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] resize-none font-inherit leading-relaxed"
              rows={2}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit(e);
              }}
            />

            {/* Bottom Form Actions Row — Uniform height (h-9) for File & Send buttons */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-4 bg-transparent border border-dashed border-[var(--border-color)] rounded-lg text-[13px] font-medium text-[var(--text-color)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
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
                    className={`h-9 px-3 bg-transparent border border-dashed border-[var(--border-color)] rounded-lg text-[13px] font-medium transition-colors inline-flex items-center justify-center gap-1.5 ${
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
                    <span className="hidden sm:inline">Геолокация</span>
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
                          <Map className="w-4 h-4 text-[var(--text-muted)]" />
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
                className="h-9 px-5 bg-[var(--accent-color)] text-white font-medium text-[13px] rounded-lg hover:opacity-90 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer border-none inline-flex items-center justify-center"
              >
                {editingId ? 'Сохранить' : 'Отправить'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Lightbox for images */}
      {lightboxImage && createPortal(
        <div 
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр фотографии"
          className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setLightboxImage(null)}
        >
          <img 
            src={lightboxImage} 
            alt="Увеличенное фото" 
            className="max-w-full max-h-full object-contain animate-in zoom-in duration-200" 
          />
          <button 
            type="button"
            className="absolute top-4 right-4 text-white/50 hover:text-white p-2 border-none bg-transparent cursor-pointer"
            onClick={(e) => { e.stopPropagation(); setLightboxImage(null); }}
          >
            <X className="w-8 h-8" />
          </button>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {noteToDelete && createPortal(
        <div 
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-note-title"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
          onClick={() => setNoteToDelete(null)}
        >
          <div 
            className="bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 max-w-sm w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="delete-note-title" className="text-base sm:text-lg font-bold text-[var(--text-color)] mb-2">Удалить заметку?</h3>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mb-5 line-clamp-3">
              {noteToDelete.text || (noteToDelete.attachments?.length ? 'Заметка с прикрепленными файлами' : 'Заметка будет удалена безвозвратно.')}
            </p>
            <div className="flex justify-end gap-2.5">
              <button 
                type="button"
                onClick={() => setNoteToDelete(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                Отмена
              </button>
              <button 
                type="button"
                onClick={async () => {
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
                className="px-4 py-2 rounded-xl bg-red-500 hover:bg-red-600 active:bg-red-700 text-white text-xs sm:text-sm font-medium transition-colors shadow-sm cursor-pointer border-none"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
