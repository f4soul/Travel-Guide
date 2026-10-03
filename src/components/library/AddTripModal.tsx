import { useScrollLock } from "../../hooks/useScrollLock";
import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Upload, FileText } from 'lucide-react';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useUiStore } from '../../store/useUiStore';
import { showToast } from '../../lib/toast';

const generateTripCode = () => {
  // Unambiguous Base32 character set (excludes easily confused 0/O, 1/I/L)
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => characters[Math.floor(Math.random() * characters.length)]).join('');
};

export const AddTripModal = ({ onClose }: { onClose: () => void }) => {  useScrollLock(true);
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [joinCode, setJoinCode] = useState('');
  
  const { libraryCode, userName, userUid, setTripCode } = useAppStore();
  const [isUploading, setIsUploading] = useState(false);
  const { uploadGuideContent, addTripToLibrary, fetchTripMeta } = useLibraryStore();
  
  const presets = [
    { light: '#FF6B6B', dark: '#FF5252' },
    { light: '#4ECDC4', dark: '#45B7D1' },
    { light: '#45B7D1', dark: '#2B8CBE' },
    { light: '#96CEB4', dark: '#6B8E23' },
    { light: '#FFEEAD', dark: '#FFD700' },
    { light: '#D4A5A5', dark: '#BC8F8F' }
  ];
  const [accentColors, setAccentColors] = useState(presets[0]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isUploading]);

  const processFile = (selected: File) => {
    if (!selected.name.endsWith('.md') && !selected.type.includes('markdown')) {
      showToast('Пожалуйста, выберите файл .md');
      return;
    }
    if (selected.size === 0) {
      showToast('Выбранный файл пуст');
      return;
    }
    setFile(selected);
    // Auto-extract H1
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const h1Match = text.match(/^#\s+(.+)$/m);
      if (h1Match && h1Match[1]) {
        setTitle(h1Match[1].trim());
      } else {
        setTitle(selected.name.replace('.md', ''));
      }
    };
    reader.readAsText(selected);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processFile(selected);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !title || !libraryCode) return;
    setIsUploading(true);

    try {
      const text = await file.text();
      const newCode = generateTripCode();
      const meta = {
        title,
        subtitle,
        accentColor: accentColors.light,
        accentColorDark: accentColors.dark,
        author: userName || 'Unknown',
        authorId: userUid
      };
      await uploadGuideContent(newCode, text);
      await addTripToLibrary(libraryCode, newCode, meta);
      setTripCode(newCode);
      useUiStore.getState().setShowLibrary(false);
      window.scrollTo({ top: 0, behavior: 'instant' });
      onClose();
    } catch (e) {
      console.warn(e);
      showToast('Ошибка загрузки путеводителя.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode || !libraryCode) return;
    const code = joinCode.trim().toUpperCase();
    setIsUploading(true);

    try {
      const meta = await fetchTripMeta(code);
      if (!meta) {
        showToast('Поездка с таким кодом не найдена.');
        setIsUploading(false);
        return;
      }
      
      await addTripToLibrary(libraryCode, code, meta);
      
      // Register author right away to get permissions for own notes
      if (userName && userUid) {
        await registerAuthor(userName, code);
      }

      setTripCode(code);
      useUiStore.getState().setShowLibrary(false);
      window.scrollTo({ top: 0, behavior: 'instant' });
      onClose();
    } catch (e) {
      console.warn(e);
      showToast('Ошибка подключения к поездке.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    // 1. Outer container (positioning layer): fixed, z-[500], coordinates, pointer-events-none, zero CSS transitions
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm pointer-events-auto"
        onClick={() => !isUploading && onClose()}
      />
      {/* 2. Inner container (animation layer): pointer-events-auto, transform-gpu, spring physics */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16, transition: { duration: 0.15, ease: 'easeIn' } }}
        transition={{ type: 'spring', damping: 25, stiffness: 350 }}
        className="pointer-events-auto transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)] p-6 rounded-3xl w-full max-w-md shadow-2xl relative border border-[var(--border-color)] max-h-[85vh] overflow-y-auto min-h-0 flex flex-col shrink-0 z-10"
      >
        <h2 className="text-2xl font-bold text-[var(--text-color)] mb-4">Добавить поездку</h2>
        
        <div className="flex bg-[var(--highlight-bg)] p-1 rounded-xl mb-6">
          <button 
            type="button"
            className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${activeTab === 'create' ? 'bg-[var(--surface-color)] text-[var(--text-color)] shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-color)]'}`}
            onClick={() => setActiveTab('create')}
          >
            Новая
          </button>
          <button 
            type="button"
            className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${activeTab === 'join' ? 'bg-[var(--surface-color)] text-[var(--text-color)] shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-color)]'}`}
            onClick={() => setActiveTab('join')}
          >
            По коду
          </button>
        </div>

        {activeTab === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Файл путеводителя (.md)</label>
              <div
                className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-[var(--accent-color)] bg-[var(--highlight-bg)] scale-[1.01]'
                    : file
                    ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/5'
                    : 'border-[var(--border-color)] hover:bg-[var(--highlight-bg)]'
                }`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) processFile(dropped);
                }}
              >
                {file ? (
                  <>
                    <FileText className="w-7 h-7 text-[var(--accent-color)] mb-1.5" />
                    <p className="text-sm font-medium text-[var(--text-color)] break-all">{file.name}</p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      {(file.size / 1024).toFixed(1)} КБ • Нажмите или перетащите для замены
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="w-7 h-7 text-[var(--text-muted)] mb-1.5" />
                    <p className="text-sm font-medium text-[var(--text-color)]">
                      {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите .md файл'}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Формат Markdown (.md)
                    </p>
                  </>
                )}
                <input 
                  type="file" 
                  accept=".md,text/markdown" 
                  onChange={handleFileChange}
                  ref={fileInputRef}
                  className="hidden"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Название</label>
              <input 
                type="text" 
                value={title}
                onChange={e => setTitle(e.target.value)}
                required
                placeholder="Например: Италия 2026"
                autoCapitalize="sentences"
                enterKeyHint="next"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-2.5 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Подзаголовок (опционально)</label>
              <input 
                type="text" 
                value={subtitle}
                onChange={e => setSubtitle(e.target.value)}
                placeholder="Например: Рим, Флоренция, Венеция"
                autoCapitalize="sentences"
                enterKeyHint="done"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-2.5 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-muted)] mb-2">Цветовой акцент</label>
              <div className="flex gap-3">
                {presets.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setAccentColors(preset)}
                    className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${accentColors.light === preset.light ? 'scale-110 border-[var(--text-color)] shadow-sm' : 'border-transparent hover:scale-105'}`}
                    style={{ backgroundColor: preset.light }}
                  />
                ))}
              </div>
            </div>

            <div className="flex gap-3 mt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={isUploading || !file || !title}
                className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Создать'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="flex flex-col gap-4 text-left">
            <div>
              <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Код поездки</label>
              <input 
                type="text" 
                value={joinCode}
                onChange={e => setJoinCode(e.target.value)}
                required
                minLength={6}
                maxLength={6}
                placeholder="Например: 0UB621"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck="false"
                enterKeyHint="done"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-2.5 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] uppercase"
              />
            </div>
            
            <div className="flex gap-3 mt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={isUploading || !joinCode}
                className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Подключиться'}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
};
