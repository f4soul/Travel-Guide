import { useScrollLock } from "../../hooks/useScrollLock";
import React, { useState } from 'react';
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
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--surface-color)] p-6 rounded-3xl w-full max-w-sm shadow-2xl relative border border-[var(--border-color)] max-h-[85vh] overflow-y-auto min-h-0 flex flex-col">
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
            className="w-full py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
          >
            {loading ? 'Загрузка...' : 'Продолжить'}
          </button>
        </form>
      </div>
    </div>
  );
};
