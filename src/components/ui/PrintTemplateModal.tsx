import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Zap } from 'lucide-react';
import {
  Customer,
  Invoice,
  OrderLineItem,
  Product,
  SalesOrder,
  SalesQuote,
  ShipmentRecord,
  StartupForm,
} from '../../types/crm';
import { calcLineTotals } from '../../utils/permissions';
import { DEFAULT_EXCHANGE_RATES, formatMoney } from '../../services/mikroErpAdapter';
import { useCRM } from '../../context/CRMContext';

export type PrintTemplatePayload =
  | { kind: 'quote'; data: SalesQuote; lang?: 'tr' | 'en' }
  | { kind: 'order'; data: SalesOrder }
  | { kind: 'shipment'; data: ShipmentRecord }
  | { kind: 'invoice'; data: Invoice }
  | { kind: 'startup'; data: StartupForm };

export const PrintTemplateModal: React.FC<{
  payload: PrintTemplatePayload | null;
  onClose: () => void;
  customers: Customer[];
  products: Product[];
  companyFullName: string;
  hideFinancials?: boolean;
}> = ({ payload, onClose, customers, products, companyFullName, hideFinancials = false }) => {
  const { systemSettings } = useCRM();

  React.useEffect(() => {
    if (!payload) return;
    document.body.classList.add('printing-document');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.classList.remove('printing-document');
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [payload, onClose]);

  if (!payload) return null;

  const liveRates = {
    TRY: 1,
    USD: systemSettings.exchangeRates.USD || DEFAULT_EXCHANGE_RATES.USD,
    EUR: systemSettings.exchangeRates.EUR || DEFAULT_EXCHANGE_RATES.EUR,
    updatedAt: DEFAULT_EXCHANGE_RATES.updatedAt,
  };
  const templateCode =
    payload.kind === 'quote'
      ? payload.lang === 'en'
        ? 'quote_en'
        : 'quote_tr'
      : payload.kind === 'order'
        ? 'order_cargo'
        : payload.kind === 'shipment'
          ? 'shipment_waybill'
          : payload.kind === 'invoice'
            ? 'invoice_official'
            : 'startup_report';
  const tpl = systemSettings.templates.find((t) => t.code === templateCode);
  const showMultiCurrency = tpl ? tpl.showMultiCurrency : true;

  const customer = customers.find((c) => c.id === payload.data.customerId);
  const shipAddrId = 'shippingAddressId' in payload.data ? payload.data.shippingAddressId : undefined;
  const shipAddr = customer?.addresses.find((a) => a.id === shipAddrId) ?? customer?.addresses[0];
  const fallbackCustName =
    payload.kind === 'startup' ? payload.data.externalCustomerName : undefined;
  const fallbackAddr =
    payload.kind === 'startup' ? payload.data.externalAddressText : undefined;

  const fmtLineCurrency = (val: number, cur: 'TRY' | 'USD' | 'EUR' | 'GBP' = 'TRY') =>
    new Intl.NumberFormat('tr-TR', {
      style: 'currency',
      currency: cur,
      maximumFractionDigits: cur === 'TRY' ? 0 : 2,
    }).format(val);

  const renderLinesTable = (items: OrderLineItem[], showDelivered = false) => (
    <table className="w-full text-left border-collapse text-[11px] mt-4">
      <thead>
        <tr className="bg-[#0B1F3A] text-white">
          <th className="py-2 px-2.5 border border-slate-300">#</th>
          <th className="py-2 px-2.5 border border-slate-300">Stok Kodu</th>
          <th className="py-2 px-2.5 border border-slate-300">Ürün / Hizmet Açıklaması</th>
          <th className="py-2 px-2.5 border border-slate-300 text-right">Miktar</th>
          {showDelivered && (
            <th className="py-2 px-2.5 border border-slate-300 text-right">Sevk / Kalan</th>
          )}
          {!hideFinancials && (
            <>
              <th className="py-2 px-2.5 border border-slate-300 text-right">Birim Fiyat</th>
              <th className="py-2 px-2.5 border border-slate-300 text-right">İskonto</th>
              <th className="py-2 px-2.5 border border-slate-300 text-right">Net Tutar</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {items.map((it, idx) => {
          const prod = products.find((p) => p.id === it.productId);
          const cur = it.currency ?? (payload.kind === 'quote' ? payload.data.currency : undefined) ?? 'TRY';
          const net =
            it.quantity *
            it.unitPrice *
            (1 - it.discountPercent / 100) *
            (1 - (it.discount2Percent ?? 0) / 100);
          const rem = Math.max(0, it.quantity - (it.deliveredQty ?? 0));
          return (
            <tr key={it.id} className="even:bg-slate-50">
              <td className="py-2 px-2.5 border border-slate-200">{idx + 1}</td>
              <td className="py-2 px-2.5 border border-slate-200 font-mono font-semibold">
                {prod?.sku}
              </td>
              <td className="py-2 px-2.5 border border-slate-200">
                <div className="font-semibold text-slate-900">{prod?.name}</div>
                <div className="text-[10px] text-slate-500">{prod?.powerRating}</div>
              </td>
              <td className="py-2 px-2.5 border border-slate-200 text-right tabular-nums">
                {it.quantity} Adet
              </td>
              {showDelivered && (
                <td className="py-2 px-2.5 border border-slate-200 text-right tabular-nums">
                  {it.deliveredQty ?? 0} / <strong>{rem}</strong>
                </td>
              )}
              {!hideFinancials && (
                <>
                  <td className="py-2 px-2.5 border border-slate-200 text-right tabular-nums">
                    {fmtLineCurrency(it.unitPrice, cur)}
                  </td>
                  <td className="py-2 px-2.5 border border-slate-200 text-right tabular-nums">
                    %{it.discountPercent}
                    {it.discount2Percent ? ` + %${it.discount2Percent}` : ''}
                  </td>
                  <td className="py-2 px-2.5 border border-slate-200 text-right font-semibold tabular-nums">
                    {fmtLineCurrency(net, cur)}
                  </td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const renderMultiCurrencyTotals = (items: OrderLineItem[]) => {
    if (hideFinancials) return null;
    const t = calcLineTotals(items);
    const rows = [
      { label: 'BRÜT TOPLAM', val: t.subTotal },
      { label: 'TOPLAM İSKONTO', val: t.discountTotal },
      { label: 'ARA TUTAR (KDV HARİÇ)', val: t.netTotal },
      { label: 'KDV (%20)', val: t.vatTotal },
      { label: 'GENEL TOPLAM', val: t.grandTotal, bold: true },
    ];
    return (
      <div className="mt-5 flex justify-end">
        <table className="w-full max-w-lg text-[11px] border-collapse tabular-nums">
          <thead>
            <tr className="bg-slate-100 text-slate-700">
              <th className="py-1.5 px-2.5 border border-slate-300 text-left">TOPLAMLAR</th>
              <th className="py-1.5 px-2.5 border border-slate-300 text-right">TL (₺)</th>
              {showMultiCurrency && (
                <>
                  <th className="py-1.5 px-2.5 border border-slate-300 text-right">USD ($)</th>
                  <th className="py-1.5 px-2.5 border border-slate-300 text-right">EUR (€)</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.bold ? 'bg-[#0B1F3A] text-white font-bold' : ''}>
                <td className="py-1.5 px-2.5 border border-slate-300">{r.label}</td>
                <td className="py-1.5 px-2.5 border border-slate-300 text-right">
                  {formatMoney(r.val, 'TRY', liveRates)}
                </td>
                {showMultiCurrency && (
                  <>
                    <td className="py-1.5 px-2.5 border border-slate-300 text-right">
                      {formatMoney(r.val, 'USD', liveRates)}
                    </td>
                    <td className="py-1.5 px-2.5 border border-slate-300 text-right">
                      {formatMoney(r.val, 'EUR', liveRates)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const isEn = payload.kind === 'quote' && payload.lang === 'en';
  const defaultHeader =
    payload.kind === 'quote'
      ? isEn
        ? 'PROFORMA INVOICE'
        : 'KURUMSAL FİYAT TEKLİF FORMU'
      : payload.kind === 'order'
        ? 'SİPARİŞ & DEPO SEVK / KARGO FORMU'
        : payload.kind === 'shipment'
          ? 'SEVK İRSALİYESİ & LOJİSTİK TESLİM FORMU'
          : payload.kind === 'invoice'
            ? 'KURUMSAL FATURA & TAHSİLAT ÖZETİ'
            : 'TEKNİK SERVİS DEVREYE ALMA (STARTUP) TUTANAĞI';
  const docRef =
    payload.kind === 'quote'
      ? `${payload.data.quoteNo} (Rev.${payload.data.revisionNo})`
      : payload.kind === 'order'
        ? payload.data.orderNo
        : payload.kind === 'shipment'
          ? `${payload.data.shipmentNo} / ${payload.data.waybillNo}`
          : payload.kind === 'invoice'
            ? payload.data.invoiceNo
            : payload.data.startupNo;
  const docTitle = `${payload.kind === 'shipment' || payload.kind === 'invoice' ? defaultHeader : tpl?.headerTitle || defaultHeader} — ${docRef}`;

  return createPortal(
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="print-modal-portal fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="print-modal-card bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-slate-300">
        {/* Toolbar (hidden on print) */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-100 border-b border-slate-200 print:hidden">
          <div className="text-xs font-semibold text-slate-700">
            Belge Önizleme (Yazdır / PDF Kaydet)
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
            >
              <Printer className="w-3.5 h-3.5" />
              Yazdır / PDF İndir
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="print-sheet p-8 overflow-y-auto bg-white text-slate-900">
          {/* Corporate Letterhead */}
          <div className="flex items-start justify-between border-b-2 border-[#0B1F3A] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded bg-[#D9232E] flex items-center justify-center">
                <Zap className="w-6 h-6 text-white fill-white" />
              </div>
              <div>
                <div className="text-lg font-extrabold tracking-wide text-[#0B1F3A]">
                  TUNÇMATİK ELEKTRİK
                </div>
                <div className="text-[11px] text-slate-600">{companyFullName}</div>
                <div className="text-[10px] text-slate-400">
                  Tunçmatik Kurumsal CRM • www.tuncmatik.com
                </div>
              </div>
            </div>
            <div className="text-right text-[11px]">
              <div className="font-bold text-[#0056A4] text-xs">{docTitle}</div>
              <div className="text-slate-500 mt-1">
                Kur: 1 USD = {liveRates.USD} TL • 1 EUR = {liveRates.EUR} TL
              </div>
            </div>
          </div>

          {/* Customer & Address Grid */}
          <div className="grid grid-cols-2 gap-4 mt-4 text-[11px]">
            <div className="border border-slate-200 rounded p-3">
              <div className="font-bold text-[#0B1F3A] uppercase text-[10px] mb-1">
                Cari & Fatura Bilgileri
              </div>
              <div className="font-bold text-slate-900">{customer?.name ?? fallbackCustName ?? '—'}</div>
              <div className="text-slate-600 mt-0.5">
                Mikro Kod: <span className="font-mono">{customer?.code ?? 'DIŞ-PORTAL'}</span> • VKN:{' '}
                <span className="font-mono">{customer?.taxNumber ?? '—'}</span> ({customer?.taxOffice ?? '—'})
              </div>
              <div className="text-slate-600 mt-1">{customer?.billingAddress ?? fallbackAddr ?? '—'}</div>
            </div>

            <div className="border border-slate-200 rounded p-3">
              <div className="font-bold text-[#0B1F3A] uppercase text-[10px] mb-1">
                Sevk Adresi & Teslimat Bilgileri
              </div>
              <div className="font-bold text-slate-900">{shipAddr?.label ?? 'Kurulum Lokasyonu'}</div>
              <div className="text-slate-600 mt-0.5">{shipAddr?.fullAddress ?? fallbackAddr ?? '—'}</div>
              <div className="text-slate-600 mt-1">
                Yetkili: {shipAddr?.contactName} • {shipAddr?.contactPhone}
              </div>
            </div>
          </div>

          {/* Template Specific Content */}
          {payload.kind === 'quote' && (
            <>
              <div className="grid grid-cols-4 gap-2 mt-3 text-[11px] bg-slate-50 border border-slate-200 rounded p-2.5">
                <div>
                  <span className="text-slate-500 block text-[10px]">Tarih / Geçerlilik</span>
                  <strong>
                    {payload.data.issueDate} / {payload.data.validUntil}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Teslim Türü</span>
                  <strong>{payload.data.deliveryType ?? 'TEKNİK SERVİS İLE'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Ödeme Planı</span>
                  <strong>{payload.data.paymentPlanDays ?? 30} Gün Vade</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Proje / Sorumluluk Mrk.</span>
                  <strong>{payload.data.projectCode}</strong>
                </div>
              </div>
              {renderLinesTable(payload.data.items, false)}
              {renderMultiCurrencyTotals(payload.data.items)}
            </>
          )}

          {payload.kind === 'order' && (
            <>
              <div className="grid grid-cols-4 gap-2 mt-3 text-[11px] bg-slate-50 border border-slate-200 rounded p-2.5">
                <div>
                  <span className="text-slate-500 block text-[10px]">Sipariş / Teslim</span>
                  <strong>
                    {payload.data.orderDate} → {payload.data.deliveryDate}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Çıkış Deposu</span>
                  <strong>{payload.data.warehouse}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Teslim / Kargo Türü</span>
                  <strong>{payload.data.deliveryType ?? 'T02 - KURUMSAL FİLO'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Ödeme Planı</span>
                  <strong>{payload.data.paymentPlanDays ?? 30} Gün Vade</strong>
                </div>
              </div>
              {renderLinesTable(payload.data.items, true)}
              {renderMultiCurrencyTotals(payload.data.items)}
            </>
          )}

          {payload.kind === 'shipment' && (
            <>
              <div className="grid grid-cols-4 gap-2 mt-3 text-[11px] bg-slate-50 border border-slate-200 rounded p-2.5">
                <div>
                  <span className="text-slate-500 block text-[10px]">İrsaliye No</span>
                  <strong className="font-mono">{payload.data.waybillNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Çıkış Deposu</span>
                  <strong>{payload.data.sourceWarehouse}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Nakliye & Plaka</span>
                  <strong>
                    {payload.data.carrier} ({payload.data.vehiclePlate})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Sevk / Teslim</span>
                  <strong>
                    {payload.data.dispatchDate}
                    {payload.data.deliveredDate ? ` → ${payload.data.deliveredDate}` : ''}
                  </strong>
                </div>
              </div>
              {renderLinesTable(payload.data.items, false)}
              {renderMultiCurrencyTotals(payload.data.items)}
            </>
          )}

          {payload.kind === 'invoice' && (
            <div className="mt-4 space-y-4 text-[11px]">
              <div className="grid grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded p-2.5">
                <div>
                  <span className="text-slate-500 block text-[10px]">Fatura Tipi / e-Fatura</span>
                  <strong>
                    {payload.data.invoiceType} ({payload.data.eInvoiceType})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Kaynak Evrak</span>
                  <strong className="font-mono">
                    {payload.data.sourceType}: {payload.data.sourceRef}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Düzenleme / Vade</span>
                  <strong>
                    {payload.data.issueDate} → {payload.data.dueDate}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Ödeme Durumu</span>
                  <strong>{payload.data.status}</strong>
                </div>
              </div>

              {!hideFinancials && (
                <div className="flex justify-end">
                  <table className="w-full max-w-md text-[11px] border-collapse tabular-nums">
                    <tbody>
                      <tr>
                        <td className="py-1.5 px-3 border border-slate-300 bg-slate-50">BRÜT ARA TOPLAM</td>
                        <td className="py-1.5 px-3 border border-slate-300 text-right">
                          {formatMoney(payload.data.subTotal, 'TRY', liveRates)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 border border-slate-300 bg-slate-50">İSKONTO TOPLAMI</td>
                        <td className="py-1.5 px-3 border border-slate-300 text-right text-red-700">
                          -{formatMoney(payload.data.discountTotal, 'TRY', liveRates)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 border border-slate-300 bg-slate-50">KDV (%20)</td>
                        <td className="py-1.5 px-3 border border-slate-300 text-right">
                          {formatMoney(payload.data.vatTotal, 'TRY', liveRates)}
                        </td>
                      </tr>
                      <tr className="bg-[#0B1F3A] text-white font-bold">
                        <td className="py-2 px-3 border border-slate-300">GENEL TOPLAM</td>
                        <td className="py-2 px-3 border border-slate-300 text-right">
                          {formatMoney(payload.data.grandTotal, 'TRY', liveRates)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 border border-slate-300 bg-emerald-50 font-semibold text-emerald-800">
                          TAHSİL EDİLEN
                        </td>
                        <td className="py-1.5 px-3 border border-slate-300 text-right font-semibold text-emerald-800">
                          {formatMoney(payload.data.paidAmount, 'TRY', liveRates)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 border border-slate-300 bg-red-50 font-semibold text-red-800">
                          KALAN BAKİYE
                        </td>
                        <td className="py-1.5 px-3 border border-slate-300 text-right font-semibold text-red-800">
                          {formatMoney(
                            Math.max(0, payload.data.grandTotal - payload.data.paidAmount),
                            'TRY',
                            liveRates
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {payload.kind === 'startup' && (
            <div className="mt-4 space-y-4 text-[11px]">
              <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded p-3">
                <div>
                  <span className="text-slate-500 block text-[10px]">Seri Numaraları</span>
                  <strong className="font-mono">{payload.data.serialNumbers.join(', ')}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Devreye Alma / Garanti Bitiş</span>
                  <strong>
                    {payload.data.commissionDate} → {payload.data.warrantyEndDate}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Servis Hareketi</span>
                  <strong>{payload.data.serviceMovement}</strong>
                </div>
              </div>

              {payload.data.measurementsAvailable === false ? (
                <div className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  ERP ölçüm verisi sağlamadığı için ölçüm alanları rapora eklenmedi.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="border border-slate-200 rounded p-3">
                    <div className="font-bold text-[#0B1F3A] mb-2">KGK Giriş (Input) Ölçümleri</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <span>Faz R: <strong>{payload.data.measurements.inputR ?? payload.data.measurements.inputVoltageV} VAC</strong></span>
                      <span>Faz S: <strong>{payload.data.measurements.inputS ?? payload.data.measurements.inputVoltageV} VAC</strong></span>
                      <span>Faz T: <strong>{payload.data.measurements.inputT ?? payload.data.measurements.inputVoltageV} VAC</strong></span>
                      <span>Frekans: <strong>{payload.data.measurements.frequencyHz} Hz</strong></span>
                      <span>Nötr-Toprak: <strong>{payload.data.measurements.inputNeutralGroundV ?? 0.8} V</strong></span>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded p-3">
                    <div className="font-bold text-[#0B1F3A] mb-2">KGK Çıkış (Output) & Akü</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <span>Çıkış R: <strong>{payload.data.measurements.outputR ?? payload.data.measurements.outputVoltageV} VAC</strong></span>
                      <span>Çıkış S: <strong>{payload.data.measurements.outputS ?? payload.data.measurements.outputVoltageV} VAC</strong></span>
                      <span>Çıkış T: <strong>{payload.data.measurements.outputT ?? payload.data.measurements.outputVoltageV} VAC</strong></span>
                      <span>Yük Oranı: <strong>%{payload.data.measurements.loadPercent}</strong></span>
                      <span>Akü Şarj: <strong>{payload.data.measurements.batteryVoltageV} VDC</strong></span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notes, Template Terms, Bank Info & Signatures */}
          {payload.data.notes && (
            <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700">
              <strong>Belge Notu:</strong> {payload.data.notes}
            </div>
          )}

          {(tpl?.termsText || tpl?.bankInfo) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 text-[10px]">
              {tpl.termsText && (
                <div className="p-2.5 bg-slate-50/70 border border-slate-200 rounded text-slate-600 whitespace-pre-line">
                  <div className="font-bold text-[#0B1F3A] uppercase mb-1">
                    {isEn ? 'Terms & Conditions' : 'Genel Ticari Şartlar'}
                  </div>
                  {tpl.termsText}
                </div>
              )}
              {tpl.bankInfo && !hideFinancials && (
                <div className="p-2.5 bg-slate-50/70 border border-slate-200 rounded text-slate-600 whitespace-pre-line font-mono">
                  <div className="font-sans font-bold text-[#0B1F3A] uppercase mb-1">
                    {isEn ? 'Bank & IBAN Details' : 'Banka & IBAN Bilgileri'}
                  </div>
                  {tpl.bankInfo}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-8 mt-8 pt-4 border-t border-slate-200 text-[11px]">
            <div>
              <div className="font-bold text-slate-800">TUNÇMATİK ELEKTRİK YETKİLİSİ</div>
              <div className="text-slate-400 mt-8 border-b border-dashed border-slate-300 pb-1">
                İmza / Kaşe
              </div>
            </div>
            <div>
              <div className="font-bold text-slate-800">MÜŞTERİ / TESLİM ALAN YETKİLİ</div>
              <div className="text-slate-400 mt-8 border-b border-dashed border-slate-300 pb-1">
                İmza / Kaşe
              </div>
            </div>
          </div>

          {tpl?.footerNote && (
            <div className="mt-5 pt-2 border-t border-slate-100 text-center text-[10px] text-slate-400">
              {tpl.footerNote}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
