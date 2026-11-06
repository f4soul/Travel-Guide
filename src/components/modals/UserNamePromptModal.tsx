import React, { useState, useEffect } from 'react';
import { User, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Modal } from '../ui/Modal';
import { auth } from '../../lib/firebase';
import { validateTravelerName, deriveNameFromAuth } from '../../lib/nameGuard';
import { resolveUserDisplayName, resolveUserEmail } from '../../lib/authSync';
import { vibrate } from '../../lib/haptics';

export const UserNamePromptModal: React.FC = () => {
  const { setUserName, registerAuthor, tripCode, isAnonymous, userEmail } = useAppStore();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Если пользователь уже вошёл через Google или Email, автоматически подставляем имя из его профиля/почты без ручного опроса
  useEffect(() => {
    const currentUser = auth.currentUser;
    if (!isAnonymous || (currentUser && !currentUser.isAnonymous)) {
      const autoName = deriveNameFromAuth(
        resolveUserDisplayName(currentUser),
        userEmail || resolveUserEmail(currentUser),
        'Путешественник'
      );
      setUserName(autoName);
      if (tripCode) {
        registerAuthor(autoName, tripCode);
      }
    }
  }, [isAnonymous, userEmail, tripCode, setUserName, registerAuthor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateTravelerName(name);
    if (!check.valid) {
      vibrate(12);
      setError(check.error || 'Укажите корректное имя');
      return;
    }

    setError(null);
    setLoading(true);
    setUserName(check.cleaned);
    if (tripCode) {
      await registerAuthor(check.cleaned, tripCode);
    }
    setLoading(false);
  };

  const footerActions = (
    <button
      type="submit"
      disabled={!name.trim() || loading}
      className="w-full h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 disabled:opacity-50 transition-[opacity,transform] cursor-pointer border-none shadow-sm text-sm box-border"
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
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            required
            autoFocus
            maxLength={28}
            placeholder="Например: Александр"
            autoCapitalize="words"
            autoComplete="name"
            enterKeyHint="done"
            className={`w-full h-[42px] bg-[var(--bg-color)] border ${
              error
                ? 'border-red-500/60 focus:border-red-500'
                : 'border-[var(--border-color)] focus:border-[var(--accent-color)]'
            } rounded-xl px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors box-border`}
          />
          {error && (
            <p className="text-xs text-red-500 font-medium leading-snug mt-1.5 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
};
