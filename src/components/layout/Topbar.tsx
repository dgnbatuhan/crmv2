import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckSquare,
  LogOut,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { ModuleId } from '../../types/crm';

interface SearchHit {
  id: string;
  module: ModuleId;
  badge: string;
  title: string;
  subtitle: string;
}

export const Topbar: React.FC<{ onNavigateModule?: (m: ModuleId) => void; onOpenNavigation?: () => void; onLogout?: () => void }> = ({
  onNavigateModule,
  onLogout,
}) => {
  const {
    state,
    activeUser,
    canViewDept,
    hasModulePerm,
    toggleTimelineTask,
    markNotificationsRead,
    resetDemoData,
  } = useCRM();

  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'unread' | 'read'>('unread');
  const [quickOpen, setQuickOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const notifications = useMemo(() => {
    const list: {
      id: string;
      kind: 'task' | 'approval' | 'stock';
      title: string;
      subtitle: string;
      module: ModuleId;
      taskId?: string;
    }[] = [];

    for (const t of state.timeline) {
      const taskOwnerId = t.assignedToUserId || state.users.find((user) => user.name === t.authorName)?.id;
      const taskDepartmentId =
        state.startups.find((item) => item.id === t.entityId)?.ownerDepartmentId ??
        state.preparations.find((item) => item.id === t.entityId)?.ownerDepartmentId ??
        state.quotes.find((item) => item.id === t.entityId)?.ownerDepartmentId ??
        state.orders.find((item) => item.id === t.entityId)?.ownerDepartmentId ??
        state.customers.find((item) => item.id === t.entityId)?.ownerDepartmentId;
      if (t.type === 'task' && !t.completed && taskOwnerId === activeUser.id && (!taskDepartmentId || canViewDept(taskDepartmentId))) {
        list.push({
          id: `nt-${t.id}`,
          kind: 'task',
          title: t.content,
          subtitle: `${state.users.find((user) => user.id === taskOwnerId)?.name ?? t.authorName}${t.dueDate ? ` • Termin: ${t.dueDate}` : ''}`,
          module: 'pipeline',
          taskId: t.id,
        });
      }
    }
    if (hasModulePerm('quotes').view) {
      for (const q of state.quotes.filter((x) => x.status === 'Onay Bekliyor' && canViewDept(x.ownerDepartmentId))) {
        const cust = state.customers.find((c) => c.id === q.customerId);
        list.push({
          id: `nq-${q.id}-${q.approvalHistory?.length ?? 0}`,
          kind: 'approval',
          title: `Teklif Onayı Bekliyor: ${q.quoteNo}`,
          subtitle: cust?.name ?? q.projectCode,
          module: 'quotes',
        });
      }
    }
    if (hasModulePerm('orders').view) {
      for (const o of state.orders.filter((x) => x.status === 'Onay Bekliyor' && canViewDept(x.ownerDepartmentId))) {
        const cust = state.customers.find((c) => c.id === o.customerId);
        list.push({
          id: `no-${o.id}-${o.approvalHistory?.length ?? 0}`,
          kind: 'approval',
          title: `Sipariş Onayı Bekliyor: ${o.orderNo}`,
          subtitle: cust?.name ?? o.warehouse,
          module: 'orders',
        });
      }
    }
    if (hasModulePerm('products').view) {
      for (const p of state.products.filter((x) => x.stockQty > 0 && x.stockQty <= 3).slice(0, 5)) {
        list.push({
          id: `np-${p.id}-${p.stockQty}`,
          kind: 'stock',
          title: `Kritik Stok (${p.stockQty} Adet): ${p.sku}`,
          subtitle: p.name,
          module: 'products',
        });
      }
    }
    return list;
  }, [state.timeline, state.quotes, state.orders, state.products, state.customers, state.users, state.startups, activeUser.id, canViewDept, hasModulePerm]);
  const readNotifications = state.readNotificationsByUser?.[activeUser.id] ?? {};
  const unreadNotifications = notifications.filter((notification) => !readNotifications[notification.id]);
  const viewedNotifications = notifications.filter((notification) => Boolean(readNotifications[notification.id]));
  const visibleNotifications = notifTab === 'unread' ? unreadNotifications : viewedNotifications;

  const allQuickItems: { label: string; module: ModuleId }[] = [
    { label: 'Verilen Teklifler', module: 'quotes' },
    { label: 'Alınan Siparişler', module: 'orders' },
    { label: 'Fırsatlar', module: 'opportunities' },
    { label: 'Cariler & Sevk Adresleri', module: 'customers' },
    { label: 'Startup & İş Emirleri', module: 'startup' },
    { label: 'Ürün Sevkiyat', module: 'shipment' },
    { label: 'Fatura & Tahsilat', module: 'invoices' },
    { label: 'Kullanıcı / Yetki Yönetimi', module: 'org' },
  ];
  const quickItems = allQuickItems.filter(
    (x) => hasModulePerm(x.module).create || hasModulePerm(x.module).view
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (notifOpen) setNotifOpen(false);
        if (quickOpen) setQuickOpen(false);
        if (searchFocused) {
          setSearchFocused(false);
          searchInputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchFocused, notifOpen, quickOpen]);

  const searchHits = useMemo<SearchHit[]>(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: SearchHit[] = [];

    if (hasModulePerm('customers').view) {
      for (const c of state.customers) {
        if (!canViewDept(c.ownerDepartmentId)) continue;
        if (
          c.name.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          c.taxNumber.toLowerCase().includes(q)
        ) {
          hits.push({
            id: `c-${c.id}`,
            module: 'customers',
            badge: 'Cari',
            title: c.name,
            subtitle: `${c.code} • VKN: ${c.taxNumber}`,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    if (hasModulePerm('quotes').view) {
      for (const qt of state.quotes) {
        if (!canViewDept(qt.ownerDepartmentId)) continue;
        const c = state.customers.find((x) => x.id === qt.customerId);
        if (
          qt.quoteNo.toLowerCase().includes(q) ||
          (qt.porkodSira || '').toLowerCase().includes(q) ||
          (c?.name || '').toLowerCase().includes(q)
        ) {
          hits.push({
            id: `q-${qt.id}`,
            module: 'quotes',
            badge: 'Teklif',
            title: `${qt.quoteNo} (${qt.status})`,
            subtitle: c?.name ?? qt.projectCode,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    if (hasModulePerm('orders').view) {
      for (const ord of state.orders) {
        if (!canViewDept(ord.ownerDepartmentId)) continue;
        const c = state.customers.find((x) => x.id === ord.customerId);
        if (
          ord.orderNo.toLowerCase().includes(q) ||
          (ord.porkodSira || '').toLowerCase().includes(q) ||
          (c?.name || '').toLowerCase().includes(q)
        ) {
          hits.push({
            id: `o-${ord.id}`,
            module: 'orders',
            badge: 'Sipariş',
            title: `${ord.orderNo} (${ord.status})`,
            subtitle: c?.name ?? ord.warehouse,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    if (hasModulePerm('products').view) {
      for (const p of state.products) {
        if (p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) {
          hits.push({
            id: `p-${p.id}`,
            module: 'products',
            badge: 'Stok',
            title: `${p.sku} — ${p.name}`,
            subtitle: `${p.category} • Stok: ${p.stockQty} Adet`,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    if (hasModulePerm('startup').view) {
      for (const st of state.startups) {
        if (!canViewDept(st.ownerDepartmentId)) continue;
        if (
          st.startupNo.toLowerCase().includes(q) ||
          st.serialNumbers.some((sn) => sn.toLowerCase().includes(q)) ||
          st.engineerName.toLowerCase().includes(q)
        ) {
          hits.push({
            id: `s-${st.id}`,
            module: 'startup',
            badge: 'İş Emri',
            title: `${st.startupNo} (${st.status})`,
            subtitle: `${st.engineerName} • Seri: ${st.serialNumbers[0] ?? '—'}`,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    return hits;
  }, [globalQuery, state, hasModulePerm, canViewDept]);

  return (
    <header className="w-full shrink-0 border-b border-slate-200/80 bg-white/95 shadow-2xs backdrop-blur-xl">
      <div className="mx-auto flex h-12 w-full max-w-[1600px] items-center justify-center gap-3 px-4 sm:px-6 lg:px-8">
        {/* Centered Global Instant CRM Search (Ctrl+K) */}
        <div className="relative flex-1 max-w-xl">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={globalQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Cari, TSK stok, teklif, sipariş, seri no ara... (Ctrl+K)"
            className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0056A4] focus:outline-none text-xs text-slate-800 transition-colors"
          />
          {globalQuery && (
            <button
              type="button"
              onClick={() => setGlobalQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {searchFocused && globalQuery.trim().length >= 2 && (
            <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-80 overflow-y-auto divide-y divide-slate-100">
              {searchHits.length === 0 ? (
                <div className="p-3 text-xs text-slate-400 text-center">
                  &ldquo;{globalQuery}&rdquo; için eşleşen kayıt bulunamadı.
                </div>
              ) : (
                searchHits.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onNavigateModule?.(hit.module);
                      setGlobalQuery('');
                      setSearchFocused(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-blue-50/60 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {hit.title}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{hit.subtitle}</div>
                    </div>
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {hit.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right: Quick Create, Notifications, Currency, Active User Switcher & Reset */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Quick Jump / Create Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setQuickOpen((v) => !v);
                setNotifOpen(false);
              }}
              title="Hızlı Geçiş / Yeni Kayıt"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#143057]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Hızlı</span>
            </button>
            {quickOpen && (
              <div className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-lg shadow-xl z-50 py-1.5 text-xs">
                <div className="px-3 py-1 text-[10px] font-bold uppercase text-slate-400">
                  Hızlı Modül & Kayıt Erişimi
                </div>
                {quickItems.map((qi) => (
                  <button
                    key={qi.module}
                    type="button"
                    onClick={() => {
                      onNavigateModule?.(qi.module);
                      setQuickOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-blue-50/70 text-slate-700 font-medium"
                  >
                    + {qi.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Notifications & Open Tasks Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setQuickOpen(false);
              }}
              title="Bildirimler, Onaylar & Açık Görevler"
              className="relative p-1.5 rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#D9232E] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications.length}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white border border-slate-200 rounded-lg shadow-xl z-50 overflow-hidden text-xs">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B1F3A]">Bildirimler</span>
                    <div className="flex items-center gap-2">
                      {unreadNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => markNotificationsRead(unreadNotifications.map((notification) => notification.id))}
                          className="text-[10px] font-semibold text-blue-700 hover:text-blue-900"
                        >
                          Tümünü okundu işaretle
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Bildirimleri kapat"
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex rounded-md bg-slate-200/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => setNotifTab('unread')}
                      className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold ${notifTab === 'unread' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
                        }`}
                    >
                      Okunmamış ({unreadNotifications.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifTab('read')}
                      className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold ${notifTab === 'read' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
                        }`}
                    >
                      Okunmuş ({viewedNotifications.length})
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {visibleNotifications.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">
                      {notifTab === 'unread'
                        ? 'Yeni bildirim yok.'
                        : 'Okunmuş bildirim yok.'}
                    </div>
                  ) : (
                    visibleNotifications.map((n) => (
                      <div
                        key={n.id}
                        className={`px-3.5 py-2.5 flex items-start justify-between gap-2 ${readNotifications[n.id] ? 'bg-slate-50/70' : 'hover:bg-slate-50'
                          }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            markNotificationsRead([n.id]);
                            onNavigateModule?.(n.module);
                            setNotifOpen(false);
                          }}
                          className="text-left flex-1 min-w-0"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className={`font-semibold truncate ${readNotifications[n.id] ? 'text-slate-500' : 'text-slate-800'
                              }`}>{n.title}</span>
                            {readNotifications[n.id] && (
                              <span className="shrink-0 rounded bg-slate-200 px-1 py-0.5 text-[8px] font-bold text-slate-600">
                                OKUNDU
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate mt-0.5">
                            {n.subtitle}
                          </div>
                        </button>
                        {!readNotifications[n.id] && (
                          <button
                            type="button"
                            onClick={() => markNotificationsRead([n.id])}
                            title="Okundu işaretle"
                            aria-label="Okundu işaretle"
                            className="shrink-0 p-1 rounded border border-blue-200 text-blue-700 hover:bg-blue-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {n.taskId ? (
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationsRead([n.id]);
                              toggleTimelineTask(n.taskId!);
                            }}
                            title="Görevi Tamamla"
                            className="shrink-0 p-1 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${n.kind === 'approval'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                              }`}
                          >
                            {n.kind === 'approval' ? 'Onay' : 'Stok'}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => resetDemoData()}
            title="Demo verilerini ve yetkileri başlangıç haline sıfırla"
            className="hidden items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:inline-flex"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Sıfırla</span>
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Oturumu Kapat"
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Çıkış</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
