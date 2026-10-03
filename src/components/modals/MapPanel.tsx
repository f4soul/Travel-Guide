import { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore } from '../../store/useDataStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { checkGeolocationPermission } from '../../hooks/useGeolocation';
import { FallbackMap } from './FallbackMap';
import { Check, X, Search, Navigation, ShieldAlert, Loader2, Plus, Minus, ChevronRight } from 'lucide-react';
import { APIProvider, Map, AdvancedMarker, Pin, InfoWindow, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { scrollToAndHighlight } from '../../lib/scroll';
import { vibrate } from '../../lib/haptics';

const GOOGLE_MAPS_LIBRARIES: ('places')[] = ['places'];

const API_KEY =
  (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY ||
  '';

// Component to handle map re-centering

function MapSearchBox({ onPlaceSelect }: { onPlaceSelect: (location: {lat: number, lng: number, name?: string}) => void }) {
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
    
    // Simple debounce
    const timer = setTimeout(() => {
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: sessionTokenRef.current,
        locationBias: map?.getBounds() || undefined,
      }).then((res: any) => {
        setSuggestions(res.suggestions || []);
      }).catch((err: any) => console.warn("Autocomplete Error", err));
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
        onPlaceSelect({ lat, lng, name: place.displayName || suggestion.placePrediction.text.text });
        map?.panTo({ lat, lng });
        map?.setZoom(15);
      }
    } catch (err) {
      console.warn("Place details error", err);
    }
    
    setInput(suggestion.placePrediction.text.text || '');
    setSuggestions([]);
    setIsFocused(false);
    sessionTokenRef.current = null; // reset session
  };

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-sm z-[500]">
      <div className="relative">
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={input}
          onChange={e => setInput(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setTimeout(() => setIsFocused(false), 150)}
          placeholder="Поиск места..."
          className="w-full h-11 pl-10 pr-10 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl text-[var(--text-color)] text-sm shadow-lg focus:outline-none focus:border-[var(--accent-color)]"
        />
        <Search className="w-5 h-5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />

        {/* Custom clear button (native webkit cancel button is hidden globally) */}
        {input && (
          <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); setInput(''); }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-full border-none bg-transparent flex items-center justify-center cursor-pointer"
            title="Очистить"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        
        {/* Dropdown */}
        {isFocused && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-lg overflow-hidden flex flex-col">
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                className="px-4 py-3 text-left hover:bg-[var(--highlight-bg)] transition-colors border-b border-[var(--border-color)] last:border-0"
                onClick={() => handleSelect(s)}
              >
                <div className="text-sm font-medium text-[var(--text-color)]">{s.placePrediction.text.text}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Component to handle map re-centering
const ChangeView = ({ center }: { center: { lat: number; lng: number } | null }) => {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.panTo(center);
    }
  }, [center, map]);
  return null;
};

