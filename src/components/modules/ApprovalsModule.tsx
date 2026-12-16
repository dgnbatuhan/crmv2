import React, { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { AccessDeniedBanner, PageHeader } from '../ui/CorporateUI';
import { calcLineTotals } from '../../utils/permissions';
import { ApprovalHistoryEntry } from '../../types/crm';

interface ApprovalItem {
  id: string;
  kind: 'quote' | 'order';
  documentNo: string;
  customerId: string;
  departmentId: string;
  requestedAt: string;
  reason: string;
  note?: string;
  history: ApprovalHistoryEntry[];
  amount: number;
};

export const ApprovalsModule: React.FC = () => {
  const { state, systemSettings, hasModulePerm, canViewDept, fieldAccess, formatAmount, decideApproval } = useCRM();
  const permission = hasModulePerm('approvals');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const canSeeAmount = fieldAccess('unitPrice') !== 'hidden';

  const pending = useMemo<ApprovalItem[]>(() => [
    ...state.quotes
      .filter((quote) => quote.status === 'Onay Bekliyor' && canViewDept(quote.ownerDepartmentId))
      .map((quote) => ({
        id: quote.id,
        kind: 'quote' as const,
        documentNo: quote.quoteNo,
        customerId: quote.customerId,
        departmentId: quote.ownerDepartmentId,
        requestedAt: quote.issueDate,
        reason: quote.approvalReason || 'Manuel teklif onay talebi',
        note: quote.approvalNote,
        history: quote.approvalHistory ?? [],
        amount: calcLineTotals(quote.items, systemSettings.exchangeRates).grandTotal,
      })),
    ...state.orders
      .filter((order) => order.status === 'Onay Bekliyor' && canViewDept(order.ownerDepartmentId))
      .map((order) => ({
        id: order.id,
        kind: 'order' as const,
        documentNo: order.orderNo,
        customerId: order.customerId,
        departmentId: order.ownerDepartmentId,
        requestedAt: order.orderDate,
        reason: order.approvalReason || 'Manuel sipariş onay talebi',
        note: order.approvalNote,
        history: order.approvalHistory ?? [],
        amount: calcLineTotals(order.items, systemSettings.exchangeRates).grandTotal,
      })),
  ], [state.quotes, state.orders, canViewDept]);

  if (!permission.view || !permission.approve) {
    return <AccessDeniedBanner moduleName="Onay Merkezi" />;
  }

  const handleDecision = async (item: ApprovalItem, decision: 'approve' | 'reject') => {
    const reason = reasons[item.id]?.trim() || '';
    const result = await decideApproval(item.kind, item.id, decision, reason);
    setMessage(result.message);
    if (result.ok) {
      setReasons((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    }
  };

  return (
    <div>
      <PageHeader
        title="Onay Merkezi"
      />
      {message && <div role="status" className="mb-3 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">{message}</div>}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Belge / Tarih</th>
              <th className="px-3 py-2">Cari</th>
              <th className="px-3 py-2">Talep Gerekçesi</th>
              {canSeeAmount && <th className="px-3 py-2 text-right">Tutar (TL)</th>}
              <th className="px-3 py-2">Karar gerekçesi ve işlem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pending.map((item) => {
              const customer = state.customers.find((candidate) => candidate.id === item.customerId);
              return (
                <tr key={`${item.kind}-${item.id}`} className="align-top">
                  <td className="px-3 py-3">
                    <div className="font-mono font-semibold text-[#0056A4]">{item.documentNo}</div>
                    <div className="text-[10px] text-slate-500">{item.kind === 'quote' ? 'Teklif' : 'Sipariş'} · {item.requestedAt}</div>
                  </td>
                  <td className="px-3 py-3">{customer?.name ?? 'Cari bilgisi yok'}</td>
                  <td className="px-3 py-3 text-amber-800">{item.reason}</td>
                  {canSeeAmount && <td className="px-3 py-3 text-right font-semibold">{formatAmount(item.amount)}</td>}
                  <td className="min-w-64 px-3 py-3">
                    {item.note && <div className="mb-1 text-[10px] text-slate-500">Önceki karar: {item.note}</div>}
                    {item.history.map((entry, index) => (
                      <div key={`${entry.decidedAt}-${index}`} className="mb-1 text-[10px] text-slate-500">
                        {entry.reviewerName} · {entry.decision === 'approved' ? 'Onayladı' : 'Revizyon istedi'} · {entry.decidedAt}: {entry.reason}
                      </div>
                    ))}
                    <textarea
                      value={reasons[item.id] ?? ''}
                      onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                      rows={2}
                      placeholder="Karar gerekçesi zorunludur"
                      className="w-full rounded border border-slate-300 p-2"
                    />
                    <div className="mt-1 flex gap-1">
                      <button type="button" onClick={() => void handleDecision(item, 'approve')} className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 font-semibold text-white">
                        <Check className="h-3 w-3" /> Onayla
                      </button>
                      <button type="button" onClick={() => void handleDecision(item, 'reject')} className="inline-flex items-center gap-1 rounded bg-rose-700 px-2 py-1 font-semibold text-white">
                        <X className="h-3 w-3" /> Reddet / Revize İste
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {pending.length === 0 && (
              <tr><td colSpan={canSeeAmount ? 5 : 4} className="px-4 py-10 text-center text-slate-400">Bekleyen onay bulunmuyor.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
