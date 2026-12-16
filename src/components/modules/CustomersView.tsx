import React, { useMemo, useState } from 'react';
import {
  Building2,
  CreditCard,
  FileText,
  MapPin,
  Plus,
  Save,
  Search,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { Customer } from '../../types/crm';
import { RESPONSIBILITY_CENTERS } from '../../services/mikroErpAdapter';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';
import { CariRiskModal } from '../ui/CariRiskModal';
import { CustomFieldsSection } from '../ui/CustomFieldsSection';
import { UserSelect } from '../ui/UserSelect';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { exportToCsv } from '../../utils/exportCsv';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { calcLineTotals } from '../../utils/permissions';

interface LiveAddressRow {
  id: string;
  customerCode: string;
  customerName?: string;
  customerId?: string;
  addressNo?: string;
  label: string;
  city: string;
  district: string;
  fullAddress: string;
  contactName: string;
  contactPhone: string;
  fromPorkod?: boolean;
}

export const CustomersView: React.FC = () => {
  const {
    state,
    activeUser,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
    getCustomerOpenOrdersTRY,
    addCustomer,
    updateCustomer,
    searchPorkod,
    mikroLiveConnected,
  } = useCRM();

  const perm = hasModulePerm('customers');
  const finAccess = fieldAccess('customerFinancials');
  const addrAccess = fieldAccess('shippingAddress');

  const [activeTab, setActiveTab] = useState<'cariler' | 'sevkAdresleri'>('cariler');

  // --- CARILER FILTER STATE ---
  const CUST_DEFAULT_FILTERS: Record<string, string> = {
    connectionType: '',
    code: '',
    name: '',
    taxNumber: '',
    customerGroup: '',
    sector: '',
    city: '',
    salesRepCode: '',
  };
  const CUST_FILTER_FIELDS: PorkodFilterField[] = [
    {
      key: 'connectionType',
      label: 'Bağlantı Tipi',
      type: 'select',
      options: [
        { value: '', label: 'Tümü (99)' },
        { value: 'Müşteri', label: 'Müşteri' },
        { value: 'Bayi', label: 'Bayi' },
        { value: 'Dağıtıcı', label: 'Dağıtıcı' },
        { value: 'Son Kullanıcı', label: 'Son Kullanıcı' },
      ],
    },
    { key: 'code', label: 'Cari Kodu', type: 'text', placeholder: 'M1.015624...' },
    { key: 'name', label: 'Firma Unvanı', type: 'text', placeholder: 'Unvan ara...' },
    { key: 'taxNumber', label: 'VKN / TCKN', type: 'text', placeholder: 'Vergi no...' },
    {
      key: 'customerGroup',
      label: 'Müşteri Grubu',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'KURUMSAL', label: 'KURUMSAL' },
        { value: 'BAYİ', label: 'BAYİ' },
        { value: 'GES', label: 'GES' },
        { value: 'VERİ MERKEZİ', label: 'VERİ MERKEZİ' },
      ],
    },
    { key: 'sector', label: 'Sektör', type: 'text', placeholder: 'Sektör...' },
    { key: 'city', label: 'Şehir', type: 'text', placeholder: 'İstanbul, Ankara...' },
    { key: 'salesRepCode', label: 'Sorumlu Kodu', type: 'text', placeholder: 'CP.0166...' },
  ];
  const [custDraftFilters, setCustDraftFilters] = useState<Record<string, string>>(CUST_DEFAULT_FILTERS);
  const [custAppliedFilters, setCustAppliedFilters] = useState<Record<string, string> | null>(null);
  const [custSearching, setCustSearching] = useState(false);
  const [custTotalInDb, setCustTotalInDb] = useState<number | undefined>(undefined);
  const [custWarning, setCustWarning] = useState<string | null>(null);
  const [custLoadedCount, setCustLoadedCount] = useState(0);
  const [custQueryFilters, setCustQueryFilters] = useState<Record<string, string> | null>(null);
  const [custLiveResultIds, setCustLiveResultIds] = useState<Set<string> | null>(null);
  const [custLoadingMore, setCustLoadingMore] = useState(false);

  // --- SEVK ADRESLERI FILTER STATE ---
  const ADDR_DEFAULT_FILTERS: Record<string, string> = {
    customerCode: '',
    customerName: '',
    label: '',
    city: '',
    district: '',
    text: '',
  };
  const ADDR_FILTER_FIELDS: PorkodFilterField[] = [
    { key: 'customerCode', label: 'Cari Kodu (Canlı)', type: 'text', placeholder: 'M1.015624...' },
    { key: 'customerName', label: 'Cari Unvanı', type: 'text', placeholder: 'Firma adı...' },
    { key: 'label', label: 'Adres / Şube Adı', type: 'text', placeholder: 'Merkez, Depo...' },
    { key: 'city', label: 'İl (Şehir)', type: 'text', placeholder: 'İstanbul...' },
    { key: 'district', label: 'İlçe', type: 'text', placeholder: 'Ümraniye...' },
    { key: 'text', label: 'Adres / Yetkili', type: 'text', placeholder: 'Cadde, yetkili...' },
  ];
  const [addrDraftFilters, setAddrDraftFilters] = useState<Record<string, string>>(ADDR_DEFAULT_FILTERS);
  const [addrAppliedFilters, setAddrAppliedFilters] = useState<Record<string, string> | null>(null);
  const [addrSearching, setAddrSearching] = useState(false);
  const [addrLiveRows, setAddrLiveRows] = useState<LiveAddressRow[]>([]);
  const [addrWarning, setAddrWarning] = useState<string | null>(null);

  const [selected, setSelected] = useState<Customer | null>(null);
  const [editDraft, setEditDraft] = useState<Customer | null>(null);
  const [newBranchLabel, setNewBranchLabel] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('İstanbul');
  const [newBranchAddr, setNewBranchAddr] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);
  const [riskCustomer, setRiskCustomer] = useState<Customer | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'general' | 'commercial' | 'service' | 'finance' | 'timeline'>('general');

  const openDetail = (c: Customer) => {
    setSelected(c);
    setEditDraft(JSON.parse(JSON.stringify(c)) as Customer);
    setDetailTab('general');
    setSavedBanner(false);
  };

  const handleSaveEdit = () => {
    if (!editDraft || !perm.edit) return;
    updateCustomer(editDraft);
    setSelected(editDraft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2000);
  };

  const handleAddBranchAddress = () => {
    if (!editDraft || !newBranchLabel.trim() || !newBranchAddr.trim()) return;
    const updated: Customer = {
      ...editDraft,
      addresses: [
        ...editDraft.addresses,
        {
          id: `addr-${Date.now()}`,
          label: newBranchLabel.trim(),
          city: newBranchCity.trim() || 'İstanbul',
          district: 'Merkez',
          fullAddress: newBranchAddr.trim(),
          contactName: 'Yetkili',
          contactPhone: editDraft.phone,
        },
      ],
    };
    setEditDraft(updated);
    updateCustomer(updated);
    setSelected(updated);
    setNewBranchLabel('');
    setNewBranchAddr('');
  };

  // New Customer Form State
  const [name, setName] = useState('');
  const [taxOffice, setTaxOffice] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [sector, setSector] = useState('');
  const [customerGroup, setCustomerGroup] = useState<Customer['customerGroup']>('KURUMSAL');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shipLabel, setShipLabel] = useState('Merkez Depo / Şube');
  const [shipCity, setShipCity] = useState('İstanbul');
  const [shipDistrict, setShipDistrict] = useState('');
  const [shipAddress, setShipAddress] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState(1500000);

  const handleCustSearch = async () => {
    setCustSearching(true);
    setCustWarning(null);
    const f = { ...custDraftFilters };
    const res = await searchPorkod<Customer>('customers', f, 100);
    if (res.fromLive) {
      setCustTotalInDb(res.totalInDb);
      setCustLoadedCount(res.nextOffset);
      setCustQueryFilters(f);
      setCustLiveResultIds(new Set(res.items.map((customer) => customer.id)));
    } else {
      setCustTotalInDb(undefined);
      setCustLoadedCount(0);
      setCustQueryFilters(null);
      setCustLiveResultIds(null);
      if (res.message) setCustWarning(`Yerel veriden filtrelendi (${res.message})`);
    }
    setCustAppliedFilters(f);
    setCustSearching(false);
  };

  const handleCustLoadMore = async () => {
    if (!custQueryFilters || custLoadingMore) return;
    setCustLoadingMore(true);
    const res = await searchPorkod<Customer>('customers', custQueryFilters, 100, custLoadedCount);
    if (res.fromLive) {
      setCustLoadedCount(res.nextOffset);
      setCustTotalInDb(res.totalInDb);
      setCustLiveResultIds((current) =>
        new Set([...(current ?? []), ...res.items.map((customer) => customer.id)])
      );
    } else if (res.message) {
      setCustWarning(`Daha fazla cari yüklenemedi: ${res.message}`);
    }
    setCustLoadingMore(false);
  };

  const handleCustReset = () => {
    setCustDraftFilters(CUST_DEFAULT_FILTERS);
    setCustAppliedFilters(null);
    setCustTotalInDb(undefined);
    setCustLoadedCount(0);
    setCustQueryFilters(null);
    setCustLiveResultIds(null);
    setCustWarning(null);
  };

  const handleAddrSearch = async () => {
    setAddrSearching(true);
    setAddrWarning(null);
    const f = { ...addrDraftFilters };
    if (f.customerCode.trim()) {
      const res = await searchPorkod<LiveAddressRow>('addresses', {
        customerCode: f.customerCode.trim(),
        search: f.text.trim(),
      });
      if (res.fromLive) {
        setAddrLiveRows(res.items.map((it) => ({ ...it, fromPorkod: true })));
      } else {
        setAddrLiveRows([]);
        if (res.message) setAddrWarning(`Yerel adreslerden filtrelendi (${res.message})`);
      }
    } else {
      setAddrLiveRows([]);
    }
    setAddrAppliedFilters(f);
    setAddrSearching(false);
  };

  const handleAddrReset = () => {
    setAddrDraftFilters(ADDR_DEFAULT_FILTERS);
    setAddrAppliedFilters(null);
    setAddrLiveRows([]);
    setAddrWarning(null);
  };

  const filtered = useMemo(() => {
    if (!custAppliedFilters) return [];
    const f = custAppliedFilters;
    const scopedCustomers = state.customers.filter((c) => canViewDept(c.ownerDepartmentId));
    const sourceCustomers = custLiveResultIds
      ? scopedCustomers.filter((customer) => custLiveResultIds.has(customer.id))
      : scopedCustomers;
    return sourceCustomers.filter((c) => {
      if (f.connectionType && c.connectionType !== f.connectionType) return false;
      if (f.code && !c.code.toLowerCase().includes(f.code.trim().toLowerCase())) return false;
      if (f.name && !c.name.toLowerCase().includes(f.name.trim().toLowerCase())) return false;
      if (f.taxNumber && !c.taxNumber.toLowerCase().includes(f.taxNumber.trim().toLowerCase()))
        return false;
      if (f.customerGroup && c.customerGroup !== f.customerGroup) return false;
      if (f.sector && !c.sector.toLowerCase().includes(f.sector.trim().toLowerCase())) return false;
      if (
        f.city &&
        !c.addresses.some((a) => a.city.toLowerCase().includes(f.city.trim().toLowerCase())) &&
        !c.billingAddress.toLowerCase().includes(f.city.trim().toLowerCase())
      )
        return false;
      if (
        f.salesRepCode &&
        !c.salesRepCode.toLowerCase().includes(f.salesRepCode.trim().toLowerCase())
      )
        return false;
      return true;
    });
  }, [state.customers, custAppliedFilters, custLiveResultIds]);

  const filteredAddresses = useMemo<LiveAddressRow[]>(() => {
    if (!addrAppliedFilters || addrAccess === 'hidden') return [];
    const f = addrAppliedFilters;
    const localRows: LiveAddressRow[] = state.customers
      .filter((c) => canViewDept(c.ownerDepartmentId))
      .flatMap((c) =>
      c.addresses.map((a) => ({
        id: `${c.id}-${a.id}`,
        customerCode: c.code,
        customerName: c.name,
        customerId: c.id,
        label: a.label,
        city: a.city,
        district: a.district,
        fullAddress: a.fullAddress,
        contactName: a.contactName,
        contactPhone: a.contactPhone,
      }))
    );
    const liveEnriched = addrLiveRows.map((lr) => {
      const cust = state.customers.find(
        (c) => c.code.toLowerCase() === lr.customerCode.toLowerCase()
      );
      return {
        ...lr,
        customerName: lr.customerName || cust?.name || lr.customerCode,
        customerId: cust?.id,
      };
    });
    const combined =
      liveEnriched.length > 0
        ? [
            ...liveEnriched,
            ...localRows.filter(
              (r) =>
                r.customerCode.toLowerCase() !==
                (f.customerCode.trim() || '').toLowerCase()
            ),
          ]
        : localRows;

    return combined.filter((row) => {
      if (
        f.customerCode &&
        !row.customerCode.toLowerCase().includes(f.customerCode.trim().toLowerCase())
      )
        return false;
      if (
        f.customerName &&
        !(row.customerName || '').toLowerCase().includes(f.customerName.trim().toLowerCase())
      )
        return false;
      if (f.label && !row.label.toLowerCase().includes(f.label.trim().toLowerCase())) return false;
      if (f.city && !row.city.toLowerCase().includes(f.city.trim().toLowerCase())) return false;
      if (f.district && !row.district.toLowerCase().includes(f.district.trim().toLowerCase()))
        return false;
      if (f.text) {
        const needle = f.text.trim().toLowerCase();
        const hit =
          row.fullAddress.toLowerCase().includes(needle) ||
          row.contactName.toLowerCase().includes(needle) ||
          row.contactPhone.toLowerCase().includes(needle);
        if (!hit) return false;
      }
      return true;
    });
  }, [state.customers, addrAppliedFilters, addrLiveRows]);

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Cariler & Sevk Adresleri" />;
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const seq = 3000 + state.customers.length + 1;
    const newCustomer: Customer = {
      id: `cust-${Date.now()}`,
      code: `M1.00${seq}`,
      accountingCode: `120.01.01.01.0${seq}`,
      name: name.trim(),
      connectionType: 'Müşteri',
      customerGroup,
      salesRepCode: activeUser.salesRepCode ?? 'CP.0106',
      responsibilityCenter: RESPONSIBILITY_CENTERS[0].name,
      eInvoiceType: 'Ticari Fatura',
      billingAddress: billingAddress.trim() || `${shipDistrict} / ${shipCity}`,
      taxOffice: taxOffice.trim() || 'İstanbul Vergi Dairesi',
      taxNumber: taxNumber.trim() || String(Math.floor(1000000000 + Math.random() * 8999999999)),
      sector: sector.trim() || 'Kurumsal',
      phone: phone.trim() || '+90 (212) 000 00 00',
      email: email.trim() || 'info@firma.com.tr',
      creditLimit: Number(creditLimit) || 1000000,
      balance: 0,
      ownerDepartmentId: activeUser.departmentId,
      addresses: [
        {
          id: `addr-${Date.now()}`,
          label: shipLabel.trim() || 'Merkez Sevk Adresi',
          city: shipCity.trim() || 'İstanbul',
          district: shipDistrict.trim() || 'Merkez',
          fullAddress: shipAddress.trim() || billingAddress.trim() || `${shipDistrict} / ${shipCity}`,
          contactName: contactName.trim() || 'Yetkili',
          contactPhone: contactPhone.trim() || phone.trim() || '—',
        },
      ],
    };

    addCustomer(newCustomer);
    setCreateOpen(false);
    setName('');
    setTaxOffice('');
    setTaxNumber('');
    setSector('');
    setPhone('');
    setEmail('');
    setBillingAddress('');
    setShipDistrict('');
    setShipAddress('');
    setContactName('');
    setContactPhone('');
  };

  const kpiCustomers = custAppliedFilters ? filtered : state.customers;
  const knownRiskCustomers = kpiCustomers.filter(
    (customer) => customer.porkodCreditDataAvailable !== false
  );
  const missingRiskDataCount = kpiCustomers.length - knownRiskCustomers.length;

  return (
    <div>
      <PageHeader
        title="Cariler & Sevk Adresleri"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Cari Ekle
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Kayıtlı Cari Sayısı',
            value: custTotalInDb ?? kpiCustomers.length,
            badge: custTotalInDb !== undefined
              ? `${kpiCustomers.length} yüklendi`
              : `${kpiCustomers.filter((customer) => customer.customerGroup === 'KURUMSAL').length} Kurumsal`,
            sublabel: custTotalInDb !== undefined
              ? 'Porkod tarafından bildirilen toplam; ek sayfalar yüklendikçe liste detayları artar'
              : `${kpiCustomers.filter((customer) => customer.customerGroup === 'BAYİ').length} Bayi • ${kpiCustomers.filter((customer) => customer.eInvoiceType === 'Ticari Fatura').length} Ticari e-Fatura`,
            accent: 'navy',
            icon: <Building2 className="w-4 h-4" />,
          },
          {
            label: 'Cari Listesinde Görünen Adresler',
            value: kpiCustomers.reduce((sum, customer) => sum + customer.addresses.length, 0),
            sublabel: 'Tam şube listesi ayrı adres sorgusunda görüntülenir',
            accent: 'blue',
            icon: <MapPin className="w-4 h-4" />,
          },
          ...(finAccess !== 'hidden'
            ? [
                {
                  label: `Toplam Cari Bakiye (${state.displayCurrency})`,
                  value: formatAmount(
                    knownRiskCustomers.reduce((sum, customer) => sum + Math.max(0, customer.balance), 0)
                  ),
                  sublabel: `${missingRiskDataCount} / ${kpiCustomers.length} görüntülenen caride ERP risk verisi yok`,
                  accent: 'amber' as const,
                  icon: <CreditCard className="w-4 h-4" />,
                },
                {
                  label: `Toplam Kredi Limiti (${state.displayCurrency})`,
                  value: formatAmount(
                    knownRiskCustomers.reduce((sum, customer) => sum + customer.creditLimit, 0)
                  ),
                  sublabel: 'Yalnızca görüntülenen ve kredi verisi mevcut cariler',
                  accent: 'emerald' as const,
                  icon: <FileText className="w-4 h-4" />,
                },
              ]
            : []),
        ]}
      />

      {/* Sub-Tabs: Cariler | Sevk Adresleri */}
      <div className="flex border-b border-slate-200 mb-4 gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('cariler')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
            activeTab === 'cariler'
              ? 'border-[#0056A4] text-[#0056A4]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          1. Cariler (CARI_L_LISTESI)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sevkAdresleri')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border-b-2 transition-colors ${
            activeTab === 'sevkAdresleri'
              ? 'border-[#0056A4] text-[#0056A4]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          2. Sevk Adresleri (CARI_ADRES_L_LISTESI)
        </button>
      </div>

      {activeTab === 'cariler' ? (
        <>
          <PorkodFilterBar
            title="Filtreleme — Cariler"
            fields={CUST_FILTER_FIELDS}
            values={custDraftFilters}
            onChange={(k, v) => setCustDraftFilters((prev) => ({ ...prev, [k]: v }))}
            onSearch={() => void handleCustSearch()}
            onReset={handleCustReset}
            loading={custSearching}
            hasSearched={custAppliedFilters !== null}
            resultCount={filtered.length}
            totalInDb={custTotalInDb}
            hasMore={custLoadedCount < (custTotalInDb ?? 0)}
            loadingMore={custLoadingMore}
            onLoadMore={() => void handleCustLoadMore()}
            porkodLive={mikroLiveConnected}
            sourceLabel="Canlı Veritabanı"
            warningText={custWarning}
            onExport={() =>
              exportToCsv(
                'tuncmatik_cariler',
                ['Cari Kodu', 'Firma Unvanı', 'Grup', 'e-Fatura', 'VKN', 'Vergi Dairesi', 'Telefon', 'E-Posta'],
                filtered.map((c) => [
                  c.code,
                  c.name,
                  c.customerGroup,
                  c.eInvoiceType,
                  c.taxNumber,
                  c.taxOffice,
                  c.phone,
                  c.email,
                ])
              )
            }
          />

          {custAppliedFilters === null ? (
            <FilterIdleState
              title="Cari Listesi Sorgu Bekliyor"
              description="Cariler otomatik yüklenmez. Yukarıdan cari kodu, unvan, VKN, grup veya şehir filtresini girip Ara butonuna tıklayın."
              onSearch={() => void handleCustSearch()}
              loading={custSearching}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Mikro Cari Kodu</th>
                      <th className="py-3 px-4">Firma Unvanı & Sektör</th>
                      <th className="py-3 px-4">Grup / e-Fatura</th>
                      <th className="py-3 px-4">VKN / Daire</th>
                      <th className="py-3 px-4">Sevk Adresi</th>
                      {finAccess !== 'hidden' && (
                        <th className="py-3 px-4 text-right">Bakiye / Limit</th>
                      )}
                      <th className="py-3 px-4 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const usedPct =
                  c.porkodCreditDataAvailable === false || c.creditLimit <= 0
                    ? null
                    : Math.min(100, Math.round((c.balance / c.creditLimit) * 100));
                return (
                  <tr
                    key={c.id}
                    onClick={() => openDetail(c)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{c.code}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {c.accountingCode || 'Muhasebe kodu ERP sorgusunda yok'}
                      </div>
                      {c.porkodRecordIncomplete && (
                        <div className="mt-1 text-[10px] font-semibold text-amber-700">
                          Kısmi ERP kaydı
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {c.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{c.sector} • {c.phone}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {c.customerGroup}
                      </span>
                      <div className="text-[10px] text-emerald-700 mt-0.5">{c.eInvoiceType}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-slate-800">{c.taxNumber}</div>
                      <div className="text-[10px] text-slate-400">{c.taxOffice}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <MapPin className="w-3 h-3 text-[#D9232E]" />
                        {c.addresses.length} Lokasyon
                      </span>
                      <div className="text-[10px] text-slate-400">
                        {c.addresses.map((a) => a.city).join(', ')}
                      </div>
                    </td>
                    {finAccess !== 'hidden' && (
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {c.porkodCreditDataAvailable === false ? 'ERP verisi yok' : formatAmount(c.balance)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {c.porkodCreditDataAvailable === false
                            ? 'Bakiye / limit alınmadı'
                            : `Limit: ${formatAmount(c.creditLimit)} (${usedPct === null ? '—' : `%${usedPct}`})`}
                        </div>
                      </td>
                    )}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDetail(c);
                        }}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        Detay / Düzenle
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Arama kriterine uygun cari bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
          )}
        </>
      ) : (
        <>
          <PorkodFilterBar
            title="Filtreleme — Sevk Adresleri"
            fields={ADDR_FILTER_FIELDS}
            values={addrDraftFilters}
            onChange={(k, v) => setAddrDraftFilters((prev) => ({ ...prev, [k]: v }))}
            onSearch={() => void handleAddrSearch()}
            onReset={handleAddrReset}
            loading={addrSearching}
            hasSearched={addrAppliedFilters !== null}
            resultCount={filteredAddresses.length}
            porkodLive={mikroLiveConnected}
            sourceLabel="Canlı Adres Sorgusu"
            warningText={addrWarning}
          />

          {addrAppliedFilters === null ? (
            <FilterIdleState
              title="Sevk Adresleri Sorgu Bekliyor"
              description="Cari kodu, cari unvanı, şehir veya ilçe seçip Ara butonuna tıklayın."
              onSearch={() => void handleAddrSearch()}
              loading={addrSearching}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Cari Kodu / Unvan</th>
                      <th className="py-3 px-4">Şube / Adres Başlığı</th>
                      <th className="py-3 px-4">İl / İlçe</th>
                      <th className="py-3 px-4">Açık Sevk Adresi</th>
                      <th className="py-3 px-4">Yetkili / Telefon</th>
                      <th className="py-3 px-4 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAddresses.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Filtre kriterine uygun sevk adresi bulunamadı.
                        </td>
                      </tr>
                    ) : (
                      filteredAddresses.map((addr) => {
                        const cust = state.customers.find(
                          (c) =>
                            c.id === addr.customerId ||
                            c.code.toLowerCase() === addr.customerCode.toLowerCase()
                        );
                        return (
                          <tr
                            key={addr.id}
                            onClick={() => cust && openDetail(cust)}
                            className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#0056A4]">
                                {addr.customerCode}
                                {addr.fromPorkod && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold">
                                    PORKOD
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600">{addr.customerName}</div>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-[#D9232E]" />
                                {addr.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                              {addr.city || '—'} / {addr.district || '—'}
                            </td>
                            <td className="py-3 px-4 text-slate-600 max-w-md">
                              {addr.fullAddress || '—'}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                              <div className="font-medium text-slate-800">
                                {addr.contactName || '—'}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {addr.contactPhone || '—'}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {cust && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openDetail(cust);
                                  }}
                                  className="text-xs font-semibold text-[#0056A4] hover:underline"
                                >
                                  Cariyi Aç
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Editable Customer Detail Modal */}
      <Modal
        open={!!selected && !!editDraft}
        onClose={() => {
          setSelected(null);
          setEditDraft(null);
        }}
        title={editDraft ? `${editDraft.code} — Cari Kartı Detayı` : ''}
        subtitle={
          editDraft
            ? `Muhasebe: ${editDraft.accountingCode} • Plasiyer: ${editDraft.salesRepCode}`
            : undefined
        }
        maxWidth="max-w-5xl"
      >
        {editDraft && (
          <div className="space-y-4 text-xs">
            {editDraft.porkodRecordIncomplete && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                Bu cari, Porkod liste sorgusundan kısmi verilerle oluşturuldu. Kredi riski ve ek cari/şube ayrıntıları burada bulunmayabilir; eksik alanları ERP'de doğrulamadan kullanmayın.
              </div>
            )}
            <div className="flex flex-wrap gap-1 border-b border-slate-200">
              {([
                ['general', 'Genel & Özel Alanlar'],
                ['commercial', 'Teklifler & Siparişler'],
                ['service', 'Cihazlar & Teknik Servis'],
                ['finance', 'Bakım & Faturalar'],
                ['timeline', 'Aktivite & Notlar'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDetailTab(id)}
                  className={`border-b-2 px-3 py-2 text-[11px] font-semibold ${detailTab === id ? 'border-[#0056A4] text-[#0056A4]' : 'border-transparent text-slate-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {detailTab === 'general' && (
            <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Firma Unvanı</label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={editDraft.name}
                  onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50 font-semibold"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Sektör / Grup</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={editDraft.sector}
                    onChange={(e) => setEditDraft({ ...editDraft, sector: e.target.value })}
                    className="border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                  <select
                    disabled={!perm.edit}
                    value={editDraft.customerGroup}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        customerGroup: e.target.value as Customer['customerGroup'],
                      })
                    }
                    className="border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-50"
                  >
                    <option value="KURUMSAL">KURUMSAL</option>
                    <option value="BAYİ">BAYİ</option>
                    <option value="GES">GES</option>
                    <option value="VERİ MERKEZİ">VERİ MERKEZİ</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Vergi Dairesi</label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={editDraft.taxOffice}
                  onChange={(e) => setEditDraft({ ...editDraft, taxOffice: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">VKN</label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={editDraft.taxNumber}
                  onChange={(e) => setEditDraft({ ...editDraft, taxNumber: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Telefon</label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={editDraft.phone}
                  onChange={(e) => setEditDraft({ ...editDraft, phone: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">E-Posta</label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={editDraft.email}
                  onChange={(e) => setEditDraft({ ...editDraft, email: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-600 mb-1">
                Sorumlu Plasiyer / Satış Temsilcisi
              </label>
              <UserSelect
                disabled={!perm.edit}
                value={editDraft.salesRepCode}
                onChange={(val) => setEditDraft({ ...editDraft, salesRepCode: val })}
                valueMode="salesRepCode"
                preferredDeptIds={['dept-sales', 'dept-exec']}
              />
            </div>

            <CustomFieldsSection
              table="Cariler"
              values={editDraft.customFieldValues}
              onChange={(vals) => setEditDraft({ ...editDraft, customFieldValues: vals })}
              readOnly={!perm.edit}
            />

            {finAccess !== 'hidden' && (
              <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Kredi Limiti (TL)</span>
                    <input
                      type="number"
                      disabled={!perm.edit || finAccess !== 'edit'}
                      value={editDraft.creditLimit}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, creditLimit: Number(e.target.value) })
                      }
                      className="w-36 border border-slate-300 rounded px-2 py-1 bg-white font-semibold tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Açık Bakiye</span>
                    <strong className="text-sm text-slate-900 tabular-nums">
                      {formatAmount(editDraft.balance)}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRiskCustomer(editDraft)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-50 border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  12 Kolon Mikro Risk Kartı
                </button>
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-600 mb-1 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-[#0056A4]" /> Fatura Adresi
              </label>
              <input
                type="text"
                disabled={!perm.edit}
                value={editDraft.billingAddress}
                onChange={(e) => setEditDraft({ ...editDraft, billingAddress: e.target.value })}
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
              />
            </div>

            {addrAccess !== 'hidden' && (
              <div className="space-y-2">
                <div className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#D9232E]" />
                  Sevk Adresleri ({editDraft.addresses.length})
                </div>
                {editDraft.addresses.map((addr) => (
                  <div key={addr.id} className="border border-slate-200 rounded-md p-2.5 bg-white">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{addr.label}</span>
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                        {addr.district} / {addr.city}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{addr.fullAddress}</div>
                  </div>
                ))}

                {perm.edit && addrAccess === 'edit' && (
                  <div className="grid grid-cols-12 gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Yeni Şube / Depo Adı"
                      value={newBranchLabel}
                      onChange={(e) => setNewBranchLabel(e.target.value)}
                      className="col-span-3 border border-slate-300 rounded px-2 py-1.5 bg-white"
                    />
                    <input
                      type="text"
                      placeholder="İl"
                      value={newBranchCity}
                      onChange={(e) => setNewBranchCity(e.target.value)}
                      className="col-span-2 border border-slate-300 rounded px-2 py-1.5 bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Açık Sevk Adresi..."
                      value={newBranchAddr}
                      onChange={(e) => setNewBranchAddr(e.target.value)}
                      className="col-span-5 border border-slate-300 rounded px-2 py-1.5 bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddBranchAddress}
                      className="col-span-2 rounded bg-slate-800 text-white font-semibold hover:bg-slate-900"
                    >
                      + Adres Ekle
                    </button>
                  </div>
                )}
              </div>
            )}

            {perm.edit && (
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-emerald-700 font-semibold">
                  {savedBanner ? 'Değişiklikler kaydedildi ve loglandı!' : ''}
                </span>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
                >
                  <Save className="w-3.5 h-3.5" />
                  Değişiklikleri Kaydet
                </button>
              </div>
            )}
            </div>
            )}
            {detailTab === 'commercial' && (
              <div className="space-y-4">
                {hasModulePerm('quotes').view && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">Teklifler ({state.quotes.filter((quote) => quote.customerId === editDraft.id && canViewDept(quote.ownerDepartmentId)).length})</h3>
                    <div className="divide-y">
                      {state.quotes.filter((quote) => quote.customerId === editDraft.id && canViewDept(quote.ownerDepartmentId)).map((quote) => (
                        <div key={quote.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <span><strong className="font-mono text-[#0056A4]">{quote.quoteNo}</strong> · {quote.issueDate} · {quote.status}</span>
                          {fieldAccess('unitPrice') !== 'hidden' && <strong>{formatAmount(calcLineTotals(quote.items).grandTotal)}</strong>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {hasModulePerm('orders').view && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">Siparişler ({state.orders.filter((order) => order.customerId === editDraft.id && canViewDept(order.ownerDepartmentId)).length})</h3>
                    <div className="divide-y">
                      {state.orders.filter((order) => order.customerId === editDraft.id && canViewDept(order.ownerDepartmentId)).map((order) => (
                        <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <span><strong className="font-mono text-[#0056A4]">{order.orderNo}</strong> · {order.orderDate} · Teslim {order.deliveryDate} · {order.status}</span>
                          {fieldAccess('unitPrice') !== 'hidden' && <strong>{formatAmount(calcLineTotals(order.items).grandTotal)}</strong>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
            {detailTab === 'service' && (
              <div className="space-y-4">
                {hasModulePerm('devices').view && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">Kurulu Cihazlar ({state.devices.filter((device) => device.customerId === editDraft.id && canViewDept(state.customers.find((customer) => customer.id === device.customerId)?.ownerDepartmentId ?? '')).length})</h3>
                    <div className="divide-y">
                      {state.devices.filter((device) => device.customerId === editDraft.id && canViewDept(state.customers.find((customer) => customer.id === device.customerId)?.ownerDepartmentId ?? '')).map((device) => (
                        <div key={device.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                          <span><strong className="font-mono">{device.serialNo}</strong> · {state.products.find((product) => product.id === device.productId)?.name ?? device.productId}</span>
                          {fieldAccess('warrantyTerms') !== 'hidden' && <span>Garanti: {device.noWarranty ? 'Yok' : device.warrantyEndDate}</span>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {hasModulePerm('startup').view && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">İş Emirleri ({state.startups.filter((work) => work.customerId === editDraft.id && canViewDept(work.ownerDepartmentId)).length})</h3>
                    <div className="divide-y">
                      {state.startups.filter((work) => work.customerId === editDraft.id && canViewDept(work.ownerDepartmentId)).map((work) => (
                        <div key={work.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                          <span><strong className="font-mono">{work.startupNo}</strong> · {work.serviceType ?? 'DEVREYE ALMA'} · {work.commissionDate}</span>
                          <span>{work.engineerName} · {work.status}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
            {detailTab === 'finance' && (
              <div className="space-y-4">
                {hasModulePerm('maintenance').view && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">Bakım Sözleşmeleri</h3>
                    <div className="divide-y">
                      {state.maintenanceQuotes.filter((item) => item.customerId === editDraft.id && canViewDept(item.ownerDepartmentId)).map((item) => (
                        <div key={item.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                          <span><strong className="font-mono">{item.quoteNo}</strong> · {item.type} · SLA {item.slaTier}</span>
                          <span>{item.status} · Sonraki bakım: {item.nextMaintenanceDate}</span>
                        </div>
                      ))}
                      {!state.maintenanceQuotes.some((item) => item.customerId === editDraft.id && canViewDept(item.ownerDepartmentId)) && <div className="px-3 py-3 text-slate-400">Kayıtlı bakım sözleşmesi bulunmuyor.</div>}
                    </div>
                  </section>
                )}
                {hasModulePerm('invoices').view && finAccess !== 'hidden' && (
                  <section className="rounded border border-slate-200">
                    <h3 className="border-b bg-slate-50 px-3 py-2 font-semibold">Faturalar & Tahsilat</h3>
                    {(() => {
                      const invoices = state.invoices.filter((invoice) => invoice.customerId === editDraft.id && canViewDept(invoice.ownerDepartmentId));
                      const total = invoices.reduce((sum, invoice) => sum + invoice.grandTotal, 0);
                      const paid = invoices.reduce((sum, invoice) => sum + invoice.paidAmount, 0);
                      return (
                        <>
                          <div className="flex flex-wrap gap-4 px-3 py-2 font-semibold">
                            <span>Toplam: {formatAmount(total)}</span><span>Tahsilat: {formatAmount(paid)}</span><span>Açık bakiye: {formatAmount(total - paid)}</span>
                          </div>
                          <div className="divide-y">
                            {invoices.map((invoice) => <div key={invoice.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span><strong className="font-mono">{invoice.invoiceNo}</strong> · Vade {invoice.dueDate}</span><span>{invoice.status} · {formatAmount(invoice.grandTotal - invoice.paidAmount)} açık</span></div>)}
                          </div>
                        </>
                      );
                    })()}
                  </section>
                )}
                {(!hasModulePerm('maintenance').view && (!hasModulePerm('invoices').view || finAccess === 'hidden')) && <div className="p-4 text-center text-slate-400">Bu kullanıcı için finansal bilgi veya bakım kayıtlarına erişim yok.</div>}
              </div>
            )}
            {detailTab === 'timeline' && <EntityTimelineBox entityId={editDraft.id} readOnly={!perm.edit} />}
          </div>
        )}
      </Modal>

      {/* New Customer Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Kurumsal Cari Ekle"
        subtitle="Yeni cari kodu otomatik üretilir ve sisteme anında tanımlanır"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Firma Unvanı *</label>
              <input
                type="text"
                required
                placeholder="Örn: Ege Enerji ve Savunma Sanayi A.Ş."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cari Grubu</label>
              <select
                value={customerGroup}
                onChange={(e) => setCustomerGroup(e.target.value as Customer['customerGroup'])}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="KURUMSAL">KURUMSAL</option>
                <option value="BAYİ">BAYİ</option>
                <option value="GES">GES</option>
                <option value="VERİ MERKEZİ">VERİ MERKEZİ</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vergi Dairesi</label>
              <input
                type="text"
                placeholder="Örn: Konak V.D."
                value={taxOffice}
                onChange={(e) => setTaxOffice(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">VKN (10 Hane)</label>
              <input
                type="text"
                maxLength={11}
                placeholder="1234567890"
                value={taxNumber}
                onChange={(e) => setTaxNumber(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sektör</label>
              <input
                type="text"
                placeholder="Örn: Enerji / Sanayi"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Telefon</label>
              <input
                type="text"
                placeholder="+90 (232) ..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">E-Posta</label>
              <input
                type="email"
                placeholder="satinalma@firma.com.tr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            {finAccess !== 'hidden' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kredi Limiti (TL)</label>
                <input
                  type="number"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-md px-3 py-2"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Fatura Adresi</label>
            <input
              type="text"
              placeholder="Merkez fatura adresi..."
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>

          <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-2.5">
            <div className="font-semibold text-slate-700">Varsayılan Sevk Adresi</div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Lokasyon Adı (Fabrika vb.)"
                value={shipLabel}
                onChange={(e) => setShipLabel(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
              />
              <input
                type="text"
                placeholder="İl"
                value={shipCity}
                onChange={(e) => setShipCity(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
              />
              <input
                type="text"
                placeholder="İlçe"
                value={shipDistrict}
                onChange={(e) => setShipDistrict(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
              />
            </div>
            <input
              type="text"
              placeholder="Açık Sevk Adresi"
              value={shipAddress}
              onChange={(e) => setShipAddress(e.target.value)}
              className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Teslimat Yetkilisi Ad Soyad"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
              />
              <input
                type="text"
                placeholder="Yetkili Telefon"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
              Cariyi Kaydet
            </button>
          </div>
        </form>
      </Modal>

      <CariRiskModal
        customer={riskCustomer}
        orderBalanceTRY={riskCustomer ? getCustomerOpenOrdersTRY(riskCustomer.id) : 0}
        onClose={() => setRiskCustomer(null)}
        formatAmount={formatAmount}
      />
    </div>
  );
};
