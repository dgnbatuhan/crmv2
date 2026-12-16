import React, { useMemo, useState } from 'react';
import { AccessDeniedBanner, PageHeader } from '../ui/CorporateUI';
import { useCRM } from '../../context/CRMContext';

interface CalendarEvent { date: string; label: string; type: string; owner: string; module: string; departmentId?: string };

export const CalendarModule: React.FC = () => {
  const { state, activeUser, hasModulePerm, fieldAccess, canViewDept } = useCRM();
  const permission = hasModulePerm('calendar');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [ownerFilter, setOwnerFilter] = useState('');
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const financeVisible = hasModulePerm('invoices').view && fieldAccess('customerFinancials') !== 'hidden';
  const ownOnly = !activeUser.isSupervisor && !permission.approve;

  const events = useMemo<CalendarEvent[]>(() => {
    const result: CalendarEvent[] = [];
    if (hasModulePerm('startup').view) {
      state.startups.forEach((item) => result.push({
        date: item.commissionDate,
        label: `${item.startupNo} · ${item.serviceType ?? 'DEVREYE ALMA'}`,
        type: 'Saha / İş emri',
        owner: item.engineerName,
        module: 'startup',
        departmentId: item.ownerDepartmentId,
      }));
    }
    if (hasModulePerm('maintenance').view) {
      state.maintenanceQuotes.forEach((item) => result.push({
        date: item.nextMaintenanceDate,
        label: `${item.quoteNo} · Planlı bakım`,
        type: 'Bakım',
        owner: state.startups.find((startup) => startup.id === item.startupFormId)?.engineerName ?? '',
        module: 'maintenance',
        departmentId: item.ownerDepartmentId,
      }));
    }
    if (financeVisible) {
      state.invoices.forEach((item) => result.push({
        date: item.dueDate,
        label: `${item.invoiceNo} · Vade`,
        type: 'Fatura vadesi',
        owner: state.users.find((user) => user.departmentId === item.ownerDepartmentId)?.name ?? '',
        module: 'invoices',
        departmentId: item.ownerDepartmentId,
      }));
    }
    state.timeline.filter((item) => item.type === 'task' && !item.completed && item.dueDate).forEach((item) => {
      const relatedDepartment =
        state.startups.find((entry) => entry.id === item.entityId)?.ownerDepartmentId ??
        state.preparations.find((entry) => entry.id === item.entityId)?.ownerDepartmentId ??
        state.quotes.find((entry) => entry.id === item.entityId)?.ownerDepartmentId ??
        state.orders.find((entry) => entry.id === item.entityId)?.ownerDepartmentId ??
        state.customers.find((entry) => entry.id === item.entityId)?.ownerDepartmentId ??
        state.users.find((user) => user.id === item.assignedToUserId)?.departmentId;
      result.push({
      date: item.dueDate!,
      label: item.content,
      type: 'Görev',
      owner: state.users.find((user) => user.id === item.assignedToUserId)?.name ?? item.authorName,
      module: 'pipeline',
      departmentId: relatedDepartment ?? (item.authorName === activeUser.name ? activeUser.departmentId : undefined),
    });
    });
    return result.filter((item) => {
      if (!item.departmentId || !canViewDept(item.departmentId)) return false;
      if (ownOnly && item.owner !== activeUser.name) return false;
      if (ownerFilter && item.owner !== ownerFilter) return false;
      if (item.type === 'Fatura vadesi' && !financeVisible) return false;
      return true;
    }).sort((a, b) => a.date.localeCompare(b.date));
  }, [state.startups, state.maintenanceQuotes, state.invoices, state.timeline, state.users, state.quotes, state.orders, state.customers, hasModulePerm, canViewDept, financeVisible, activeUser, ownOnly, ownerFilter]);

  if (!permission.view) return <AccessDeniedBanner moduleName="Takvim & Saha Planlama" />;

  const current = new Date(month);
  const monthStart = new Date(current.getFullYear(), current.getMonth(), 1);
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - ((monthStart.getDay() + 6) % 7));
  const dayCount = mode === 'week' ? 7 : 42;
  if (mode === 'week') {
    gridStart.setDate(current.getDate() - ((current.getDay() + 6) % 7));
  }
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date, key, events: events.filter((event) => event.date?.slice(0, 10) === key) };
  });
  const monthTitle = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(month);
  const movePeriod = (step: number) => setMonth((value) => {
    const next = new Date(value);
    if (mode === 'week') next.setDate(next.getDate() + step * 7);
    else next.setMonth(next.getMonth() + step);
    return next;
  });

  return (
    <div>
      <PageHeader title="Takvim & Saha Planlama" />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => movePeriod(-1)} className="rounded border px-2 py-1 text-xs">Önceki</button>
          <button type="button" onClick={() => setMonth(new Date())} className="rounded border px-2 py-1 text-xs">Bugün</button>
          <button type="button" onClick={() => movePeriod(1)} className="rounded border px-2 py-1 text-xs">Sonraki</button>
          <strong className="ml-2 capitalize text-sm">{monthTitle}</strong>
        </div>
        {!ownOnly && (
          <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} className="rounded border px-2 py-1.5 text-xs">
            <option value="">Tüm sorumlular</option>
            {[...new Set(events.map((event) => event.owner).filter(Boolean))].sort().map((owner) => <option key={owner} value={owner}>{owner}</option>)}
          </select>
        )}
        <div className="flex rounded border p-0.5">
          {(['month', 'week'] as const).map((value) => <button key={value} type="button" onClick={() => setMode(value)} className={`rounded px-2 py-1 text-xs ${mode === value ? 'bg-[#0056A4] text-white' : ''}`}>{value === 'month' ? 'Ay' : 'Hafta'}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-slate-200 bg-white">
        {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((day) => <div key={day} className="border-b bg-slate-50 p-2 text-center text-[10px] font-bold text-slate-500">{day}</div>)}
        {days.map(({ date, key, events: dayEvents }) => (
          <div key={key} className={`min-h-28 border-b border-r p-1.5 ${date.getMonth() !== month.getMonth() && mode === 'month' ? 'bg-slate-50/60 text-slate-400' : ''}`}>
            <div className="mb-1 text-[10px] font-semibold">{date.getDate()}</div>
            <div className="space-y-1">
              {dayEvents.map((event, index) => <div key={`${event.module}-${event.label}-${index}`} title={`${event.type} · ${event.owner}`} className={`truncate rounded px-1 py-0.5 text-[9px] ${event.type === 'Fatura vadesi' ? 'bg-rose-50 text-rose-800' : event.type === 'Bakım' ? 'bg-violet-50 text-violet-800' : event.type === 'Görev' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-800'}`}>{event.label}</div>)}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-500">Kullanıcı: {activeUser.name} · Finansal vade bilgileri yalnızca finans alanı erişimi olan kullanıcılara gösterilir.</p>
    </div>
  );
};