function NoteMarker({ note }: { note: any }) {
  const [open, setOpen] = useState(false);
  const closePanel = useUiStore((s) => s.closePanel);
  const position = { lat: note.location.lat, lng: note.location.lng };
  
  const handleOpenSection = () => {
    if (!note.sectionId) return;
    setOpen(false);
    closePanel();
    setTimeout(() => {
      const el = document.getElementById(note.sectionId) || document.querySelector(`[data-legacy-id="${note.sectionId}"]`);
      if (el) {
        scrollToAndHighlight(el as HTMLElement, 100);
      }
    }, 150);
  };
  
  return (
    <>
      <AdvancedMarker position={position} onClick={() => setOpen(!open)} title={note.title}>
        <Pin background="var(--accent-color)" glyphColor="#fff" borderColor="transparent" />
      </AdvancedMarker>
      {open && (
        <InfoWindow position={position} onCloseClick={() => setOpen(false)} headerDisabled={true}>
          <div className="p-1 max-w-[220px] font-sans text-left mt-1">
            <div className="font-bold text-sm text-gray-900">{note.title}</div>
            <div className="text-xs text-gray-700 mt-1 whitespace-pre-wrap line-clamp-3">{note.text}</div>
            {note.sectionId && (
              <button
                type="button"
                onClick={handleOpenSection}
                className="mt-2 w-full text-left text-xs text-[var(--accent-color)] hover:underline flex items-center justify-between font-medium cursor-pointer bg-transparent border-0 p-0"
              >
                <span>Открыть секцию гида</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="text-[10px] text-gray-500 mt-2 flex items-center justify-between border-t pt-1 border-gray-200">
              <span>Автор: {note.authorName}</span>
              {note.updatedAt && <span>{new Date(note.updatedAt).toLocaleDateString()}</span>}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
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
    <div 
      className="absolute right-3.5 w-12 z-[400] flex flex-col bg-[var(--surface-color)] rounded-[16px] shadow-lg border border-[var(--border-color)] overflow-hidden top-1/2 -translate-y-1/2 transition-transform duration-200"
    >
      <button 
        type="button"
        onClick={() => map?.setZoom((map.getZoom() || 13) + 1)}
        disabled={zoom >= maxZoom}
        aria-label="Приблизить карту"
        className="w-12 h-12 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Plus className="w-5 h-5" />
      </button>
      <div className="h-[1px] w-full bg-[var(--border-color)]" />
      <button 
        type="button"
        onClick={() => map?.setZoom((map.getZoom() || 13) - 1)}
        disabled={zoom <= minZoom}
        aria-label="Отдалить карту"
        className="w-12 h-12 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Minus className="w-5 h-5" />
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
  const [draftLocation, setDraftLocation] = useState<{ lat: number; lng: number; name?: string } | null>(null);
  const theme = useAppStore((state) => state.theme);
  const setGlobalLocation = useAppStore((state) => state.setGlobalLocation);
  const globalLocation = useAppStore((state) => state.globalLocation);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(() => {
    return globalLocation ? { lat: globalLocation.lat, lng: globalLocation.lng } : null;
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(() => {
    return globalLocation ? { lat: globalLocation.lat, lng: globalLocation.lng } : null;
  });
  
  // Filter notes that have locations attached
  const notesWithLocation = notes.filter((n) => n.location);

  useEffect(() => {
    if (!isSelectingLocation) setDraftLocation(null);
  }, [isSelectingLocation]);

  const { locateWithFallback, isLocating } = useGeolocation();
  const [showIpWarning, setShowIpWarning] = useState(false);
  const [geoPermState, setGeoPermState] = useState<'granted' | 'denied' | 'prompt' | 'unsupported'>('prompt');

  // One-time contextual prompt for new users in the Map tab
  const [showFirstTimeGeoPrompt, setShowFirstTimeGeoPrompt] = useState(() => {
    if (typeof window === 'undefined') return false;
    const asked = localStorage.getItem('nomadic_geo_asked');
    return !asked && !globalLocation;
  });

  // Check permission state on mount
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
        // Re-check permission state after attempt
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
           getFallbackLocation().then(fallback => {
             setPosition({ lat: fallback.lat, lng: fallback.lng });
           });
        });
      }
    }
  };

  const mapProvider = useAppStore(state => state.mapProvider);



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
      // Load fallback silently on mount
      import('../../hooks/useGeolocation').then(({ getFallbackLocation }) => {
         getFallbackLocation().then(fallback => {
           setPosition(prev => prev || { lat: fallback.lat, lng: fallback.lng });
         });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalLocation, notesWithLocation]);

  

  if (!position || mapProvider === 'pending') {
    return (
      <div className="flex-1 flex items-center justify-center text-[var(--text-muted)] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Загрузка карт...
      </div>
    );
  }

  const mapColorScheme = theme === 'dark' ? 'DARK' : 'LIGHT';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-color)] relative" data-no-swipe="true">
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
          />
        ) : (
          <APIProvider apiKey={API_KEY} libraries={GOOGLE_MAPS_LIBRARIES} version="weekly">
            <Map
              defaultCenter={position}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              colorScheme={mapColorScheme}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%', cursor: isSelectingLocation ? 'crosshair' : 'default' }}
              disableDefaultUI={true}
              keyboardShortcuts={false}
              gestureHandling={'greedy'}
              onClick={(e) => {
                if (isSelectingLocation && e.detail.latLng) {
                  setDraftLocation({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng, name: "Выбранная точка" });
                }
              }}
            >
              <MapSearchBox onPlaceSelect={(loc) => { if (isSelectingLocation) { setDraftLocation(loc); } else { setPosition(loc); } }} />
              <ChangeView center={position} />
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
                <NoteMarker key={note.id} note={note} />
              ))}
            </Map>
          </APIProvider>
        )}

        {/* Floating Controls Bar */}
        {isSelectingLocation && (
          <div 
            className="absolute left-1/2 -translate-x-1/2 w-[calc(100%-28px)] max-w-sm z-[400]"
            style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="bg-[var(--surface-color)]/95 backdrop-blur-sm border border-[var(--border-color)] rounded-xl p-3 shadow-lg">
              <p className="text-sm font-semibold text-[var(--text-color)] mb-1 text-center">Выбор геопозиции</p>
              <p className="text-xs text-[var(--text-muted)] mb-3 text-center">Нажмите на карту или найдите место.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsSelectingLocation(false);
                    setActivePanel('notes');
                  }}
                  className="flex-1 h-10 flex items-center justify-center gap-1.5 rounded-lg bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-medium hover:bg-[var(--border-color)] transition-colors"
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
                  className="flex-1 h-10 flex items-center justify-center gap-1.5 rounded-lg bg-[#22c55e] text-white text-sm font-medium hover:bg-[#16a34a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" /> Готово
                </button>
              </div>
            </div>
          </div>
        )}

        <div 
          className="absolute right-3.5 z-[400] flex flex-col gap-2 transition-transform duration-300 ease-in-out items-end"
          style={{ 
            bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
            transform: isSelectingLocation 
              ? 'translateY(-140px)' 
              : (showFirstTimeGeoPrompt ? 'translateY(-130px)' : 'translateY(0)')
          }}
        >
          {/* IP Warning */}
          {showIpWarning && (
            <div className="bg-yellow-500/10 backdrop-blur-md border border-yellow-500/20 rounded-xl p-3 text-xs text-yellow-600 dark:text-yellow-400 leading-relaxed shadow-lg max-w-[240px]">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium mb-1">Приблизительное местоположение</p>
                  {geoPermState === 'denied' ? (
                    <p>Доступ к геолокации запрещён. Откройте <strong>Настройки устройства → Приложения → Nomadic</strong> и включите геолокацию.</p>
                  ) : (
                    <p>Показано местоположение по IP. Нажмите кнопку ниже для точного GPS.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Locate Button */}
          <button
            type="button"
            onClick={handleLocateUser}
            disabled={isLocating}
            title="Моё местоположение"
            aria-label="Определить моё местоположение"
            className="w-12 h-12 rounded-[16px] bg-[var(--surface-color)] text-[var(--text-color)] shadow-lg border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <Navigation className={`w-5 h-5 text-[var(--accent-color)] ${isLocating ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* First time in-map permission prompt for new users */}
        <AnimatePresence>
          {showFirstTimeGeoPrompt && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: 'easeInOut' } }}
              transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }}
              className="absolute left-1/2 -translate-x-1/2 w-[calc(100%-28px)] max-w-sm z-[450] pointer-events-auto"
              style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] rounded-2xl p-4 shadow-2xl flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[var(--highlight-bg)] flex items-center justify-center shrink-0 mt-0.5">
                    <Navigation className="w-5 h-5 text-[var(--accent-color)]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-[var(--text-color)]">Включить геопозицию?</h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                      Чтобы видеть ваше положение на карте маршрута и находить интересные места рядом.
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
                    className="flex-1 py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-color)] bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] rounded-xl transition-colors cursor-pointer border-none"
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
                    className="flex-1 py-2.5 px-3 text-xs font-semibold text-white bg-[var(--accent-color)] hover:opacity-90 rounded-xl transition-all shadow-sm cursor-pointer border-none"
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
