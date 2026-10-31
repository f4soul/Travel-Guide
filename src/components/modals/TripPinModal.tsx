import React, { useState } from 'react';
import { Lock, Loader2, KeyRound } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { verifyTripPin, markTripUnlocked } from '../../lib/security';
import { showToast } from '../../lib/toast';

interface TripPinModalProps {
  isOpen: boolean;
  tripCode: string;
  tripTitle?: string;
  storedPinHash: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export const TripPinModal: React.FC<TripPinModalProps> = ({
  isOpen,
  tripCode,
  tripTitle,
  storedPinHash,
  onSuccess,
  onCancel,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;

    setIsVerifying(true);
    setError(null);

    try {
      const isValid = await verifyTripPin(pin, tripCode, storedPinHash);
      if (isValid) {
        markTripUnlocked(tripCode);
        showToast('Доступ предоставлен');
        onSuccess();
      } else {
        setError('Неверный PIN-код. Попробуйте еще раз.');
      }
    } catch {
      setError('Ошибка проверки PIN-кода');
    } finally {
      setIsVerifying(false);
    }
  };

  const footerActions = (
    <>
      <button
        type="button"
        onClick={onCancel}
        disabled={isVerifying}
        className="h-[42px] px-5 bg-[var(--surface-color)] text-[var(--text-color)] font-semibold rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer text-sm flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="submit"
        disabled={isVerifying || pin.trim().length < 4}
        className="h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-[opacity,transform] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm"
      >
        {isVerifying ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Проверка...</span>
          </>
        ) : (
          'Открыть поездку'
        )}
      </button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      preventBackdropClose={isVerifying}
      maxWidth="sm"
      title="Поездка защищена"
      subtitle={tripTitle ? `«${tripTitle}»` : `Код: ${tripCode}`}
      icon={<Lock className="w-5 h-5" />}
      footer={footerActions}
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col gap-3.5">
        <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
          Создатель ограничил доступ к этой поездке. Введите PIN-код, чтобы продолжить.
        </p>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs text-center">
            {error}
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
            PIN-код поездки
          </label>
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                if (error) setError(null);
              }}
              required
              autoFocus
              placeholder="4–8 цифр"
              enterKeyHint="done"
              className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl pl-10 pr-3.5 text-left font-mono text-base font-semibold tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
            />
          </div>
        </div>
      </div>
    </Modal>
  );
};
