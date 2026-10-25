import { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { popoverTop } from '../../lib/motionPresets';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { Plus, Compass, Trash2, FileEdit, MoreHorizontal, Download, ArrowLeft, Share2, Shield, Lock, KeyRound } from 'lucide-react';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';
import { TripSecurityModal } from '../modals/TripSecurityModal';

import { AddTripModal } from './AddTripModal';
import { LibraryTrip } from '../../store/useLibraryStore';
import { downloadMarkdownGuide } from '../../lib/downloadGuide';
import { showToast, copyToClipboard } from '../../lib/toast';
import { useScrollLock } from '../../hooks/useScrollLock';
import { ConfirmDialog } from '../common/ConfirmDialog';

export const LibraryScreen = () => {
  const { libraryCode, setTripCode, tripCode, userName } = useAppStore();
  const { libraryTrips, isLibraryLoading, subscribeToLibrary, removeTripFromLibrary, fetchGuideContent } = useLibraryStore();
  const { setShowLibrary, showLibrary } = useUiStore();
  const [isAdding, setIsAdding] = useState(false);
  const [tripToDelete, setTripToDelete] = useState<LibraryTrip | null>(null);
  const [tripToUpdate, setTripToUpdate] = useState<string | null>(null);
  const [tripToSecure, setTripToSecure] = useState<LibraryTrip | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useScrollLock(!!tripToDelete || (showLibrary && !!tripCode));

  useEffect(() => {
    const handleClickOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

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
    if (code !== tripCode) {
      setTripCode(code);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setShowLibrary(false);
  };

  const handleDownloadTrip = async (trip: LibraryTrip) => {
    try {
      showToast('Подготовка файла...');
      const content = await fetchGuideContent(trip.tripCode);
      if (!content) {
        showToast('Не удалось загрузить содержимое гайда');
        return;
      }
      downloadMarkdownGuide(content, trip.meta.title, trip.tripCode);
    } catch (e) {
      console.error(e);
      showToast('Ошибка при скачивании файла');
    }
  };

  const handleShareTrip = async (trip: LibraryTrip) => {
    const shareUrl = `${window.location.origin}/?join=${trip.tripCode}`;
    const tripTitle = trip.meta.title || 'Nomadic';
    const shareData = {
      title: `${tripTitle} — Nomadic`,
      text: `Присоединяйтесь к путеводителю «${tripTitle}» в Nomadic!\nКод поездки: ${trip.tripCode}\n\n`,
      url: shareUrl,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        copyToClipboard(shareUrl, 'Ссылка на поездку скопирована в буфер обмена');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        copyToClipboard(shareUrl, 'Ссылка на поездку скопирована в буфер обмена');
      }
    }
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
    <div className="min-h-screen bg-[var(--bg-color)] p-5 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] sm:p-6 sm:pt-[calc(1.5rem+env(safe-area-inset-top,0px))] md:p-12 md:pt-[calc(3rem+env(safe-area-inset-top,0px))] pb-32 md:pb-24 font-sans max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6 md:mb-12">
        <div className="flex items-center gap-3 md:gap-4 min-w-0">
          {tripCode && (
            <button 
              type="button"
              onClick={() => setShowLibrary(false)}
              className="w-10 h-10 md:w-11 md:h-11 rounded-full border border-[var(--border-color)] bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-[var(--text-color)] flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs"
              title="Назад к путеводителю"
              aria-label="Назад к путеводителю"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2 mb-1">
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[var(--text-color)] m-0">Библиотека</h1>
              {libraryCode && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(libraryCode, `Код библиотеки скопирован: ${libraryCode}`)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-[var(--highlight-bg)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--accent-color)] transition-all cursor-pointer select-none active:scale-95 shrink-0"
                  title="Нажмите, чтобы скопировать ваш код библиотеки"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span>{libraryCode}</span>
                </button>
              )}
            </div>
            <p className="text-[var(--text-muted)] text-sm md:text-base m-0 truncate">
              {userName ? `Поездки пользователя ${userName}` : 'Ваши совместные поездки'}
            </p>
          </div>
        </div>

        {/* Desktop / Tablet Add Trip Button (restored to original round design) */}
        <button 
          type="button"
          onClick={() => setIsAdding(true)}
          className="hidden md:flex bg-[var(--accent-color)] text-white w-12 h-12 rounded-full items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
          title="Добавить поездку"
          aria-label="Добавить поездку"
        >
          <Plus className="w-6 h-6" />
        </button>
      </div>

      {isLibraryLoading && libraryTrips.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 relative">
          {[1, 2, 3].map((idx) => (
            <div 
              key={idx} 
              className="h-44 rounded-2xl bg-[var(--surface-color)] border border-[var(--border-color)] animate-pulse" 
            />
          ))}
        </div>
      ) : libraryTrips.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 bg-[var(--highlight-bg)] rounded-2xl flex items-center justify-center text-[var(--text-muted)] mb-4">
            <Compass className="w-8 h-8 opacity-50" />
          </div>
          <h3 className="text-xl font-semibold text-[var(--text-color)] mb-2">Здесь пока пусто</h3>
          <p className="text-[var(--text-muted)] max-w-xs">Создайте первую поездку, загрузив путеводитель в формате Markdown.</p>
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="bg-[var(--accent-color)] text-white rounded-xl px-5 py-3 font-semibold mt-4 hover:opacity-90 active:scale-95 transition-all cursor-pointer"
          >
            Создать первую поездку
          </button>
        </div>
      ) : (
        <div 
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 relative"
        >
          {openMenuId && (
            <div 
              className="fixed inset-0 z-20 cursor-default" 
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenuId(null);
              }} 
            />
          )}
          <AnimatePresence>
            {sortedTrips.map(trip => (
              <motion.div 
                key={trip.tripCode}
                initial={{ opacity: 0, y: 24, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: "easeInOut" } }}
                transition={{ type: "spring", stiffness: 450, damping: 32, mass: 0.8 }}
                onClick={() => handleTripClick(trip.tripCode)}
                className={`pointer-events-auto transform-gpu will-change-[transform,opacity] group relative bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-6 cursor-pointer hover:shadow-lg transition-shadow ${
                  openMenuId === trip.tripCode ? 'z-[50]' : 'z-0 hover:z-10'
                }`}
              >
                <div 
                  className="absolute top-0 left-0 right-0 h-2 rounded-t-2xl pointer-events-none" 
                  style={{ backgroundColor: trip.meta.accentColor || 'var(--accent-color)' }}
                />
              <div className="mt-2 mb-4 pr-12">
                <div className="flex items-center gap-1.5 mb-1">
                  <h3 className="text-xl font-bold text-[var(--text-color)] truncate">{trip.meta.title || 'Новая поездка'}</h3>
                  {trip.meta.isLocked && (
                    <span title="Поездка закрыта для новых участников" className="text-amber-500 shrink-0">
                      <Lock className="w-4 h-4" />
                    </span>
                  )}
                  {trip.meta.hasPin && (
                    <span title="Защищено PIN-кодом" className="text-emerald-500 shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </span>
                  )}
                </div>
                {trip.meta.subtitle && (
                  <p className="text-sm text-[var(--text-muted)] truncate">{trip.meta.subtitle}</p>
                )}
              </div>
              
              <div className="absolute top-4 right-3 md:top-5 md:right-4 z-30">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId(openMenuId === trip.tripCode ? null : trip.tripCode);
                  }}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-all duration-150 border ${
                    openMenuId === trip.tripCode
                      ? 'bg-[var(--border-color)]/60 border-[var(--border-color)] text-[var(--text-color)] opacity-100 shadow-xs'
                      : 'bg-[var(--surface-color)]/80 hover:bg-[var(--border-color)]/40 border-[var(--border-color)]/60 text-[var(--text-muted)] hover:text-[var(--text-color)] opacity-90 [@media(hover:hover)]:opacity-60 [@media(hover:hover)]:group-hover:opacity-100 shadow-xs'
                  }`}
                  aria-label="Опции поездки"
                  title="Опции"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {/* 1. Outer container (positioning layer): pointer-events-none, no CSS transitions */}
                <div className="absolute right-0 mt-1.5 z-40 pointer-events-none">
                  <AnimatePresence>
                    {openMenuId === trip.tripCode && (
                      // 2. Inner container (animation layer): pointer-events-auto, transform-gpu, spring physics (anchored top)
                      <motion.div
                        {...popoverTop}
                        className="pointer-events-auto isolate transform-gpu will-change-[transform,opacity] w-52 p-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl flex flex-col gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            handleShareTrip(trip);
                          }}
                          className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                        >
                          <Share2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          <span>Поделиться</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            handleDownloadTrip(trip);
                          }}
                          className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                        >
                          <Download className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          <span>Скачать (.md)</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            setTripToUpdate(trip.tripCode);
                          }}
                          className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                        >
                          <FileEdit className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          <span>Обновить гайд</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            setTripToSecure(trip);
                          }}
                          className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                        >
                          <Shield className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          <span>Безопасность</span>
                        </button>

                        <div className="my-1 h-px bg-[var(--border-color)]/60" />

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(null);
                            setTripToDelete(trip);
                          }}
                          className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-red-500/10 text-red-500 hover:text-red-600 transition-colors cursor-pointer border-none font-medium"
                        >
                          <Trash2 className="w-4 h-4 text-red-500 shrink-0" />
                          <span>Удалить</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="flex items-center justify-between mt-auto pt-4 border-t border-[var(--border-color)]">
                <div className="text-xs text-[var(--text-muted)] font-medium">
                  {new Date(trip.addedAt).toLocaleDateString('ru-RU')}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    copyToClipboard(trip.tripCode, `Код поездки скопирован: ${trip.tripCode}`);
                  }}
                  className="text-xs font-mono bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] px-2.5 py-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer border-none flex items-center gap-1 active:scale-95"
                  title="Скопировать код поездки"
                >
                  {trip.tripCode}
                </button>
              </div>
            </motion.div>
          ))}
          </AnimatePresence>
        </div>
      )}

      {/* Mobile Floating Action Button in the thumb zone */}
      <div className="fixed bottom-[calc(32px+env(safe-area-inset-bottom,0px))] right-6 z-30 md:hidden pointer-events-none">
        <motion.button
          type="button"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 450, damping: 28 }}
          onClick={() => setIsAdding(true)}
          className="pointer-events-auto transform-gpu will-change-[transform,opacity] w-14 h-14 rounded-full bg-[var(--accent-color)] text-white shadow-xl shadow-black/25 flex items-center justify-center cursor-pointer active:scale-90 transition-transform focus:outline-none"
          title="Добавить поездку"
          aria-label="Добавить поездку"
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </motion.button>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        isOpen={!!tripToDelete}
        title="Убрать из библиотеки?"
        description={
          tripToDelete ? (
            <>
              Убрать «<strong>{tripToDelete.meta.title}</strong>»? Сами данные поездки (заметки, гайд) не удаляются с сервера, удаляется только запись в личной библиотеке. Позже её можно будет вернуть по коду <strong>{tripToDelete.tripCode}</strong>.
            </>
          ) : null
        }
        confirmLabel="Убрать"
        cancelLabel="Отмена"
        isDestructive={true}
        onClose={() => setTripToDelete(null)}
        onConfirm={confirmDelete}
      />

      <AddTripModal isOpen={isAdding} onClose={() => setIsAdding(false)} />
      
      <UpdateGuideModal 
        isOpen={!!tripToUpdate}
        tripCode={tripToUpdate || ''} 
        onClose={() => setTripToUpdate(null)} 
      />

      {tripToSecure && (
        <TripSecurityModal
          isOpen={!!tripToSecure}
          tripCode={tripToSecure.tripCode}
          tripMeta={tripToSecure.meta}
          onClose={() => setTripToSecure(null)}
        />
      )}
    </div>
  );
};