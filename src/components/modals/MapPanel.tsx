import { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { inputClearBtn, popoverBottom, selectList } from '../../lib/motionPresets';
import { useDataStore, Note } from '../../store/useDataStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation, checkGeolocationPermission } from '../../hooks/useGeolocation';
import { FallbackMap } from './FallbackMap';
import {
  Check,
  X,
  Search,
  Navigation,
  ShieldAlert,
  Loader2,
  Plus,
  Minus,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Layers,
  CornerUpRight,
} from 'lucide-react';
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { scrollToAndHighlight } from '../../lib/scroll';
import { vibrate } from '../../lib/haptics';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { TravelerAvatar } from '../common/TravelerAvatar';
import { auth } from '../../lib/firebase';
import { resolveUserPhotoUrl } from '../../lib/authSync';
import { sanitizeDisplayName } from '../../lib/nameGuard';
import { isItemOwner } from '../../store/useDataStore';

const GOOGLE_MAPS_LIBRARIES: ('places')[] = ['places'];

const API_KEY = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';

function QuickJumpChipsBar({
  notesWithLocation,
  selectedNoteId,
  onSelectAll,
  onSelectNote,
}: {
  notesWithLocation: Note[];
  selectedNoteId: string | null;
  onSelectAll: () => void;
  onSelectNote: (note: Note) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const isDesktop = useIsDesktop();
  const activePanel = useUiStore((s) => s.activePanel);
  const isMapExpanded = useUiStore((s) => s.isMapExpanded);

  // Mouse drag-to-scroll state for PC
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    scrollLeft: number;
    hasDragged: boolean;
  }>({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    hasDragged: false,
  });

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollButtons();
    const ro = new ResizeObserver(updateScrollButtons);
    ro.observe(el);
    return () => ro.disconnect();
  }, [notesWithLocation.length, updateScrollButtons]);

  // Пересчитываем границы прокрутки при показе вкладки «Карта» и расширении панели
  useEffect(() => {
    if (activePanel !== 'map') return;
    updateScrollButtons();
    const t = window.setTimeout(updateScrollButtons, 260);
    return () => window.clearTimeout(t);
  }, [activePanel, isMapExpanded, updateScrollButtons]);

  // Локальная прокрутка исключительно внутри scrollRef (без нативного scrollIntoView,
  // который может сдвигать родительские overflow-hidden контейнеры за пределы экрана)
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    if (!selectedNoteId) {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }

    const btn = chipRefs.current[selectedNoteId];
    if (!btn) return;

    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    if (maxScroll <= 0) {
      if (container.scrollLeft !== 0) {
        container.scrollTo({ left: 0, behavior: 'auto' });
      }
      return;
    }

    // Если выбрана первая точка в списке — возвращаем карусель строго в начало (0px),
    // чтобы чип «Все» и первая точка были полностью видны без левой стрелки
    if (notesWithLocation[0]?.id === selectedNoteId) {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }

    // Если выбрана последняя точка — докручиваем строго до правого края
    if (notesWithLocation[notesWithLocation.length - 1]?.id === selectedNoteId) {
      container.scrollTo({ left: maxScroll, behavior: 'smooth' });
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const btnCenterInContainer =
      btnRect.left - containerRect.left + container.scrollLeft + btnRect.width / 2;
    const rawTarget = btnCenterInContainer - container.clientWidth / 2;

    const snappedTarget =
      rawTarget < 48
        ? 0
        : maxScroll - rawTarget < 48
          ? maxScroll
          : rawTarget;

    const targetScroll = Math.max(0, Math.min(maxScroll, snappedTarget));
    container.scrollTo({ left: targetScroll, behavior: 'smooth' });
  }, [selectedNoteId, notesWithLocation]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const el = scrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      hasDragged: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.isDown) return;
    e.stopPropagation();
    const el = scrollRef.current;
    if (!el) return;
    const dx = e.clientX - state.startX;
    if (Math.abs(dx) > 5) {
      state.hasDragged = true;
    }
    if (state.hasDragged) {
      e.preventDefault();
      el.scrollLeft = state.scrollLeft - dx;
    }
  };

  const endMouseDrag = () => {
    dragStateRef.current.isDown = false;
  };

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    vibrate(6);
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const step = Math.max(150, el.clientWidth * 0.6);
    const rawNext = el.scrollLeft + dir * step;
    const nextScroll =
      dir < 0 && rawNext < 48
        ? 0
        : dir > 0 && maxScroll - rawNext < 48
          ? maxScroll
          : Math.max(0, Math.min(maxScroll, rawNext));
    el.scrollTo({ left: nextScroll, behavior: 'smooth' });
  };

  // Динамическая маска краёв: на ПК/планшетах (где видны стрелки 28px) полностью освобождает
  // 30px зону под кнопкой стрелки и плавно растворяет чипы за 18px до неё, исключая наслаивание.
  const scrollMaskImage = (() => {
    if (!canScrollLeft && !canScrollRight) return 'none';
    if (isDesktop) {
      const leftStop = canScrollLeft
        ? 'transparent 0px, transparent 30px, black 48px'
        : 'black 0px';
      const rightStop = canScrollRight
        ? 'black calc(100% - 48px), transparent calc(100% - 30px), transparent 100%'
        : 'black 100%';
      return `linear-gradient(to right, ${leftStop}, ${rightStop})`;
    }
    const leftMobile = canScrollLeft ? 'transparent 0px, black 16px' : 'black 0px';
    const rightMobile = canScrollRight
      ? 'black calc(100% - 16px), transparent 100%'
      : 'black 100%';
    return `linear-gradient(to right, ${leftMobile}, ${rightMobile})`;
  })();

  return (
    <div
      className="absolute top-[60px] left-0 right-0 z-[450] pointer-events-none overflow-hidden"
      data-no-swipe="true"
    >
      <div
        className="relative w-full max-w-md md:max-w-full mx-auto px-3 flex items-center pointer-events-auto min-w-0"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
      >
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            aria-label="Прокрутить точки влево"
            className="hidden md:flex absolute left-3 z-10 w-7 h-7 rounded-lg bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] hover:border-[var(--border-hover)] text-[var(--text-color)] shadow-md items-center justify-center cursor-pointer active:scale-95 transition-all"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          ref={scrollRef}
          onScroll={updateScrollButtons}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={endMouseDrag}
          onMouseLeave={endMouseDrag}
          style={{
            touchAction: 'pan-x',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            maskImage: scrollMaskImage,
            WebkitMaskImage: scrollMaskImage,
          }}
          className="w-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar py-1 select-none cursor-grab active:cursor-grabbing"
        >
          <div className="inline-flex items-center gap-1.5 min-w-max">
            {notesWithLocation.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (dragStateRef.current.hasDragged) {
                    dragStateRef.current.hasDragged = false;
                    return;
                  }
                  onSelectAll();
                }}
                className={`shrink-0 h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-all shadow-sm cursor-pointer ${
                  selectedNoteId === null
                    ? 'bg-[var(--surface-color)]/95 text-[var(--text-color)] border-[var(--accent-color)]/50'
                    : 'bg-[var(--surface-color)]/90 backdrop-blur-md text-[var(--text-muted)] hover:text-[var(--text-color)] border-[var(--border-color)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span>Все ({notesWithLocation.length})</span>
              </button>
            )}

            {notesWithLocation.map((note) => {
              const isSelected = selectedNoteId === note.id;
              const label = note.location?.name || note.title || 'Точка';
              return (
                <button
                  key={note.id}
                  ref={(el) => {
                    chipRefs.current[note.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    if (dragStateRef.current.hasDragged) {
                      dragStateRef.current.hasDragged = false;
                      return;
                    }
                    onSelectNote(note);
                  }}
                  className={`shrink-0 h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-all shadow-sm cursor-pointer max-w-[190px] ${
                    isSelected
                      ? 'bg-[var(--accent-color)] text-white border-[var(--accent-color)] shadow-md'
                      : 'bg-[var(--surface-color)]/92 backdrop-blur-md text-[var(--text-color)] border-[var(--border-color)] hover:border-[var(--border-hover)]'
                  }`}
                >
                  <MapPin
                    className={`w-3 h-3 shrink-0 ${
                      isSelected ? 'text-white' : 'text-[var(--accent-color)]'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            aria-label="Прокрутить точки вправо"
            className="hidden md:flex absolute right-3 z-10 w-7 h-7 rounded-lg bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] hover:border-[var(--border-hover)] text-[var(--text-color)] shadow-md items-center justify-center cursor-pointer active:scale-95 transition-all"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function MapSearchBox({
  onPlaceSelect,
}: {
  onPlaceSelect: (location: { lat: number; lng: number; name?: string }) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const sessionTokenRef = useRef<any>(null);

  useEffect(() => {
    if (!placesLib || !input.trim()) {
      setSuggestions([]);
      return;
    }
    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    const timer = setTimeout(() => {
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: sessionTokenRef.current,
        locationBias: map?.getBounds() || undefined,
      })
        .then((res: any) => {
          setSuggestions(res.suggestions || []);
        })
        .catch((err: any) => console.warn('Autocomplete Error', err));
    }, 400);

    return () => clearTimeout(timer);
  }, [input, placesLib, map]);

  const handleSelect = async (suggestion: any) => {
    if (!placesLib) return;
    const placeId = suggestion.placePrediction.placeId;

    try {
      const place = new placesLib.Place({ id: placeId });
      await place.fetchFields({ fields: ['location', 'displayName'] });

      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        onPlaceSelect({
          lat,
          lng,
          name: place.displayName || suggestion.placePrediction.text.text,
        });
        map?.panTo({ lat, lng });
        map?.setZoom(15);
      }
    } catch (err) {
      console.warn('Place details error', err);
    }

    setInput(suggestion.placePrediction.text.text || '');
    setSuggestions([]);
    setIsFocused(false);
    sessionTokenRef.current = null;
  };

  return (
    <div className="absolute top-3 left-3 right-3 max-w-md mx-auto z-[500] pointer-events-auto">
      <div className="relative">
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setTimeout(() => setIsFocused(false), 150)}
          placeholder="Поиск места или адреса..."
          className="w-full h-[42px] pl-9 pr-9 bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] rounded-xl text-[var(--text-color)] placeholder:text-[var(--text-muted)] text-sm shadow-md focus:outline-none focus:border-[var(--accent-color)] focus:ring-2 focus:ring-[var(--accent-color)]/15 transition-all"
        />
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />

        <AnimatePresence initial={false}>
          {input && (
            <motion.button
              key="clear-map-search"
              {...inputClearBtn}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setInput('');
                setSuggestions([]);
              }}
              className="absolute right-2 inset-y-0 my-auto w-7 h-7 text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-full border-none bg-transparent flex items-center justify-center cursor-pointer"
              title="Очистить"
            >
              <X className="w-4 h-4" />
            </motion.button>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isFocused && suggestions.length > 0 && (
            <motion.div
              {...selectList}
              className="absolute top-full left-0 right-0 mt-1.5 bg-[var(--surface-color)]/98 backdrop-blur-md border border-[var(--border-color)] rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[55vh] overflow-y-auto"
            >
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="px-3.5 py-2.5 text-left hover:bg-[var(--highlight-bg)] transition-colors border-b border-[var(--border-color)]/60 last:border-0 flex items-center gap-2.5 cursor-pointer"
                  onClick={() => handleSelect(s)}
                >
                  <div className="shrink-0 w-7 h-7 rounded-lg bg-[var(--highlight-bg)] flex items-center justify-center text-[var(--accent-color)]">
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-sm font-medium text-[var(--text-color)] truncate">
                    {s.placePrediction.text.text}
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const ChangeView = ({ center }: { center: { lat: number; lng: number } | null }) => {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.panTo(center);
    }
  }, [center, map]);
  return null;
};

