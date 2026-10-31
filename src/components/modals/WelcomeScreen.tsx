import { useScrollLock } from "../../hooks/useScrollLock";
import { Compass, Upload, Users, WifiOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { backdropFade } from '../../lib/motionPresets';

interface WelcomeScreenProps {
  onStart: () => void;
  isInvite?: boolean;
}

export const WelcomeScreen = ({ onStart, isInvite }: WelcomeScreenProps) => {
  useScrollLock(true);
  return (
    <motion.div 
      {...backdropFade}
      className="fixed inset-0 z-[600] flex items-center justify-center bg-[var(--bg-color)] text-[var(--text-color)] overflow-hidden transform-gpu will-change-[transform,opacity]"
    >
      <div className="w-full h-full overflow-y-auto p-6 flex flex-col items-center justify-center">
        <div className="flex flex-col items-center justify-center max-w-md md:max-w-lg w-full my-auto py-8">
        <div className="w-20 h-20 md:w-24 md:h-24 bg-[var(--highlight-bg)] rounded-3xl flex items-center justify-center shadow-sm shrink-0 mb-4 md:mb-6">
          <Compass className="w-10 h-10 md:w-12 md:h-12 text-[var(--accent-color)]" />
        </div>
        
        <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--text-color)] mb-3 md:mb-4 text-center">
          Nomadic
        </h1>
        
        <p className="text-base md:text-lg text-[var(--text-muted)] leading-relaxed max-w-md mb-6 md:mb-8 text-center">
          Личный путеводитель для путешествий — загрузите свой гайд в формате Markdown, ведите совместные заметки с попутчиками и читайте всё офлайн.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-start justify-between w-full gap-3 sm:gap-4 mb-8 text-left sm:text-center">
          <div className="flex sm:flex-col items-center gap-3 sm:gap-2 flex-1 p-3 sm:p-0 rounded-xl sm:rounded-none bg-[var(--surface-color)] sm:bg-transparent border sm:border-0 border-[var(--border-color)]">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-xs sm:text-sm text-[var(--text-muted)]">
              Загрузите свой .md-гайд
            </span>
          </div>

          <div className="flex sm:flex-col items-center gap-3 sm:gap-2 flex-1 p-3 sm:p-0 rounded-xl sm:rounded-none bg-[var(--surface-color)] sm:bg-transparent border sm:border-0 border-[var(--border-color)]">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-xs sm:text-sm text-[var(--text-muted)]">
              Пригласите попутчиков по коду
            </span>
          </div>

          <div className="flex sm:flex-col items-center gap-3 sm:gap-2 flex-1 p-3 sm:p-0 rounded-xl sm:rounded-none bg-[var(--surface-color)] sm:bg-transparent border sm:border-0 border-[var(--border-color)]">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <WifiOff className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-xs sm:text-sm text-[var(--text-muted)]">
              Читайте даже без интернета
            </span>
          </div>
        </div>

        <button 
          onClick={onStart}
          className="w-full max-w-sm sm:max-w-md bg-[var(--accent-color)] text-white py-3.5 sm:py-4 px-6 rounded-2xl font-bold text-base sm:text-lg hover:opacity-95 hover:scale-[1.01] active:scale-[0.99] transition-all shadow-md hover:shadow-lg cursor-pointer border-none"
        >
          {isInvite ? 'Перейти к поездке' : 'Начать'}
        </button>
        </div>
      </div>
    </motion.div>
  );
};
