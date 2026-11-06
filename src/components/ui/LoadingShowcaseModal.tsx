import React, { useState } from 'react';
import { Compass, Sparkles, RefreshCw, Layers, ShieldCheck, ArrowRight } from 'lucide-react';
import { Modal } from './Modal';
import { CompassLoader } from '../common/CompassLoader';

interface LoadingShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoadingShowcaseModal: React.FC<LoadingShowcaseModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [spinKey, setSpinKey] = useState(0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Состояния загрузки (Компас Nomadic)"
      subtitle="Тестовый стенд анимаций загрузки и переходов приложения"
      icon={<Compass className="w-5 h-5 text-[var(--accent-color)]" />}
      maxWidth="3xl"
      showHandle
      headerActions={
        <button
          type="button"
          onClick={() => setSpinKey((k) => k + 1)}
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer border-none bg-transparent"
          title="Перезапустить анимации"
          aria-label="Перезапустить анимации"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      }
    >
      <div className="flex flex-col gap-6" key={spinKey}>
        {/* Информационный баннер */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--highlight-bg)] border border-[var(--border-color)] text-xs sm:text-sm text-[var(--text-color)] flex items-start gap-3">
          <Sparkles className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-[var(--text-color)]">
              Фирменный визуальный язык ожиданий Nomadic
            </p>
            <p className="text-[var(--text-muted)] text-xs leading-relaxed">
              Все долгие операции теперь обыгрываются живым компасом с акцентной терракотовой стрелкой и мягким свечением. Никаких «пустых белых экранов» или безликих серых спиннеров.
            </p>
          </div>
        </div>

        {/* Стенд 1: Холодный старт (Splash Screen) */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              1. Холодный старт приложения (Splash Screen)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">Холодный запуск, инициализация Auth</span>
          </div>

          <div className="relative rounded-2xl border border-[var(--border-color)] bg-[var(--bg-color)] p-8 sm:p-10 flex flex-col items-center justify-center text-center overflow-hidden">
            <div className="relative mb-5 flex items-center justify-center">
              <div className="absolute w-24 h-24 rounded-full bg-[var(--accent-color)]/12 blur-2xl animate-pulse" />
              <CompassLoader size="xl" className="relative z-10 drop-shadow-sm" />
            </div>
            <h3 className="font-serif font-bold text-xl tracking-tight text-[var(--text-color)] mb-1">
              Nomadic
            </h3>
            <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide">
              Подключение к библиотеке…
            </p>
          </div>
        </div>

        {/* Стенд 2: Переключение и подгрузка путеводителя */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              2. Загрузка текста путеводителя
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">При смене гида или первой загрузке из БД</span>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] p-7 sm:p-8 flex flex-col items-center justify-center text-center">
            <div className="relative mb-4 flex items-center justify-center">
              <div className="absolute w-20 h-20 rounded-full bg-[var(--accent-color)]/10 blur-xl animate-pulse" />
              <CompassLoader size="lg" className="relative z-10" />
            </div>
            <h4 className="font-serif font-bold text-base text-[var(--text-color)] mb-1">
              Загрузка путеводителя
            </h4>
            <p className="text-xs text-[var(--text-muted)]">
              Подготовка маршрута, точек и заметок…
            </p>
          </div>
        </div>

        {/* Стенд 3: Модульные размеры компаса в компонентах */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              3. Модульные размеры (Инлайн, Кнопки, Модалки)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">SM (18px) · MD (32px) · LG (48px) · XL (64px)</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] flex flex-col items-center gap-2 text-center">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">SM (Кнопки / Табы)</span>
              <CompassLoader size="sm" />
              <span className="text-[10px] text-[var(--text-muted)] font-mono">18px</span>
            </div>

            <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] flex flex-col items-center gap-2 text-center">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">MD (Панели / Карта)</span>
              <CompassLoader size="md" />
              <span className="text-[10px] text-[var(--text-muted)] font-mono">32px</span>
            </div>

            <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] flex flex-col items-center gap-2 text-center">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">LG (Загрузка секций)</span>
              <CompassLoader size="lg" />
              <span className="text-[10px] text-[var(--text-muted)] font-mono">48px</span>
            </div>

            <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] flex flex-col items-center gap-2 text-center">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">XL (Splash Screen)</span>
              <CompassLoader size="xl" />
              <span className="text-[10px] text-[var(--text-muted)] font-mono">64px</span>
            </div>
          </div>
        </div>

        {/* Интерактивный клик по компасу */}
        <div className="p-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CompassLoader size="md" spinOnClick />
            <div>
              <p className="text-xs font-bold text-[var(--text-color)]">Интерактивный компас</p>
              <p className="text-[11px] text-[var(--text-muted)]">Нажмите на компас слева для физического вращения с тактильным откликом</p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--accent-color)] hidden sm:inline-flex items-center gap-1">
            Кликните <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </Modal>
  );
};
