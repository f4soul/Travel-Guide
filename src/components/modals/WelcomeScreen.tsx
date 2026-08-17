import { useScrollLock } from "../../hooks/useScrollLock";
import { Compass } from 'lucide-react';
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
      className="fixed inset-0 z-[600] flex flex-col bg-[var(--bg-color)] text-[var(--text-color)] items-center justify-center p-6 text-center"
    >
      <div className="flex-1 flex flex-col items-center justify-center max-w-md w-full gap-6">
        <div className="w-24 h-24 bg-[var(--highlight-bg)] rounded-3xl flex items-center justify-center shadow-sm">
          <Compass className="w-12 h-12 text-[var(--accent-color)]" />
        </div>
        
        <h1 className="text-4xl md:text-5xl font-bold text-[var(--text-color)]" style={{ fontFamily: 'var(--font-serif, Literata, serif)' }}>
          Путеводитель
        </h1>
        
        <p className="text-lg md:text-xl text-[var(--text-muted)] leading-relaxed mt-2" style={{ fontFamily: 'var(--font-main, Inter, sans-serif)' }}>
          Личный путеводитель для путешествий — загрузите свой гайд в формате Markdown, ведите совместные заметки с попутчиками и читайте всё офлайн.
        </p>
      </div>

      <div className="w-full max-w-md pb-[calc(24px+env(safe-area-inset-bottom,0px))]">
        <button 
          onClick={onStart}
          className="w-full bg-[var(--accent-color)] text-white py-4 rounded-2xl font-bold text-lg hover:scale-[1.02] active:scale-[0.98] transition-transform shadow-md"
        >
          Начать
        </button>
      </div>
    </motion.div>
  );
};
