import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';

interface UserSelectProps {
  value: string;
  onChange: (val: string) => void;
  /** 'name' stores user.name (Startup, Preparation, Opportunity, Transfer); 'salesRepCode' stores user.salesRepCode || user.name (Quote, Order, Customer) */
  valueMode?: 'name' | 'salesRepCode' | 'userId';
  disabled?: boolean;
  /** Optional department IDs to prioritize at the top of the dropdown */
  preferredDeptIds?: string[];
  allowedUserIds?: string[];
  allowUnlistedValue?: boolean;
  clearable?: boolean;
  className?: string;
  placeholder?: string;
}

export const UserSelect: React.FC<UserSelectProps> = ({
  value,
  onChange,
  valueMode = 'name',
  disabled = false,
  preferredDeptIds,
  allowedUserIds,
  allowUnlistedValue = true,
  clearable = true,
  className = 'w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white text-xs disabled:bg-slate-50',
  placeholder = 'Sorumlu adı veya kodu yazın...',
}) => {
  const { state } = useCRM();

  const getOptionValue = (u: (typeof state.users)[number]) =>
    valueMode === 'userId'
      ? u.id
      : valueMode === 'salesRepCode'
        ? u.salesRepCode || u.name
        : u.name;

  const matchedUser = useMemo(
    () => state.users.find((u) => getOptionValue(u) === value || u.name === value),
    [state.users, value, valueMode]
  );

  const displayForValue = useMemo(() => {
    if (!value) return '';
    if (matchedUser) {
      return valueMode === 'salesRepCode' && matchedUser.salesRepCode
        ? `${matchedUser.salesRepCode} — ${matchedUser.name}`
        : matchedUser.name;
    }
    return value;
  }, [value, matchedUser, valueMode]);

  const [query, setQuery] = useState(displayForValue);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Keep input synced when external value changes
  useEffect(() => {
    if (!open) {
      setTimeout(() => setQuery(displayForValue), 0);
    }
  }, [displayForValue, open]);

  // Close on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery(displayForValue);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [displayForValue]);

  const suggestions = useMemo(() => {
    const preferredSet = new Set(preferredDeptIds ?? []);
    const q = query.trim().toLocaleLowerCase('tr-TR');

    const filtered = state.users.filter((u) => {
      if (allowedUserIds && !allowedUserIds.includes(u.id)) return false;
      if (!q) return true;
      const dept = state.departments.find((d) => d.id === u.departmentId);
      const haystack = `${u.name} ${u.title} ${u.salesRepCode ?? ''} ${u.email} ${dept?.code ?? ''} ${dept?.name ?? ''}`.toLocaleLowerCase('tr-TR');
      return haystack.includes(q);
    });

    // Sort preferred department users first, then alphabetically
    return [...filtered].sort((a, b) => {
      const aPref = preferredSet.has(a.departmentId) ? 0 : 1;
      const bPref = preferredSet.has(b.departmentId) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.name.localeCompare(b.name, 'tr');
    });
  }, [state.users, state.departments, query, preferredDeptIds, allowedUserIds]);

  const selectUser = (u: (typeof state.users)[number]) => {
    const val = getOptionValue(u);
    onChange(val);
    setQuery(
      valueMode === 'userId'
        ? u.name
        : valueMode === 'salesRepCode' && u.salesRepCode
        ? `${u.salesRepCode} — ${u.name}`
        : u.name
    );
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(Math.max(suggestions.length - 1, 0), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions[activeIdx]) {
        selectUser(suggestions[activeIdx]);
      } else if (allowUnlistedValue && query.trim()) {
        onChange(query.trim());
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      setQuery(displayForValue);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            setActiveIdx(0);
            // If showing formatted current user, select all or allow immediate typing
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIdx(0);
          }}
          onKeyDown={handleKeyDown}
          className={`${className} pl-7 ${value && !disabled ? 'pr-7' : 'pr-2.5'}`}
        />
        {value && !disabled && clearable && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange('');
              setQuery('');
              setOpen(true);
            }}
            title="Sorumluyu Temizle"
            className="absolute right-2 text-slate-400 hover:text-slate-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-xl z-50 max-h-56 overflow-y-auto divide-y divide-slate-100">
          {suggestions.length === 0 ? (
            <div className="p-2.5 text-[11px] text-slate-500">
              <div>Eşleşen kullanıcı bulunamadı.</div>
              {allowUnlistedValue && query.trim() && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(query.trim());
                    setOpen(false);
                  }}
                  className="mt-1.5 w-full text-left px-2 py-1 rounded bg-blue-50 text-[#0056A4] font-semibold hover:bg-blue-100"
                >
                  &ldquo;{query.trim()}&rdquo; olarak ata
                </button>
              )}
            </div>
          ) : (
            suggestions.map((u, idx) => {
              const dept = state.departments.find((d) => d.id === u.departmentId);
              const isSelected = getOptionValue(u) === value;
              const isActive = idx === activeIdx;
              return (
                <button
                  key={u.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectUser(u);
                  }}
                  className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                    isActive
                      ? 'bg-blue-50/90'
                      : isSelected
                        ? 'bg-slate-50'
                        : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 rounded-full bg-[#0B1F3A] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {u.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {u.name}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{u.title}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {u.salesRepCode && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#0056A4] font-mono text-[10px] font-semibold">
                        {u.salesRepCode}
                      </span>
                    )}
                    {dept && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-semibold">
                        {dept.code}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
