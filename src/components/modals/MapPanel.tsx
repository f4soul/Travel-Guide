// @ts-nocheck
import { useEffect, useState, useRef } from 'react';
import { useDataStore } from '../../store/useDataStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { checkGeolocationPermission } from '../../hooks/useGeolocation';
import { Check, X, Search, Navigation, Settings, ShieldAlert } from 'lucide-react';
import { APIProvider, Map, AdvancedMarker, Pin, InfoWindow, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
declare const process: any;

const API_KEY =
  process.env.GOOGLE_MAPS_PLATFORM_KEY ||
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
  '';
const hasValidKey = Boolean(API_KEY) && API_KEY !== 'YOUR_API_KEY';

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
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setTimeout(() => setIsFocused(false), 150)}
          placeholder="Поиск места..."
          className="w-full h-11 pl-10 pr-4 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl text-[var(--text-color)] text-sm shadow-lg focus:outline-none focus:border-[var(--accent-color)]"
        />
        <Search className="w-5 h-5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        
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
  const position = { lat: note.location.lat, lng: note.location.lng };
  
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

export const MapPanel = () => {
  const { notes } = useDataStore();
  const { isSelectingLocation, setIsSelectingLocation, setPendingNoteLocation, setActivePanel } = useUiStore();
  const [draftLocation, setDraftLocation] = useState<{ lat: number; lng: number; name?: string } | null>(null);
  const theme = useAppStore((state) => state.theme);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  
  // Filter notes that have locations attached
  const notesWithLocation = notes.filter((n) => n.location);

  useEffect(() => {
    if (!isSelectingLocation) setDraftLocation(null);
  }, [isSelectingLocation]);

  const { locate, locateWithFallback, isLocating } = useGeolocation();
  const [showIpWarning, setShowIpWarning] = useState(false);
  const [geoPermState, setGeoPermState] = useState<'granted' | 'denied' | 'prompt' | 'unsupported'>('prompt');

  // Check permission state on mount
  useEffect(() => {
    checkGeolocationPermission().then(setGeoPermState);
  }, []);

  const handleLocateUser = async () => {
    try {
      const result = await locateWithFallback(false);
      setUserLocation({ lat: result.lat, lng: result.lng });
      setPosition({ lat: result.lat, lng: result.lng });
      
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

  const hasInitializedPosition = useRef(false);
  useEffect(() => {
    if (hasInitializedPosition.current) return;
    hasInitializedPosition.current = true;
    if (notesWithLocation.length > 0) {
      setPosition(notesWithLocation[0].location!);
    } else {
      // Load fallback silently on mount
      import('../../hooks/useGeolocation').then(({ getFallbackLocation }) => {
         getFallbackLocation().then(fallback => {
           setPosition(prev => prev || { lat: fallback.lat, lng: fallback.lng });
         });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!hasValidKey) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[var(--bg-color)] overflow-y-auto panel-content-scroll">
        <div className="text-center max-w-sm">
          <h2 className="text-xl font-bold text-[var(--text-color)] mb-4">Требуется Google Maps API Key</h2>
          <p className="text-sm text-[var(--text-muted)] mb-4">
            Для работы Google Maps необходимо добавить API ключ:
          </p>
          <ol className="text-left text-sm text-[var(--text-color)] flex flex-col gap-2 list-decimal list-inside bg-[var(--surface-color)] p-4 rounded-xl border border-[var(--border-color)]">
            <li>Нажмите на иконку шестеренки (⚙️) в правом верхнем углу</li>
            <li>Выберите <strong>Secrets</strong></li>
            <li>Введите имя <code>GOOGLE_MAPS_PLATFORM_KEY</code> и нажмите Enter</li>
            <li>Вставьте ваш API ключ от Google Maps и нажмите Enter</li>
          </ol>
          <p className="text-xs text-[var(--text-muted)] mt-4">
            Приложение перезагрузится автоматически.
          </p>
        </div>
      </div>
    );
  }

  if (!position) {
    return (
      <div className="flex-1 flex items-center justify-center text-[var(--text-muted)] text-sm">
        Загрузка карты Google Maps...
      </div>
    );
  }

  const mapColorScheme = theme === 'dark' ? 'DARK' : 'LIGHT';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-color)] relative" data-no-swipe="true">
      <div className="flex-1 min-h-0 relative z-0">
        <APIProvider apiKey={API_KEY} version="weekly">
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

        {/* Floating Controls Bar */}
        {isSelectingLocation && (
          <div className="absolute bottom-[calc(24px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-sm z-[400]">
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
          className="absolute right-3 z-[400] flex flex-col gap-2 transition-transform duration-300 ease-in-out items-end"
          style={{ 
            bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
            transform: isSelectingLocation ? 'translateY(-136px)' : 'translateY(0)' 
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
                    <p>Доступ к геолокации запрещён. Откройте <strong>Настройки устройства → Приложения → Путеводитель</strong> и включите геолокацию.</p>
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
            className="w-11 h-11 rounded-xl bg-[var(--surface-color)] text-[var(--text-color)] shadow-md border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <Navigation className={`w-4 h-4 text-[var(--accent-color)] ${isLocating ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>


    </div>
  );
};
