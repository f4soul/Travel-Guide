import { useScrollLock } from "../../hooks/useScrollLock";
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore';

export const UserNamePromptModal = () => {  useScrollLock(true);
  const { setUserName, registerAuthor, tripCode } = useAppStore();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setUserName(name.trim());
    if (tripCode) {
      await registerAuthor(name.trim(), tripCode);
    }
    setLoading(false);
  };

  return (
    // 1. Outer container (positioning layer): fixed, z-[600], coordinates, pointer-events-none, zero CSS transitions
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm pointer-events-auto"
      />
      {/* 2. Inner container (animation layer): pointer-events-auto, transform-gpu, spring physics */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16, transition: { duration: 0.15, ease: 'easeIn' } }}
        transition={{ type: 'spring', damping: 25, stiffness: 350 }}
        className="pointer-events-auto transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)] p-6 rounded-3xl w-full max-w-sm shadow-2xl relative border border-[var(--border-color)] max-h-[85vh] overflow-y-auto min-h-0 flex flex-col z-10"
      >
        <h2 className="text-2xl font-bold text-[var(--text-color)] mb-2">Представьтесь</h2>
        <p className="text-sm text-[var(--text-muted)] mb-6">
          Вы зашли с нового устройства. Введите ваше имя, чтобы привязать старые заметки и создавать новые.
        </p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <input 
              type="text" 
              value={name}
              onChange={e => setName(e.target.value)}
              required
              placeholder="Ваше имя"
              autoCapitalize="words"
              autoComplete="name"
              enterKeyHint="done"
              className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
            />
          </div>
          <button 
            type="submit"
            disabled={!name.trim() || loading}
            className="w-full py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 active:scale-95 disabled:opacity-50 transition-all cursor-pointer border-none"
          >
            {loading ? 'Загрузка...' : 'Продолжить'}
          </button>
        </form>
      </motion.div>
    </div>
  );
};
