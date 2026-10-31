import React, { useState } from 'react';
import { User, Loader2, ArrowRight } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Modal } from '../ui/Modal';

export const UserNamePromptModal: React.FC = () => {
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

  const footerActions = (
    <button
      type="submit"
      disabled={!name.trim() || loading}
      className="w-full h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 disabled:opacity-50 transition-[opacity,transform] cursor-pointer border-none shadow-sm text-sm"
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Сохранение...</span>
        </>
      ) : (
        <>
          <span>Продолжить</span>
          <ArrowRight className="w-4 h-4" />
        </>
      )}
    </button>
  );

  return (
    <Modal
      isOpen={true}
      onClose={() => {}}
      preventBackdropClose={true}
      showCloseButton={false}
      maxWidth="sm"
      title="Представьтесь"
      subtitle="Синхронизация профиля и заметок"
      icon={<User className="w-5 h-5" />}
      footer={footerActions}
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col gap-3.5">
        <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
          Вы зашли с нового устройства. Введите ваше имя, чтобы привязать авторство заметок и комфортно работать вместе с попутчиками.
        </p>
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
            Ваше имя
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            placeholder="Например: Александр"
            autoCapitalize="words"
            autoComplete="name"
            enterKeyHint="done"
            className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
          />
        </div>
      </div>
    </Modal>
  );
};
