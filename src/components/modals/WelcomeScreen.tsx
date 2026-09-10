import { useScrollLock } from "../../hooks/useScrollLock";
import { Compass, Upload, Users, WifiOff } from 'lucide-react';
import { motion } from 'framer-motion';

interface WelcomeScreenProps {
  onStart: () => void;
}

export const WelcomeScreen = ({ onStart }: WelcomeScreenProps) => {  useScrollLock(true);
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[600] flex flex-col bg-[var(--bg-color)] text-[var(--text-color)] items-center justify-between p-6 text-center overflow-y-auto min-h-0"
    >
      <div className="flex-1 flex flex-col items-center justify-center max-w-md w-full gap-4 md:gap-6 my-auto py-4">
        <div className="w-20 h-20 md:w-24 md:h-24 bg-[var(--highlight-bg)] rounded-3xl flex items-center justify-center shadow-sm shrink-0">
          <Compass className="w-10 h-10 md:w-12 md:h-12 text-[var(--accent-color)]" />
        </div>
        
        <h1 className="text-3xl md:text-5xl font-bold text-[var(--text-color)]" style={{ fontFamily: 'var(--font-serif, Literata, serif)' }}>
          Nomadic
        </h1>
        
        <p className="text-base md:text-xl text-[var(--text-muted)] leading-relaxed" style={{ fontFamily: 'var(--font-main, Inter, sans-serif)' }}>
          Личный путеводитель для путешествий — загрузите свой гайд в формате Markdown, ведите совместные заметки с попутчиками и читайте всё офлайн.
        </p>

        <div className="flex flex-col md:flex-row items-stretch md:items-start justify-between w-full gap-3 md:gap-4 mt-2 text-left md:text-center">
          <div className="flex md:flex-col items-center gap-3 md:gap-2 flex-1">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-sm text-[var(--text-muted)]">
              Загрузите свой .md-гайд
            </span>
          </div>

          <div className="flex md:flex-col items-center gap-3 md:gap-2 flex-1">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-sm text-[var(--text-muted)]">
              Пригласите попутчиков по коду
            </span>
          </div>

          <div className="flex md:flex-col items-center gap-3 md:gap-2 flex-1">
            <div className="w-10 h-10 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center shrink-0">
              <WifiOff className="w-5 h-5 text-[var(--accent-color)]" />
            </div>
            <span className="text-sm text-[var(--text-muted)]">
              Читайте даже без интернета
            </span>
          </div>
        </div>
      </div>

      <div className="w-full max-w-md shrink-0 pt-2 pb-[calc(24px+env(safe-area-inset-bottom,0px))]">
        <button 
          onClick={onStart}
          className="w-full bg-[var(--accent-color)] text-white py-4 rounded-2xl font-bold text-lg hover:scale-[1.02] active:scale-[0.98] transition-transform shadow-md cursor-pointer"
        >
          Начать
        </button>
      </div>
    </motion.div>
  );
};
