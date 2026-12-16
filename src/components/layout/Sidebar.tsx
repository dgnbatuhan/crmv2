import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  FileCheck2,
  FileSpreadsheet,
  HardDrive,
  History,
  Kanban,
  Menu,
  Network,
  Package,
  Settings,
  ShieldCheck,
  ShieldAlert,
  ShoppingCart,
  Target,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { ModuleId } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';

interface NavItem {
  id: ModuleId;
  label: string;
  desc?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Genel Bakış',
    icon: BarChart3,
    items: [
      { id: 'kpi', label: 'Genel Bakış', desc: 'Özet grafik ve göstergeler', icon: BarChart3 },
      { id: 'pipeline', label: 'İş Takip Panosu', desc: 'Görev ve aşama takibi', icon: Kanban },
      { id: 'calendar', label: 'Takvim', desc: 'Bakım, servis ve görev tarihleri', icon: CalendarDays },
    ],
  },
  {
    id: 'sales',
    label: 'Satış & Ticari',
    icon: ShoppingCart,
    items: [
      { id: 'opportunities', label: 'Fırsatlar', desc: 'Müşteri adayları ve satış takibi', icon: Target },
      { id: 'quotes', label: 'Verilen Teklifler', desc: 'Teklif hazırlama ve yazdırma', icon: FileCheck2 },
      { id: 'orders', label: 'Alınan Siparişler', desc: 'Sipariş takibi ve depo sevki', icon: ShoppingCart },
      { id: 'customers', label: 'Cariler ve Adresler', desc: 'Müşteri kartları ve sevk adresleri', icon: Building2 },
      { id: 'products', label: 'Ürün Kataloğu', desc: 'Stok ve fiyat listesi', icon: Package },
    ],
  },
  {
    id: 'operations',
    label: 'Depo & Operasyon',
    icon: Truck,
    items: [
      { id: 'warehouseTransfer', label: 'Depolar Arası Sevk', desc: 'Depo transfer fişleri', icon: ArrowLeftRight },
      { id: 'preparation', label: 'Ürün Hazırlık Formu', desc: 'Hazırlık ve kalite kontrol', icon: ClipboardCheck },
      { id: 'shipment', label: 'Ürün Sevkiyat', desc: 'İrsaliye ve teslimat takibi', icon: Truck },
    ],
  },
  {
    id: 'service',
    label: 'Teknik Servis',
    icon: Cpu,
    items: [
      { id: 'devices', label: 'Cihaz Sicil ve Garanti', desc: 'Seri no ve garanti kayıtları', icon: HardDrive },
      { id: 'startup', label: 'Teknik Servis İş Emirleri', desc: 'Servis ve devreye alma kayıtları', icon: Cpu },
      { id: 'maintenance', label: 'Bakım Sözleşmeleri', desc: 'Periyodik bakım ve garanti uzatma', icon: ShieldCheck },
    ],
  },
  {
    id: 'finance',
    label: 'Finans & Raporlama',
    icon: FileSpreadsheet,
    items: [
      { id: 'approvals', label: 'Onay Merkezi', desc: 'İskonto ve limit onayları', icon: ClipboardList },
      { id: 'invoices', label: 'Fatura ve Tahsilat', desc: 'Fatura ve tahsilat takibi', icon: FileSpreadsheet },
      { id: 'ledgers', label: 'Cari ve Stok Föyü', desc: 'Hesap ekstresi ve stok hareketleri', icon: BookOpen },
      { id: 'reports', label: 'Raporlar', desc: 'Satış, stok ve servis raporları', icon: BarChart3 },
    ],
  },
  {
    id: 'admin',
    label: 'Yönetim & Sistem',
    icon: Settings,
    items: [
      { id: 'automation', label: 'Otomasyon Kuralları', desc: 'Otomatik bildirim ve iş kuralları', icon: Bot },
      { id: 'audit', label: 'Sistem İşlem Kayıtları', desc: 'Kullanıcı işlem geçmişi', icon: History },
      { id: 'org', label: 'Kullanıcı ve Yetkiler', desc: 'Departman, rol ve yetki ayarları', icon: Network },
      { id: 'settings', label: 'Sistem Ayarları', desc: 'Kurlar, özel alanlar ve şablonlar', icon: Settings },
      { id: 'agent-monitor', label: 'Ajan Monitörü', desc: '10 otomatik sistem ajanı ve sağlık denetimi', icon: ShieldAlert },
    ],
  },
];

