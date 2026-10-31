import { useState, useEffect, useRef } from 'react';
import { Search, MapPin, Loader2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { selectList } from '../../lib/motionPresets';

interface OSMSearchBoxProps {
  onPlaceSelect: (location: { lat: number; lng: number; name?: string }) => void;
}

export function OSMSearchBox({ onPlaceSelect }: OSMSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim() || query.trim().length < 3) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const controller = new AbortController();
    const delayFn = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5&addressdetails=1`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setResults(data);
      } catch (e: any) {
        if (e.name !== 'AbortError') {
          console.error("OSM Search Error", e);
        }
      } finally {
        setIsLoading(false);
      }
    }, 450);

    return () => {
      clearTimeout(delayFn);
      controller.abort();
    };
  }, [query]);

  // Handle outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="absolute top-3 left-3 right-3 max-w-md mx-auto z-[500] pointer-events-auto" ref={dropdownRef}>
      <div className={`relative flex items-center h-[42px] bg-[var(--surface-color)]/95 backdrop-blur-md rounded-xl shadow-md border transition-all overflow-hidden ${isFocused ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/15' : 'border-[var(--border-color)]'}`}>
        <div className="pl-3.5 pr-2 text-[var(--text-muted)] shrink-0 flex items-center">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)]" /> : <Search className="w-4 h-4" />}
        </div>
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsFocused(true)}
          placeholder="Поиск места или адреса..."
          className="flex-1 h-full bg-transparent text-[var(--text-color)] text-sm outline-none placeholder:text-[var(--text-muted)] w-full pr-2"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
            }}
            className="px-2.5 h-full text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center cursor-pointer"
            title="Очистить"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isFocused && results.length > 0 && (
          <motion.div
            {...selectList}
            className="absolute top-full left-0 right-0 mt-1.5 transform-gpu bg-[var(--surface-color)]/98 backdrop-blur-md border border-[var(--border-color)] rounded-xl shadow-xl overflow-hidden max-h-[55vh] overflow-y-auto"
          >
            {results.map((place, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setQuery(place.display_name.split(',')[0]);
                  setIsFocused(false);
                  onPlaceSelect({
                    lat: parseFloat(place.lat),
                    lng: parseFloat(place.lon),
                    name: place.display_name.split(',')[0]
                  });
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--highlight-bg)] border-b border-[var(--border-color)]/60 last:border-0 flex items-start gap-2.5 transition-colors active:bg-[var(--border-color)] cursor-pointer"
              >
                <div className="mt-0.5 shrink-0 w-7 h-7 rounded-lg bg-[var(--highlight-bg)] flex items-center justify-center text-[var(--accent-color)]">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[var(--text-color)] truncate">
                    {place.display_name.split(',')[0]}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] truncate">
                    {place.display_name}
                  </div>
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
