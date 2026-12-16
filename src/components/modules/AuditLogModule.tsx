import React, { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { AccessDeniedBanner, PageHeader } from '../ui/CorporateUI';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';

const DEFAULT_FILTERS: Record<string, string> = {
  search: '',
  user: '',
  module: '',
};

export const AuditLogModule: React.FC = () => {
  const { state, hasModulePerm, canViewDept } = useCRM();
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const perm = hasModulePerm('audit');
  const deptIdByCode = useMemo(
    () => new Map(state.departments.map((d) => [d.code, d.id])),
    [state.departments]
  );
  const scopedLogs = useMemo(
    () =>
      state.auditLogs.filter((l) => {
        const deptId = deptIdByCode.get(l.departmentCode);
        return deptId ? canViewDept(deptId) : true;
      }),
    [state.auditLogs, deptIdByCode, canViewDept]
  );

  const modules = useMemo(() => {
    const s = new Set(scopedLogs.map((l) => l.module));
    return Array.from(s);
  }, [scopedLogs]);

  const fields: PorkodFilterField[] = [
    {
      key: 'search',
      label: 'Belge / İşlem / Detay',
      type: 'text',
      placeholder: 'Belge no, işlem veya detay...',
    },
    {
      key: 'user',
      label: 'Kullanıcı',
      type: 'select',
      options: [
        { value: '', label: 'Tüm Kullanıcılar' },
        ...state.users.map((u) => ({ value: u.name, label: u.name })),
      ],
    },
    {
      key: 'module',
      label: 'Modül',
      type: 'select',
      options: [
        { value: '', label: 'Tüm Modüller' },
        ...modules.map((m) => ({ value: m, label: m })),
      ],
    },
  ];

  const filtered = useMemo(() => {
    if (!appliedFilters) return [];
    const q = appliedFilters.search.trim().toLowerCase();
    return scopedLogs.filter((l) => {
      if (appliedFilters.user && l.userName !== appliedFilters.user) return false;
      if (appliedFilters.module && l.module !== appliedFilters.module) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.entityRef.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.userName.toLowerCase().includes(q)
      );
    });
  }, [scopedLogs, appliedFilters]);

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Sistem İşlem Logları" />;
  }

  return (
    <div>
      <PageHeader
        title="Sistem İşlem Kayıtları"
      />

      <PorkodFilterBar
        title="Filtreleme — İşlem Logları"
        fields={fields}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(DEFAULT_FILTERS);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filtered.length}
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="İşlem Logları Sorgu Bekliyor"
          description="Kullanıcı, modül veya belge numarası filtresini seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Tarih / Saat</th>
                  <th className="py-3 px-4">Kullanıcı & Bölüm</th>
                  <th className="py-3 px-4">Modül</th>
                  <th className="py-3 px-4">İşlem</th>
                  <th className="py-3 px-4">Belge / Referans</th>
                  <th className="py-3 px-4">Açıklama & Detay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Seçili filtre kriterlerine uygun log kaydı bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">{log.userName}</span>{' '}
                        <span className="font-mono text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {log.departmentCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-700">
                        {log.module}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-[#0056A4] font-semibold text-[11px]">
                          <History className="w-3 h-3" />
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {log.entityRef}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
