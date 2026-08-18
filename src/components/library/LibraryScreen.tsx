import { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { Plus, Compass, Trash2, FileEdit } from 'lucide-react';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';

import { AddTripModal } from './AddTripModal';
import { LibraryTrip } from '../../store/useLibraryStore';

export const LibraryScreen = () => {
  const { libraryCode, setTripCode, tripCode } = useAppStore();
  const { libraryTrips, subscribeToLibrary, removeTripFromLibrary } = useLibraryStore();
  const { setShowLibrary, showLibrary } = useUiStore();
  const [isAdding, setIsAdding] = useState(false);
  const [tripToDelete, setTripToDelete] = useState<LibraryTrip | null>(null);
  const [tripToUpdate, setTripToUpdate] = useState<string | null>(null);

  useEffect(() => {
    if (libraryCode) {
      const unsub = subscribeToLibrary(libraryCode);
      return () => unsub();
    }
  }, [libraryCode, subscribeToLibrary]);

  const sortedTrips = useMemo(() => {
    return [...libraryTrips].sort((a, b) => b.addedAt - a.addedAt);
  }, [libraryTrips]);

  useEffect(() => {
    if (libraryTrips.length === 1 && !showLibrary && !tripCode && !isAdding) {
      handleTripClick(libraryTrips[0].tripCode);
    }
  }, [libraryTrips, showLibrary, tripCode, isAdding]);

  const handleTripClick = (code: string) => {
    setTripCode(code);
    setShowLibrary(false);
  };




  const confirmDelete = async () => {
    if (!tripToDelete || !libraryCode) return;
    try {
      await removeTripFromLibrary(libraryCode, tripToDelete.tripCode);
      if (tripCode === tripToDelete.tripCode) {
        setTripCode(null);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setTripToDelete(null);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-color)] p-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] md:p-12 md:pt-[calc(3rem+env(safe-area-inset-top,0px))] pb-24 font-sans max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8 md:mb-12">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-[var(--text-color)] mb-2">Библиотека</h1>
          <p className="text-[var(--text-muted)] text-sm md:text-base">Ваши совместные поездки</p>
        </div>

        
        <button 
          onClick={() => setIsAdding(true)}
          className="bg-[var(--accent-color)] text-white w-12 h-12 rounded-full flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-transform"
          title="Добавить поездку"
        >
          <Plus className="w-6 h-6" />
        </button>
      </div>

      {libraryTrips.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 bg-[var(--highlight-bg)] rounded-2xl flex items-center justify-center text-[var(--text-muted)] mb-4">
            <Compass className="w-8 h-8 opacity-50" />
          </div>
          <h3 className="text-xl font-semibold text-[var(--text-color)] mb-2">Здесь пока пусто</h3>
          <p className="text-[var(--text-muted)] max-w-xs">Создайте первую поездку, загрузив путеводитель в формате Markdown.</p>
        </div>
      ) : (
        <motion.div 
          layout
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6"
        >
          <AnimatePresence>
            {sortedTrips.map(trip => (
              <motion.div 
                key={trip.tripCode}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2, ease: [0.32, 0.72, 0, 1] } }}
                onClick={() => handleTripClick(trip.tripCode)}
                className="group relative bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-6 cursor-pointer hover:shadow-lg transition-shadow overflow-hidden"
              >
                <div 
                  className="absolute top-0 left-0 right-0 h-2" 
                  style={{ backgroundColor: trip.meta.accentColor || 'var(--accent-color)' }}
                />
              <div className="mt-2 mb-4 pr-8">
                <h3 className="text-xl font-bold text-[var(--text-color)] mb-1 truncate">{trip.meta.title || 'Новая поездка'}</h3>
                {trip.meta.subtitle && (
                  <p className="text-sm text-[var(--text-muted)] truncate">{trip.meta.subtitle}</p>
                )}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setTripToUpdate(trip.tripCode);
                }}
                className="absolute top-4 right-14 md:top-5 md:right-14 w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center cursor-pointer text-[var(--text-muted)] bg-[var(--highlight-bg)] md:bg-transparent opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 hover:bg-[var(--highlight-bg)] transition-all z-10 hover:text-[var(--accent-color)]"
                title="Обновить содержимое гайда"
              >
                <FileEdit className="w-4 h-4" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setTripToDelete(trip);
                }}
                className="absolute top-4 right-3 md:top-5 md:right-4 w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center cursor-pointer text-[var(--text-muted)] bg-[var(--highlight-bg)] md:bg-transparent opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 hover:bg-[var(--highlight-bg)] transition-all z-10 hover:text-red-500"
                title="Удалить из библиотеки"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <div className="flex items-center justify-between mt-auto pt-4 border-t border-[var(--border-color)]">
                <div className="text-xs text-[var(--text-muted)] font-medium">
                  {new Date(trip.addedAt).toLocaleDateString('ru-RU')}
                </div>
                <div className="text-xs font-mono bg-[var(--highlight-bg)] px-2 py-1 rounded text-[var(--text-muted)]">
                  {trip.tripCode}
                </div>
              </div>
            </motion.div>
          ))}
          </AnimatePresence>
        </motion.div>
      )}

      {tripToDelete && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm">
          <div className="bg-[var(--surface-color)] p-6 rounded-3xl w-full max-w-sm shadow-2xl border border-[var(--border-color)] text-center max-h-[85vh] overflow-y-auto min-h-0 flex flex-col shrink-0">
            <h3 className="text-xl font-bold text-[var(--text-color)] mb-3 shrink-0">Убрать из библиотеки?</h3>
            <p className="text-[var(--text-muted)] text-sm mb-6 leading-relaxed">
              Убрать «<strong>{tripToDelete.meta.title}</strong>»? Сами данные поездки (заметки, гайд) не удаляются с сервера, удаляется только запись в личной библиотеке. Позже её можно будет вернуть по коду <strong>{tripToDelete.tripCode}</strong>.
            </p>
            <div className="flex gap-3 shrink-0 mt-auto">
              <button
                onClick={() => setTripToDelete(null)}
                className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity"
              >
                Отмена
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-500 text-white font-medium rounded-xl hover:bg-red-600 transition-colors"
              >
                Убрать
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdding && (
        <AddTripModal onClose={() => setIsAdding(false)} />
      )}
      
      {tripToUpdate && (
        <UpdateGuideModal 
          tripCode={tripToUpdate} 
          onClose={() => setTripToUpdate(null)} 
        />
      )}
    </div>
  );
};