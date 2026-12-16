import React, { useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Layers,
  Network,
  Shield,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useOrg } from '../context/OrgContext';

export type ActiveTab = 'tree' | 'users' | 'roles' | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

const ORG_NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'tree',
    label: 'Organizasyon & Alt Gruplar',
    subtitle: 'Hiyerarşi, alt gruplar, görünürlük',
    icon: Network,
  },
  {
    id: 'users',
    label: 'Kullanıcılar & Atamalar',
    subtitle: 'Grup üyeleri, yöneticiler, kademeler',
    icon: Users,
  },
  {
    id: 'roles',
    label: 'Roller & Yetki Matrisi',
    subtitle: 'Modül ve alan bazlı erişim',
    icon: Shield,
  },
  {
    id: 'settings',
    label: 'Ayarlar & Selectboxlar',
    subtitle: 'Grup tipleri, iş tipleri, tanımlar',
    icon: SlidersHorizontal,
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelectTab }) => {
  const { state, activeGroup } = useOrg();
  const [orgExpanded, setOrgExpanded] = useState(true);

  return (
    <aside className="w-68 shrink-0 bg-[#0B1F3A] text-slate-200 flex flex-col border-r border-slate-800 min-h-screen">
      <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
        <div className="w-9 h-9 rounded-lg bg-[#0056A4] flex items-center justify-center shadow-sm shrink-0">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-wide text-white leading-tight truncate">
            CRM2 PLATFORM
          </div>
          <div className="text-[11px] text-slate-400 tracking-wider uppercase truncate">
            Modüler & Özelleştirilebilir
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-4">
        <div>
          <button
            onClick={() => setOrgExpanded((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 hover:text-white transition-colors"
          >
            <span className="flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-sky-400" />
              <span>Organizasyon</span>
            </span>
            {orgExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {orgExpanded && (
            <div className="mt-1 space-y-1">
              {ORG_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      isActive
                        ? 'bg-[#0056A4] text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.label}</div>
                      <div
                        className={`text-[10px] truncate mt-0.5 ${
                          isActive ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mx-1 p-3 rounded-lg bg-white/5 border border-white/10 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Organizasyon Özeti
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#08172C] rounded p-1.5">
              <div className="text-sm font-bold text-white">{state.groups.length}</div>
              <div className="text-[10px] text-slate-400">Grup</div>
            </div>
            <div className="bg-[#08172C] rounded p-1.5">
              <div className="text-sm font-bold text-white">{state.users.length}</div>
              <div className="text-[10px] text-slate-400">Kişi</div>
            </div>
            <div className="bg-[#08172C] rounded p-1.5">
              <div className="text-sm font-bold text-white">{state.roles.length}</div>
              <div className="text-[10px] text-slate-400">Rol</div>
            </div>
          </div>
        </div>
      </nav>

      <div className="p-4 border-t border-white/10 bg-[#08172C]">
        <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
          Aktif Grup / Birim
        </div>
        <div className="text-xs font-semibold text-white truncate">
          {activeGroup?.name ?? '—'}
        </div>
        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
          <span>
            Kod: <span className="text-slate-200 font-mono">{activeGroup?.code ?? '—'}</span>
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-sky-300">
            {activeGroup?.groupType ?? '—'}
          </span>
        </div>
      </div>
    </aside>
  );
};