const FitBoundsController = ({
  trigger,
  notesWithLocation,
}: {
  trigger: number;
  notesWithLocation: Note[];
}) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !trigger || notesWithLocation.length === 0) return;
    if (notesWithLocation.length === 1) {
      const loc = notesWithLocation[0].location!;
      map.panTo({ lat: loc.lat, lng: loc.lng });
      map.setZoom(15);
      return;
    }
    const gMaps = (window as any).google?.maps;
    if (gMaps?.LatLngBounds) {
      const bounds = new gMaps.LatLngBounds();
      notesWithLocation.forEach((n) => {
        if (n.location) bounds.extend({ lat: n.location.lat, lng: n.location.lng });
      });
      map.fitBounds(bounds, 56);
    }
  }, [trigger, notesWithLocation, map]);
  return null;
};

function NoteMarker({
  note,
  isSelected,
  onSelect,
}: {
  note: Note;
  isSelected: boolean;
  onSelect: (note: Note) => void;
}) {
  const position = { lat: note.location!.lat, lng: note.location!.lng };

  return (
    <AdvancedMarker
      position={position}
      onClick={() => onSelect(note)}
      title={note.location?.name || note.title}
      zIndex={isSelected ? 150 : 50}
    >
      <div
        className={`transition-transform duration-200 ${
          isSelected ? 'scale-125 -translate-y-0.5' : 'hover:scale-110'
        }`}
      >
        <Pin
          background="var(--accent-color)"
          glyphColor="#fff"
          borderColor={isSelected ? '#ffffff' : 'transparent'}
        />
      </div>
    </AdvancedMarker>
  );
}

