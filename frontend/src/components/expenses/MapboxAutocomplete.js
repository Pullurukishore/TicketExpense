'use client';

import { useState, useEffect, useRef } from 'react';
import { searchPlaces } from '@/lib/mapbox';
import { IconMapPin, IconX } from './icons';
import styles from './MapboxAutocomplete.module.css';

export default function MapboxAutocomplete({
  value = '',
  onChange,
  onSelect,
  onFocus,
  placeholder = 'Search place, city, industrial plant, or address...',
  label = '',
  presetChips = [],
  id = '',
  isLoading: externalLoading = false,
}) {
  const [query, setQuery] = useState(value);
  const [suggestions, setSuggestions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const containerRef = useRef(null);
  const debounceTimer = useRef(null);

  // Synchronize when value changes externally
  useEffect(() => {
    setQuery(value || '');
  }, [value]);

  // Click outside to close suggestion dropdown
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    if (onChange) onChange(val);

    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    if (!val || val.trim().length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    setIsLoading(true);

    // 350ms debounce
    debounceTimer.current = setTimeout(async () => {
      try {
        const results = await searchPlaces(val.trim());
        setSuggestions(results);
        setIsOpen(results.length > 0);
      } catch (err) {
        console.error('Autocomplete search error:', err);
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 350);
  };

  const handleSelect = (item) => {
    const displayStr = item.fullName || item.name;
    setQuery(displayStr);
    setIsOpen(false);
    setSuggestions([]);

    if (onChange) onChange(displayStr);
    if (onSelect) {
      onSelect({
        name: item.name,
        fullName: item.fullName,
        coords: item.coords, // [longitude, latitude]
        city: item.city,
        state: item.state,
      });
    }
  };

  const handleChipClick = async (chipText) => {
    setQuery(chipText);
    if (onChange) onChange(chipText);

    // Lookup coordinates for preset chip
    try {
      const results = await searchPlaces(chipText);
      if (results && results.length > 0) {
        const best = results[0];
        if (onSelect) {
          onSelect({
            name: chipText,
            fullName: best.fullName,
            coords: best.coords,
            city: best.city,
            state: best.state,
          });
        }
      }
    } catch (e) {
      // ignore
    }
  };

  const clearInput = () => {
    setQuery('');
    setSuggestions([]);
    setIsOpen(false);
    if (onChange) onChange('');
    if (onSelect) onSelect(null);
  };

  return (
    <div className={styles.wrapper} ref={containerRef}>
      {label && <label className={styles.label}>{label}</label>}

      <div className={styles.inputContainer}>
        <span className={styles.pinIcon}>
          <IconMapPin size={16} color="var(--primary)" />
        </span>

        <input
          id={id}
          type="text"
          className={styles.input}
          placeholder={placeholder}
          value={query}
          onChange={handleInputChange}
          onFocus={(e) => {
            if (suggestions.length > 0) setIsOpen(true);
            if (onFocus) onFocus(e);
          }}
          autoComplete="off"
        />

        <div className={styles.inputActions}>
          {(isLoading || externalLoading) && <span className={styles.spinner} />}

          {query && !isLoading && !externalLoading && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={clearInput}
              title="Clear input"
            >
              <IconX size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Suggestions Dropdown */}
      {isOpen && suggestions.length > 0 && (
        <ul className={styles.dropdown}>
          {suggestions.map((item) => (
            <li
              key={item.id}
              className={styles.dropdownItem}
              onClick={() => handleSelect(item)}
            >
              <div className={styles.itemIcon}>
                <IconMapPin size={14} />
              </div>
              <div className={styles.itemContent}>
                <div className={styles.itemName}>{item.name}</div>
                <div className={styles.itemAddress}>{item.fullName}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Preset Chips */}
      {presetChips && presetChips.length > 0 && (
        <div className={styles.chipRow}>
          {presetChips.map((chip) => (
            <button
              key={chip}
              type="button"
              className={styles.chip}
              onClick={() => handleChipClick(chip)}
            >
              + {chip}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
