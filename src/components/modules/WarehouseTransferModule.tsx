import React, { useState } from 'react';
import { ArrowRight, Plus, Warehouse } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { WarehouseTransfer } from '../../types/crm';
import { MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';
import { ProductLookup } from '../ui/SmartLookup';
import { UserSelect } from '../ui/UserSelect';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { exportToCsv } from '../../utils/exportCsv';
import { getLastMonthDateRange, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

export const WarehouseTransferModule: React.FC = () => {
  const { state, activeUser, hasModulePerm, fieldAccess, canViewDept, notify, addWarehouseTransfer } = useCRM();
  const perm = hasModulePerm('warehouseTransfer');
  const priceAccess = fieldAccess('unitPrice');

  const [selected, setSelected] = useState<WarehouseTransfer | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [sourceWarehouse, setSourceWarehouse] = useState<MikroWarehouse | ''>('');
  const [targetWarehouse, setTargetWarehouse] = useState<MikroWarehouse | ''>('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [responsibleName, setResponsibleName] = useState('');
  const [notes, setNotes] = useState('');

  const WT_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    transferNo: '',
    sourceWarehouse: '',
    targetWarehouse: '',
    sku: '',
    responsibleName: '',
  };
  const WT_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'transferNo', label: 'Transfer No', type: 'text', placeholder: 'DAS-2026...' },
    {
      key: 'sourceWarehouse',
      label: 'Kaynak Depo',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w }))],
    },
    {
      key: 'targetWarehouse',
      label: 'Hedef Depo',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w }))],
    },
    { key: 'sku', label: 'Stok Kodu / Adı', type: 'text', placeholder: 'TSK...' },
    { key: 'responsibleName', label: 'Sorumlu', type: 'text', placeholder: 'Ad soyad...' },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(WT_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const scopedTransfers = state.warehouseTransfers.filter((tr) =>
    canViewDept(tr.ownerDepartmentId)
  );
  const filteredTransfers = appliedFilters
    ? scopedTransfers.filter((tr) => {
        const prod = state.products.find((p) => p.id === tr.productId);
        if (appliedFilters.startDate && tr.date < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && tr.date > appliedFilters.endDate) return false;
        if (
          appliedFilters.transferNo &&
          !tr.transferNo.toLowerCase().includes(appliedFilters.transferNo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.sourceWarehouse && tr.sourceWarehouse !== appliedFilters.sourceWarehouse)
          return false;
        if (appliedFilters.targetWarehouse && tr.targetWarehouse !== appliedFilters.targetWarehouse)
          return false;
        if (appliedFilters.sku) {
          const n = appliedFilters.sku.trim().toLowerCase();
          if (
            !(prod?.sku || '').toLowerCase().includes(n) &&
            !(prod?.name || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (
          appliedFilters.responsibleName &&
          !tr.responsibleName
            .toLowerCase()
            .includes(appliedFilters.responsibleName.trim().toLowerCase())
        )
          return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Depolar Arası Sevk" />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceWarehouse || !targetWarehouse || !productId) {
      notify('warning', 'Eksik Bilgi', 'Lütfen Kaynak Depo, Hedef Depo ve Ürün alanlarını seçiniz.');
      return;
    }
    const transferNo = generateDocumentNo(
      'DAS',
      'DAS',
      state.warehouseTransfers.map((t) => t.transferNo),
      { pad: 3 }
    );
    const result = addWarehouseTransfer({
      id: `wt-${Date.now()}`,
      transferNo,
      date: getLocalTodayISO(),
      sourceWarehouse,
      targetWarehouse,
      productId,
      quantity,
      responsibleName: responsibleName || activeUser.name,
      ownerDepartmentId: activeUser.departmentId,
      notes: notes.trim(),
    });
    if (!result.ok) {
      notify('error', 'Transfer Yapılamadı', result.message);
      return;
    }
    notify('success', 'Depo Transferi Tamamlandı', result.message);
    setNotes('');
    setCreateOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Depolar Arası Sevk"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
            >
              <Plus className="w-4 h-4" />
              Yeni Depo Transferi
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Toplam Depo Transferi',
            value: state.warehouseTransfers.length,
            sublabel: 'Depolar arası stok sevk fişi',
            accent: 'navy',
            icon: <Warehouse className="w-4 h-4" />,
          },
          {
            label: 'Transfer Edilen Toplam Adet',
            value: `${state.warehouseTransfers.reduce((s, t) => s + t.quantity, 0)} Adet`,
            sublabel: 'Tüm depolara taşınan toplam cihaz/parça',
            accent: 'blue',
            icon: <ArrowRight className="w-4 h-4" />,
          },
          {
            label: 'Aktif Depo Sayısı',
            value: MIKRO_WAREHOUSES.length,
            sublabel: 'Merkez, Hazırlık, Yedek Parça, Servis',
            accent: 'emerald',
            icon: <Warehouse className="w-4 h-4" />,
          },
        ]}
      />

      <PorkodFilterBar
        title="Filtreleme — Depolar Arası Sevk"
        fields={WT_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(WT_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredTransfers.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_depo_transferleri',
            ['Transfer No', 'Tarih', 'Kaynak Depo', 'Hedef Depo', 'Stok Kodu', 'Ürün', 'Miktar', 'Sorumlu', 'Not'],
            filteredTransfers.map((tr) => {
              const p = state.products.find((x) => x.id === tr.productId);
              return [
                tr.transferNo,
                tr.date,
                tr.sourceWarehouse,
                tr.targetWarehouse,
                p?.sku ?? '',
                p?.name ?? '',
                tr.quantity,
                tr.responsibleName,
                tr.notes,
              ];
            })
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Depolar Arası Sevk Sorgu Bekliyor"
          description="Kaynak/hedef depo, tarih veya stok filtresini seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Transfer No</th>
                <th className="py-3 px-4">Tarih</th>
                <th className="py-3 px-4">Kaynak → Hedef Depo</th>
                <th className="py-3 px-4">Stok / Ürün</th>
                <th className="py-3 px-4 text-right">Miktar</th>
                <th className="py-3 px-4">Sorumlu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransfers.map((tr) => {
                const prod = state.products.find((p) => p.id === tr.productId);
                return (
                  <tr
                    key={tr.id}
                    onClick={() => setSelected(tr)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#0056A4]">
                      {tr.transferNo}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-slate-600">{tr.date}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <Warehouse className="w-3.5 h-3.5 text-slate-400" />
                        {tr.sourceWarehouse}
                        <ArrowRight className="w-3.5 h-3.5 text-[#0056A4]" />
                        {tr.targetWarehouse}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{prod?.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{prod?.sku}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold tabular-nums text-emerald-700">
                      {tr.quantity} Adet
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{tr.responsibleName}</td>
                  </tr>
                );
              })}
              {filteredTransfers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Filtre kriterine uygun depo transfer kaydı bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Transfer Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.transferNo} — Depo Transfer Fişi` : ''}
        subtitle={selected ? `${selected.sourceWarehouse} → ${selected.targetWarehouse}` : undefined}
        maxWidth="max-w-xl"
      >
        {selected && (() => {
          const prod = state.products.find((p) => p.id === selected.productId);
          const srcQty = prod?.warehouseStock[selected.sourceWarehouse] ?? 0;
          const tgtQty = prod?.warehouseStock[selected.targetWarehouse] ?? 0;
          return (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div className="flex items-center gap-2 font-bold text-[#0B1F3A]">
                  <Warehouse className="w-4 h-4 text-[#0056A4]" />
                  <span>{selected.sourceWarehouse}</span>
                  <ArrowRight className="w-4 h-4 text-[#0056A4]" />
                  <span>{selected.targetWarehouse}</span>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold tabular-nums">
                  {selected.quantity} Adet
                </span>
              </div>

              <div className="border border-slate-200 rounded-md p-3.5 space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Transfer Edilen Stok</div>
                <div className="font-bold text-slate-900">{prod?.name ?? selected.productId}</div>
                <div className="font-mono text-[11px] text-[#0056A4]">{prod?.sku}</div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                  <div>
                    Kaynak Depo Güncel Stok: <strong className="tabular-nums">{srcQty} Adet</strong>
                  </div>
                  <div>
                    Hedef Depo Güncel Stok: <strong className="tabular-nums">{tgtQty} Adet</strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50/60 border border-slate-200 rounded-md p-3">
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">Transfer Tarihi</span>
                  <strong className="tabular-nums">{selected.date}</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">İşlemi Yapan</span>
                  <strong>{selected.responsibleName}</strong>
                </div>
              </div>

              {selected.notes && (
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-slate-700">
                  <span className="font-semibold text-slate-900">Transfer Notu: </span>
                  {selected.notes}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Depolar Arası Sevk"
        subtitle="Transfer işlemi Ürün Kataloğundaki depo stok dağılımını anında günceller"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kaynak Depo *</label>
              <select
                required
                value={sourceWarehouse}
                onChange={(e) => setSourceWarehouse(e.target.value as MikroWarehouse | '')}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Depo Seçiniz...</option>
                {MIKRO_WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Hedef Depo *</label>
              <select
                required
                value={targetWarehouse}
                onChange={(e) => setTargetWarehouse(e.target.value as MikroWarehouse | '')}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Depo Seçiniz...</option>
                {MIKRO_WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3">
              <label className="block font-medium text-slate-700 mb-1">Ürün / Stok</label>
              <ProductLookup
                products={state.products}
                value={productId}
                onChange={setProductId}
                priceAccess={priceAccess}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Miktar</label>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sorumlu Personel</label>
            <UserSelect
              value={responsibleName}
              onChange={setResponsibleName}
              preferredDeptIds={['dept-ops', 'dept-logistics', 'dept-service']}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white text-xs"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Açıklama</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transfer nedeni / proje notu..."
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Transferi Onayla
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
