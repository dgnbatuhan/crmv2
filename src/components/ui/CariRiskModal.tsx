import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { Customer } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { Modal } from './CorporateUI';

/**
 * Exact 12-Column Mikro ERP / Porkod "CARİ RİSK" Popup
 */
export const CariRiskModal: React.FC<{
  customer: Customer | null;
  onClose: () => void;
  formatAmount: (amountTRY: number) => string;
  orderBalanceTRY?: number;
}> = ({ customer, onClose, formatAmount, orderBalanceTRY = 0 }) => {
  const { fieldAccess, canViewDept } = useCRM();
  if (!customer) return null;

  const finAccess = fieldAccess('customerFinancials');
  if (finAccess === 'hidden' || !canViewDept(customer.ownerDepartmentId)) {
    return (
      <Modal
        open={!!customer}
        onClose={onClose}
        title="Cari Risk Özeti"
        maxWidth="max-w-md"
      >
        <div className="p-4 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md">
          Bu carinin finansal risk verilerini görüntüleme yetkiniz bulunmuyor.
        </div>
      </Modal>
    );
  }

  const openAccountRisk = customer.balance;
  const hasRiskData = customer.porkodCreditDataAvailable !== false;
  const checkRisk = 0;
  const noteRisk = 0;
  const otherRisk = 0;
  const totalRisk = openAccountRisk + orderBalanceTRY + checkRisk + noteRisk + otherRisk;
  const availableRisk = Math.max(0, customer.creditLimit - totalRisk);
  const exceedPct =
    customer.creditLimit > 0 && totalRisk > customer.creditLimit
      ? Math.round(((totalRisk - customer.creditLimit) / customer.creditLimit) * 100)
      : 0;

  const unavailable = 'ERP verisi yok';
  const metrics = [
    { label: '1. RİSK LİMİTİ', value: hasRiskData ? formatAmount(customer.creditLimit) : unavailable },
    { label: '2. TOPLAM RİSK', value: hasRiskData ? formatAmount(totalRisk) : unavailable, bold: true },
    { label: '3. AÇIK HESAP RİSKİ', value: hasRiskData ? formatAmount(openAccountRisk) : unavailable },
    { label: '4. SİPARİŞ BAKİYESİ', value: hasRiskData ? formatAmount(orderBalanceTRY) : unavailable },
    { label: '5. TOPLAM ÇEK RİSKİ', value: hasRiskData ? formatAmount(checkRisk) : unavailable },
    { label: '6. TOPLAM SENET RİSKİ', value: hasRiskData ? formatAmount(noteRisk) : unavailable },
    { label: '7. TOPLAM DİĞER RİSKİ', value: hasRiskData ? formatAmount(otherRisk) : unavailable },
    { label: '8. KULLANILABİLİR RİSK', value: hasRiskData ? formatAmount(availableRisk) : unavailable, highlight: true },
    { label: '9. KREDİ AŞIM YÜZDESİ', value: hasRiskData ? `%${exceedPct}` : unavailable, danger: exceedPct > 0 },
    { label: '10. ORTALAMA VADE', value: unavailable },
    { label: '11. KREDİ LİMİTİ', value: hasRiskData ? formatAmount(customer.creditLimit) : unavailable },
    { label: '12. DÖVİZ SEMBOLÜ', value: unavailable },
  ];

  return (
    <Modal
      open={!!customer}
      onClose={onClose}
      title={`CARİ RİSK ANALİZİ — ${customer.code}`}
      subtitle={`${customer.name} • Canlı Risk Kartı`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4 text-xs">
        <div
          className={`flex items-center justify-between p-3 rounded-md border ${
            !hasRiskData
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : exceedPct > 0
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2 font-semibold">
            {!hasRiskData ? (
              <AlertTriangle className="w-4 h-4" />
            ) : exceedPct > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {!hasRiskData
              ? 'Cari risk alanları Porkod sorgusunda yer almıyor'
              : exceedPct > 0
              ? `Kredi Limiti %${exceedPct} Aşılmış — Finans Onayı Gerekli`
              : 'Cari Risk Durumu Uygun — İşlem Onaylanabilir'}
          </span>
          <span className="font-mono text-[11px]">{customer.accountingCode}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {metrics.map((m) => (
            <div
              key={m.label}
              className={`border rounded-md p-3 tabular-nums ${
                m.danger
                  ? 'bg-red-50 border-red-200'
                  : m.highlight
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              <div className="text-[10px] font-bold text-slate-500 uppercase">{m.label}</div>
              <div
                className={`text-sm font-bold mt-1 ${
                  m.danger
                    ? 'text-red-700'
                    : m.highlight
                      ? 'text-emerald-800'
                      : 'text-slate-900'
                }`}
              >
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
};