const GoogleMapZoomControl = () => {
  const map = useMap();
  const [zoom, setZoom] = useState(map?.getZoom() || 13);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('zoom_changed', () => {
      setZoom(map.getZoom() as number);
    });
    return () => {
      if (listener && typeof listener.remove === 'function') {
        listener.remove();
      } else {
        (window as any).google?.maps?.event?.removeListener(listener);
      }
    };
  }, [map]);

  const maxZoom = 21;
  const minZoom = 0;

  return (
    <div className="absolute right-3 w-10 z-[400] flex flex-col bg-[var(--surface-color)]/95 backdrop-blur-md rounded-xl shadow-md border border-[var(--border-color)] overflow-hidden top-1/2 -translate-y-1/2 transition-transform duration-200">
      <button
        type="button"
        onClick={() => map?.setZoom((map.getZoom() || 13) + 1)}
        disabled={zoom >= maxZoom}
        aria-label="Приблизить карту"
        className="w-10 h-10 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Plus className="w-4 h-4" />
      </button>
      <div className="h-[1px] w-full bg-[var(--border-color)]" />
      <button
        type="button"
        onClick={() => map?.setZoom((map.getZoom() || 13) - 1)}
        disabled={zoom <= minZoom}
        aria-label="Отдалить карту"
        className="w-10 h-10 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Minus className="w-4 h-4" />
      </button>
    </div>
  );
};

