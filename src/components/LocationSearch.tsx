import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatLatitude } from '../lib/chronobiology';
import { LocationEntry, geocodeLocation, searchOfflineLocations } from '../lib/locations';

interface LocationSearchProps {
  id: string;
  placeholder: string;
  onSelect: (entry: LocationEntry) => void;
}

export const LocationSearch: React.FC<LocationSearchProps> = ({ id, placeholder, onSelect }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationEntry[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const boxRef = useRef<HTMLFormElement | null>(null);

  // Close on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setDropdownOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Debounced location search (instant offline + async Open-Meteo geocoding)
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    setResults(searchOfflineLocations(trimmed, 6));
    setSearchError(null);

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const remote = await geocodeLocation(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setResults(remote);
        setSearching(false);
        if (remote.length === 0) setSearchError('No matching location found.');
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const apply = (entry: LocationEntry) => {
    onSelect(entry);
    setQuery('');
    setResults([]);
    setDropdownOpen(false);
    setSearchError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (results.length > 0) return apply(results[0]);

    setSearching(true);
    const fetched = await geocodeLocation(trimmed);
    setSearching(false);
    if (fetched.length > 0) {
      apply(fetched[0]);
    } else {
      setSearchError('No matching location found.');
      setDropdownOpen(true);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="relative" ref={boxRef}>
      <div className="flex items-center bg-[#0C1018] border border-[#232C3D] focus-within:border-[#5B7CFA] transition-colors">
        <Search className="w-3.5 h-3.5 text-[#7C8BA1] ml-2.5 shrink-0" aria-hidden="true" />
        <input
          id={id}
          type="text"
          value={query}
          onFocus={() => {
            if (query.trim().length >= 2) setDropdownOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full bg-transparent px-2.5 py-2 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear location search"
            onClick={() => {
              setQuery('');
              setResults([]);
              setSearchError(null);
            }}
            className="p-1.5 text-[#7C8BA1] hover:text-[#E6ECF5]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          className="px-2.5 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white border-l border-[#232C3D] whitespace-nowrap shrink-0"
        >
          Find
        </button>
      </div>

      {dropdownOpen && (results.length > 0 || searching || searchError) && (
        <div
          role="listbox"
          aria-label="Location suggestions"
          className="absolute left-0 right-0 top-full mt-1 z-30 bg-[#0E131D] border border-[#2A364F] shadow-lg max-h-56 overflow-y-auto"
        >
          {results.map((entry, idx) => (
            <button
              key={`${entry.name}-${entry.region}-${idx}`}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => apply(entry)}
              className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#192338] border-b border-[#1A2232] last:border-b-0 focus-visible:outline-none focus-visible:bg-[#192338]"
            >
              <span className="truncate text-[#F8FAFC]">
                {entry.name} <span className="text-[#7C8BA1]">{entry.region}</span>
              </span>
              <span className="font-mono tabular-nums text-[#E5A93C] shrink-0">
                {formatLatitude(entry.latitude)}
              </span>
            </button>
          ))}
          {searching && results.length === 0 && (
            <div className="px-3 py-2 text-xs text-[#7C8BA1]">Looking up coordinates…</div>
          )}
          {searchError && results.length === 0 && (
            <div className="px-3 py-2 text-xs text-[#E07A5F]">{searchError}</div>
          )}
        </div>
      )}
    </form>
  );
};
