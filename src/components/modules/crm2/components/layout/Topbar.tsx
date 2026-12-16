import React, { useState } from 'react';
import { Check, Pencil, UserCheck } from 'lucide-react';
import { useOrg } from './context/OrgContext';
import { ActiveTab } from './components/layout/Sidebar';

interface TopbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

const TAB_BAR: { id: ActiveTab; label: string }[] = [
  { id: 'tree', label: 'Organizasyon & Alt Gruplar' },
  { id: 'users', label: 'Kullanıcılar & Atamalar' },
  { id: 'roles', label: 'Roller & Yetkiler' },
  { id: 'settings', label: 'Ayarlar & Selectboxlar' },
];

export const Topbar: React.FC<TopbarProps> = ({ activeTab, onSelectTab }) => {
  const { state, activeUser, setActiveUserId, setOrganizationTitle } = useOrg();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(state.organizationTitle);

  const saveTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed) setOrganizationTitle(trimmed);
    setEditingTitle(false);
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
      <div className="h-14 px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {editingTitle ? (
            <div className="flex items-center gap-1.5">
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveTitle()}
                autoFocus
                className="px-2.5 py-1 text-sm font-semibold border border-[#0056A4] rounded-md focus:outline-none"
              />
              <button
                onClick={saveTitle}
                className="p-1.5 rounded-md bg-[#0056A4] text-white hover:bg-[#004482]"
                title="Kaydet"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setTitleDraft(state.organizationTitle);
                setEditingTitle(true);
              }}
              className="group flex items-center gap-2 text-left"
              title="Organizasyon başlığını düzenle"
            >
              <span className="text-sm font-bold text-slate-900 truncate">
                {state.organizationTitle}
              </span>
              <Pencil className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          )}
          <span className="text-xs text-slate-400 hidden sm:inline">/ Adım 1: Organizasyon</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <UserCheck className="w-4 h-4 text-slate-400 hidden sm:block" />
          <select
            value={activeUser?.id ?? ''}
            onChange={(e) => setActiveUserId(e.target.value)}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#0056A4]"
          >
            {state.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {u.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="px-6 flex items-center gap-1 border-t border-slate-100 overflow-x-auto">
        {TAB_BAR.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-[#0056A4] text-[#0056A4]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
