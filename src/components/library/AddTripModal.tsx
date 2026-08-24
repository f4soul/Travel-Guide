import { useScrollLock } from "../../hooks/useScrollLock";
import React, { useState, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';

const generateTripCode = () => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 6 }, () => characters[Math.floor(Math.random() * characters.length)]).join('');
};

export const AddTripModal = ({ onClose }: { onClose: () => void }) => {  useScrollLock(true);
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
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
        accentColorLight: accentColors.light,
        accentColorDark: accentColors.dark,
        author: userName || 'Unknown',
        authorId: userUid
      };
      await uploadGuideContent(newCode, text);
      await addTripToLibrary(libraryCode, newCode, meta);
      
      onClose();
    } catch (e) {
      console.warn(e);
      alert('Ошибка загрузки путеводителя.');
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
        alert('Поездка с таким кодом не найдена.');
        setIsUploading(false);
        return;
      }
      
      await addTripToLibrary(libraryCode, code, meta);
      
      // Register author right away to get permissions for own notes
      if (userName && userUid) {
        await registerAuthor(userName, code);
      }

      setTripCode(code);
      onClose();
    } catch (e) {
      console.warn(e);
      alert('Ошибка подключения к поездке.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--surface-color)] p-6 rounded-3xl w-full max-w-md shadow-2xl relative border border-[var(--border-color)] max-h-[85vh] overflow-y-auto min-h-0 flex flex-col shrink-0">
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
              <input 
                type="file" 
                accept=".md" 
                onChange={handleFileChange}
                required
                ref={fileInputRef}
                className="block w-full text-sm text-[var(--text-muted)]
                  file:mr-4 file:py-2 file:px-4
                  file:rounded-xl file:border-0
                  file:text-sm file:font-semibold
                  file:bg-[var(--highlight-bg)] file:text-[var(--text-color)]
                  hover:file:bg-[var(--border-color)] transition-colors cursor-pointer"
              />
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
      </div>
    </div>
  );
};