export const Sidebar: React.FC<{
  activeModule: ModuleId;
  onSelect: (m: ModuleId) => void;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onToggleCollapsed?: () => void;
  onClose?: () => void;
}> = ({ activeModule, onSelect }) => {
  const { state, activeUser, hasModulePerm, setActiveRole } = useCRM();
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const roleOptions = useMemo(() => {
    const roleNameCounts = new Map<string, number>();
    state.roles.forEach((role) => {
      roleNameCounts.set(role.name, (roleNameCounts.get(role.name) ?? 0) + 1);
    });
    return state.roles.map((role) => {
      const department = state.departments.find((entry) => entry.id === role.departmentId);
      return {
        id: role.id,
        label:
          (roleNameCounts.get(role.name) ?? 0) > 1
            ? `${role.name} (${department?.code ?? department?.name ?? role.id})`
            : role.name,
      };
    });
  }, [state.roles, state.departments]);

  const originalRoleName =
    state.roles.find(
      (role) => role.id === state.users.find((user) => user.id === activeUser.id)?.roleId
    )?.name ?? 'Tanımsız';

  const selectedRoleValue =
    state.activeRoleOverrideId &&
    state.roles.some((role) => role.id === state.activeRoleOverrideId)
      ? state.activeRoleOverrideId
      : '__default__';

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenGroupId(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => hasModulePerm(item.id).view),
  })).filter((g) => g.items.length > 0);

  return (
    <div
      ref={navRef}
      className="w-full bg-[#0B1F3A] text-slate-100 border-b border-slate-800 shadow-sm z-40"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => {
            const first = visibleGroups[0]?.items[0]?.id;
            if (first) onSelect(first);
            setOpenGroupId(null);
          }}
          className="flex items-center gap-2.5 shrink-0 focus:outline-none"
        >
          <img
            src="/tuncmatik-logo.png"
            alt="Tunçmatik"
            className="h-9 w-auto object-contain"
          />
        </button>

        {/* Desktop Nested Horizontal Navigation */}
        <nav aria-label="Ana gezinme" className="hidden lg:flex items-center gap-1 flex-1 justify-center">
          {visibleGroups.map((group) => {
            const GroupIcon = group.icon;
            const isGroupActive = group.items.some((i) => i.id === activeModule);
            const isOpen = openGroupId === group.id;

            // Single permitted item -> render direct button without dropdown
            if (group.items.length === 1) {
              const single = group.items[0];
              const SingleIcon = single.icon;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => {
                    onSelect(single.id);
                    setOpenGroupId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    isGroupActive
                      ? 'bg-[#0056A4] text-white shadow-xs'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <SingleIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{single.label}</span>
                </button>
              );
            }

            return (
              <div
                key={group.id}
                className="relative"
                onMouseEnter={() => setOpenGroupId(group.id)}
                onMouseLeave={() => setOpenGroupId((prev) => (prev === group.id ? null : prev))}
              >
                <button
                  type="button"
                  onClick={() => setOpenGroupId((prev) => (prev === group.id ? null : group.id))}
                  aria-expanded={isOpen}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    isGroupActive
                      ? 'bg-[#0056A4] text-white shadow-xs'
                      : isOpen
                        ? 'bg-white/10 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <GroupIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Nested Dropdown Menu */}
                {isOpen && (
                  <div className="absolute left-0 top-full pt-1.5 z-50 min-w-[270px]">
                    <div className="bg-white text-slate-800 rounded-lg shadow-xl border border-slate-200 py-1.5 overflow-hidden">
                      <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                        {group.label}
                      </div>
                      <div className="p-1 space-y-0.5">
                        {group.items.map((item) => {
                          const ItemIcon = item.icon;
                          const isActive = activeModule === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                onSelect(item.id);
                                setOpenGroupId(null);
                              }}
                              className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors ${
                                isActive
                                  ? 'bg-blue-50 text-[#0056A4]'
                                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                              }`}
                            >
                              <div
                                className={`mt-0.5 p-1.5 rounded-md shrink-0 ${
                                  isActive
                                    ? 'bg-[#0056A4] text-white'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                <ItemIcon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold leading-tight">
                                  {item.label}
                                </div>
                                {item.desc && (
                                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                                    {item.desc}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Right: Role Switcher & Mobile Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1.5 text-slate-100">
            <UserCheck className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <select
              id="user-switcher"
              aria-label="Rol simülasyonu"
              title="Rol seçerek ilgili izin profilini test edin"
              value={selectedRoleValue}
              onChange={(e) => {
                setActiveRole(e.target.value === '__default__' ? undefined : e.target.value);
              }}
              className="w-[120px] sm:w-[195px] cursor-pointer bg-transparent pr-1 text-[11px] font-semibold text-white focus:outline-none truncate"
            >
              <option value="__default__" className="bg-[#0B1F3A] text-white">
                Varsayılan Rol — {originalRoleName}
              </option>
              {roleOptions.map((role) => (
                <option key={role.id} value={role.id} className="bg-[#0B1F3A] text-white">
                  {role.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Menüyü aç/kapat"
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/10 text-white text-xs font-semibold hover:bg-white/20"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span>Menü</span>
          </button>
        </div>
      </div>

      {/* Mobile Nested Accordion Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#08172C] px-4 py-3 space-y-3 max-h-[75vh] overflow-y-auto">
          {visibleGroups.map((group) => (
            <div key={group.id}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                {group.label}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium text-left ${
                        isActive
                          ? 'bg-[#0056A4] text-white'
                          : 'bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <ItemIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