export const MapPanel = () => {
  const { notes } = useDataStore();
  const isSelectingLocation = useUiStore((s) => s.isSelectingLocation);
  const setIsSelectingLocation = useUiStore((s) => s.setIsSelectingLocation);
  const setPendingNoteLocation = useUiStore((s) => s.setPendingNoteLocation);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const closePanel = useUiStore((s) => s.closePanel);

  const [draftLocation, setDraftLocation] = useState<{
    lat: number;
    lng: number;
    name?: string;
  } | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [fitBoundsTrigger, setFitBoundsTrigger] = useState(0);

  const theme = useAppStore((state) => state.theme);
  const userUid = useAppStore((state) => state.userUid);
  const userName = useAppStore((state) => state.userName);
  const userPhotoUrl = useAppStore((state) => state.userPhotoUrl);
  const userAvatarPreset = useAppStore((state) => state.userAvatarPreset);
  const effectiveUserPhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);
  const setGlobalLocation = useAppStore((state) => state.setGlobalLocation);
  const globalLocation = useAppStore((state) => state.globalLocation);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(() => {
    return globalLocation ? { lat: globalLocation.lat, lng: globalLocation.lng } : null;
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(() => {
    return globalLocation ? { lat: globalLocation.lat, lng: globalLocation.lng } : null;
  });

  const notesWithLocation = notes.filter((n) => n.location);
  const selectedNote = notesWithLocation.find((n) => n.id === selectedNoteId) || null;

  useEffect(() => {
    if (!isSelectingLocation) setDraftLocation(null);
    if (isSelectingLocation) setSelectedNoteId(null);
  }, [isSelectingLocation]);

  const { locateWithFallback, isLocating } = useGeolocation();
  const [showIpWarning, setShowIpWarning] = useState(false);
  const [geoPermState, setGeoPermState] = useState<
    'granted' | 'denied' | 'prompt' | 'unsupported'
  >('prompt');

  const [showFirstTimeGeoPrompt, setShowFirstTimeGeoPrompt] = useState(() => {
    if (typeof window === 'undefined') return false;
    const asked = localStorage.getItem('nomadic_geo_asked');
    return !asked && !globalLocation;
  });

  useEffect(() => {
    checkGeolocationPermission().then(setGeoPermState);
  }, []);

  const handleLocateUser = async () => {
    try {
      setShowFirstTimeGeoPrompt(false);
      try {
        localStorage.setItem('nomadic_geo_asked', 'true');
      } catch {}
      vibrate(10);
      const result = await locateWithFallback(false);
      vibrate([10, 30, 10]);
      setUserLocation({ lat: result.lat, lng: result.lng });
      setPosition({ lat: result.lat, lng: result.lng });
      setGlobalLocation(result);

      if (result.gpsDenied || result.source === 'ip') {
        const permState = await checkGeolocationPermission();
        setGeoPermState(permState);

        if (window.matchMedia('(display-mode: standalone)').matches) {
          if (!sessionStorage.getItem('ip_warning_shown_map')) {
            setShowIpWarning(true);
            sessionStorage.setItem('ip_warning_shown_map', 'true');
          }
        }
      } else {
        setShowIpWarning(false);
        setGeoPermState('granted');
        try {
          localStorage.setItem('nomadic_geo_granted', 'true');
        } catch {}
      }
    } catch (err: any) {
      import('../../lib/toast').then(({ showToast }) => {
        showToast(err.message || 'Нет доступа к геолокации');
      });
      if (!position) {
        import('../../hooks/useGeolocation').then(({ getFallbackLocation }) => {
          getFallbackLocation().then((fallback) => {
            setPosition({ lat: fallback.lat, lng: fallback.lng });
          });
        });
      }
    }
  };

  const mapProvider = useAppStore((state) => state.mapProvider);

  const hasInitializedPosition = useRef(false);
  useEffect(() => {
    if (hasInitializedPosition.current) return;
    hasInitializedPosition.current = true;

    if (globalLocation) {
      setPosition({ lat: globalLocation.lat, lng: globalLocation.lng });
      setUserLocation({ lat: globalLocation.lat, lng: globalLocation.lng });
    } else if (notesWithLocation.length > 0) {
      setPosition(notesWithLocation[notesWithLocation.length - 1].location!);
    } else {
      import('../../hooks/useGeolocation').then(({ getFallbackLocation }) => {
        getFallbackLocation().then((fallback) => {
          setPosition((prev) => prev || { lat: fallback.lat, lng: fallback.lng });
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalLocation, notesWithLocation]);

  const handleOpenNoteSection = (note: Note) => {
    if (!note.sectionId) return;
    vibrate(8);
    const isDesktopSplit = typeof window !== 'undefined' && window.innerWidth >= 1024;
    if (!isDesktopSplit) {
      closePanel();
    }
    setTimeout(
      () => {
        const el =
          document.getElementById(note.sectionId!) ||
          document.querySelector(`[data-legacy-id="${note.sectionId}"]`);
        if (el) {
          scrollToAndHighlight(el as HTMLElement, 100);
        }
      },
      isDesktopSplit ? 20 : 150
    );
  };

  if (!position || mapProvider === 'pending') {
    return (
      <div className="flex-1 flex items-center justify-center text-[var(--text-muted)] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Загрузка карт...
      </div>
    );
  }

  const mapColorScheme = theme === 'dark' ? 'DARK' : 'LIGHT';
  const hasBottomSheetCard = Boolean(
    isSelectingLocation || showFirstTimeGeoPrompt || selectedNote
  );

  return (
    <div
      className="flex-1 flex flex-col min-h-0 bg-[var(--bg-color)] relative"
      data-no-swipe="true"
    >
      <div className="flex-1 min-h-0 relative z-0">
        {mapProvider === 'leaflet' ? (
          <FallbackMap
            position={position}
            userLocation={userLocation}
            notesWithLocation={notesWithLocation}
            isSelectingLocation={isSelectingLocation}
            draftLocation={draftLocation}
            setDraftLocation={setDraftLocation}
            setPosition={setPosition}
            selectedNoteId={selectedNoteId}
            onSelectNote={(id) => {
              if (id) vibrate(8);
              setSelectedNoteId(id);
            }}
            fitBoundsTrigger={fitBoundsTrigger}
          />
        ) : (
          <APIProvider apiKey={API_KEY} libraries={GOOGLE_MAPS_LIBRARIES} version="weekly">
            <Map
              defaultCenter={position}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              colorScheme={mapColorScheme}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{
                width: '100%',
                height: '100%',
                cursor: isSelectingLocation ? 'crosshair' : 'default',
              }}
              disableDefaultUI={true}
              keyboardShortcuts={false}
              gestureHandling={'greedy'}
              onClick={(e) => {
                if (isSelectingLocation && e.detail.latLng) {
                  setDraftLocation({
                    lat: e.detail.latLng.lat,
                    lng: e.detail.latLng.lng,
                    name: 'Выбранная точка',
                  });
                } else {
                  setSelectedNoteId(null);
                }
              }}
            >
              <MapSearchBox
                onPlaceSelect={(loc) => {
                  if (isSelectingLocation) {
                    setDraftLocation(loc);
                  } else {
                    setPosition(loc);
                  }
                }}
              />
              <ChangeView center={position} />
              <FitBoundsController
                trigger={fitBoundsTrigger}
                notesWithLocation={notesWithLocation}
              />
              <GoogleMapZoomControl />

              {/* User Location Marker */}
              {userLocation && (
                <AdvancedMarker position={userLocation} zIndex={100}>
                  <div className="w-4 h-4 bg-blue-500 rounded-full border-2 border-white shadow-lg ring-4 ring-blue-500/30 animate-pulse"></div>
                </AdvancedMarker>
              )}

              {/* Draft Location Marker */}
              {isSelectingLocation && draftLocation && (
                <AdvancedMarker position={draftLocation} zIndex={200}>
                  <Pin background="#22c55e" glyphColor="#fff" borderColor="transparent" />
                </AdvancedMarker>
              )}

              {/* Trip Note Markers */}
              {notesWithLocation.map((note) => (
                <NoteMarker
                  key={note.id}
                  note={note}
                  isSelected={selectedNoteId === note.id}
                  onSelect={(n) => {
                    vibrate(8);
                    setSelectedNoteId(n.id);
                    if (n.location) {
                      setPosition({ lat: n.location.lat, lng: n.location.lng });
                    }
                  }}
                />
              ))}
            </Map>
          </APIProvider>
        )}

        {/* Horizontal Quick-Jump Chips Bar (Touch + Mouse Drag + Wheel + Arrow Buttons) */}
        {!isSelectingLocation && notesWithLocation.length > 0 && (
          <QuickJumpChipsBar
            notesWithLocation={notesWithLocation}
            selectedNoteId={selectedNoteId}
            onSelectAll={() => {
              vibrate(8);
              setSelectedNoteId(null);
              setFitBoundsTrigger((c) => c + 1);
            }}
            onSelectNote={(note) => {
              vibrate(8);
              setSelectedNoteId(note.id);
              if (note.location) {
                setPosition({ lat: note.location.lat, lng: note.location.lng });
              }
            }}
          />
        )}

        {/* Empty State Hint Pill when Trip Has 0 Geo-Notes */}
        {!isSelectingLocation &&
          notesWithLocation.length === 0 &&
          !showFirstTimeGeoPrompt && (
            <div className="absolute top-[60px] left-3 right-3 max-w-md mx-auto z-[440] pointer-events-none flex justify-center">
              <button
                type="button"
                onClick={() => {
                  vibrate(8);
                  setActivePanel('notes');
                }}
                className="pointer-events-auto h-7 px-3 rounded-lg bg-[var(--surface-color)]/90 backdrop-blur-md border border-[var(--border-color)] hover:border-[var(--border-hover)] shadow-sm text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MapPin className="w-3 h-3 text-[var(--accent-color)] shrink-0" />
                <span>Прикрепляйте геометки в разделе «Заметки»</span>
                <ChevronRight className="w-3 h-3 opacity-60" />
              </button>
            </div>
          )}

        {/* Floating Controls Bar for Selecting Location */}
        <AnimatePresence>
          {isSelectingLocation && (
            <motion.div
              key="location-picker-card"
              {...popoverBottom}
              className="absolute left-3 right-3 max-w-md mx-auto z-[460] pointer-events-auto"
              style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] rounded-2xl p-3.5 shadow-xl">
                <p className="text-sm font-bold text-[var(--text-color)] mb-0.5 text-center">
                  Выбор геопозиции
                </p>
                <p className="text-xs text-[var(--text-muted)] mb-3 text-center">
                  Нажмите на карту или воспользуйтесь поиском сверху
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSelectingLocation(false);
                      setActivePanel('notes');
                    }}
                    className="flex-1 h-[42px] flex items-center justify-center gap-1.5 rounded-xl bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-medium hover:bg-[var(--border-color)] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" /> Отмена
                  </button>
                  <button
                    type="button"
                    disabled={!draftLocation}
                    onClick={() => {
                      if (draftLocation) {
                        setPendingNoteLocation(draftLocation);
                        setIsSelectingLocation(false);
                        setActivePanel('notes');
                      }
                    }}
                    className="flex-1 h-[42px] flex items-center justify-center gap-1.5 rounded-xl bg-[#22c55e] text-white text-sm font-semibold hover:bg-[#16a34a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Готово
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Native Monolithic Spring Bottom Card for Selected Note */}
        <AnimatePresence>
          {!isSelectingLocation && selectedNote && selectedNote.location && (
            <motion.div
              key={selectedNote.id}
              {...popoverBottom}
              className="absolute left-3 right-3 max-w-md mx-auto z-[460] pointer-events-auto transform-gpu"
              style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="bg-[var(--surface-color)]/96 backdrop-blur-md border border-[var(--border-color)] rounded-2xl p-3.5 shadow-2xl">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[var(--accent-color)]/12 border border-[var(--accent-color)]/20 flex items-center justify-center text-[var(--accent-color)] shrink-0 mt-0.5">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[var(--text-color)] leading-snug truncate">
                        {selectedNote.location.name || selectedNote.title || 'Локация заметки'}
                      </h4>
                      {selectedNote.title &&
                        selectedNote.location.name &&
                        selectedNote.title !== selectedNote.location.name && (
                          <p className="text-[11px] font-medium text-[var(--text-muted)] truncate mt-0.5">
                            {selectedNote.title}
                          </p>
                        )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedNoteId(null)}
                    aria-label="Закрыть карточку точки"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedNote.text && (
                  <p className="text-xs text-[var(--text-color)]/90 mt-2 line-clamp-2 leading-relaxed whitespace-pre-wrap">
                    {selectedNote.text}
                  </p>
                )}

                <div className="mt-3 pt-2.5 border-t border-[var(--border-color)]/70 flex items-center justify-between gap-2">
                  {/* Author info */}
                  {(() => {
                    const isSelectedOwner =
                      isItemOwner(selectedNote, userUid, userName) ||
                      (!selectedNote.authorId &&
                        Boolean(
                          selectedNote.authorName &&
                            userName &&
                            selectedNote.authorName.trim().toLowerCase() ===
                              userName.trim().toLowerCase()
                        ));
                    const displayPhotoUrl = isSelectedOwner
                      ? effectiveUserPhotoUrl || selectedNote.authorPhotoUrl
                      : selectedNote.authorPhotoUrl;
                    const displayPreset = isSelectedOwner
                      ? userAvatarPreset || selectedNote.authorAvatarPreset
                      : selectedNote.authorAvatarPreset;
                    const rawName =
                      isSelectedOwner && userName
                        ? userName
                        : selectedNote.authorName || (isSelectedOwner ? 'Вы' : 'Путешественник');
                    const displayAuthorName = sanitizeDisplayName(
                      rawName,
                      isSelectedOwner ? 'Вы' : 'Путешественник'
                    );
                    const avatarSeed = isSelectedOwner
                      ? userUid || selectedNote.authorId || displayAuthorName
                      : selectedNote.authorId || displayAuthorName;

                    return (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <TravelerAvatar
                          photoUrl={displayPhotoUrl}
                          preset={displayPreset}
                          seed={avatarSeed}
                          alt={displayAuthorName}
                          className="w-5 h-5 shadow-2xs shrink-0"
                          roundedClassName="rounded-md"
                        />
                        <span className="text-[11px] font-semibold text-[var(--text-color)]/90 truncate">
                          {displayAuthorName}
                        </span>
                        {isSelectedOwner && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--accent-color)]/15 text-[var(--accent-color)] font-semibold shrink-0">
                            Вы
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${selectedNote.location.lat},${selectedNote.location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-lg bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] text-xs font-medium flex items-center gap-1 transition-colors no-underline"
                    >
                      <span>Маршрут</span>
                      <CornerUpRight className="w-3 h-3 text-[var(--text-muted)]" />
                    </a>

                    {selectedNote.sectionId && (
                      <button
                        type="button"
                        onClick={() => handleOpenNoteSection(selectedNote)}
                        className="h-7 px-2.5 rounded-lg bg-[var(--accent-color)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1 transition-opacity cursor-pointer"
                      >
                        <span>К разделу</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Bottom Locate Button & IP Warning */}
        <div
          className="absolute right-3 z-[400] flex flex-col gap-2 transition-transform duration-300 ease-out items-end"
          style={{
            bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
            transform: hasBottomSheetCard ? 'translateY(-152px)' : 'translateY(0)',
          }}
        >
          {showIpWarning && (
            <div className="bg-yellow-500/10 backdrop-blur-md border border-yellow-500/20 rounded-xl p-3 text-xs text-yellow-600 dark:text-yellow-400 leading-relaxed shadow-lg max-w-[240px]">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium mb-1">Приблизительное местоположение</p>
                  {geoPermState === 'denied' ? (
                    <p>
                      Доступ к геолокации запрещён. Откройте{' '}
                      <strong>Настройки устройства → Приложения → Nomadic</strong> и включите
                      геолокацию.
                    </p>
                  ) : (
                    <p>Показано местоположение по IP. Нажмите кнопку ниже для точного GPS.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLocateUser}
            disabled={isLocating}
            title="Моё местоположение"
            aria-label="Определить моё местоположение"
            className="w-10 h-10 rounded-xl bg-[var(--surface-color)]/95 backdrop-blur-md text-[var(--text-color)] shadow-md border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <Navigation
              className={`w-4 h-4 text-[var(--accent-color)] ${
                isLocating ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>

        {/* First time in-map permission prompt for new users */}
        <AnimatePresence>
          {showFirstTimeGeoPrompt && (
            <motion.div
              {...popoverBottom}
              className="absolute left-3 right-3 max-w-sm mx-auto z-[450] pointer-events-auto transform-gpu"
              style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] rounded-2xl p-4 shadow-2xl flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[var(--highlight-bg)] flex items-center justify-center shrink-0 mt-0.5">
                    <Navigation className="w-4 h-4 text-[var(--accent-color)]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-[var(--text-color)]">
                      Включить геопозицию?
                    </h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                      Чтобы видеть ваше положение на карте маршрута и находить интересные места
                      рядом.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirstTimeGeoPrompt(false);
                      try {
                        localStorage.setItem('nomadic_geo_asked', 'true');
                      } catch {}
                    }}
                    className="flex-1 h-[42px] px-3 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-color)] bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] rounded-xl transition-colors cursor-pointer border-none"
                  >
                    Не сейчас
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirstTimeGeoPrompt(false);
                      try {
                        localStorage.setItem('nomadic_geo_asked', 'true');
                      } catch {}
                      handleLocateUser();
                    }}
                    className="flex-1 h-[42px] px-3 text-xs font-semibold text-white bg-[var(--accent-color)] hover:opacity-90 rounded-xl transition-all shadow-sm cursor-pointer border-none"
                  >
                    Разрешить доступ
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
