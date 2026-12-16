import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Coins,
  Database,
  Eye,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Sliders,
  Users,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { CustomFieldDef, DocumentTemplateConfig, SystemSettings } from '../../types/crm';
import { CurrencyCode, MIKRO_COMPANIES, MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';

type SettingsTab = 'general' | 'customFields' | 'templates' | 'integration' | 'monitor';

const TABLES: CustomFieldDef['table'][] = [
  'Teknik Servis İş Emri',
  'Verilen Teklifler',
  'Alınan Siparişler',
  'Cariler',
  'Cihazlar',
  'Sözleşmeler',
];

const INTEGRATION_CAPABILITIES = [
  { module: 'Cariler ve sevk adresleri', read: 'Porkod’dan arama / sayfalama', write: 'CRM yerel kaydı', status: 'Kısmi' },
  { module: 'Ürün ve stok kartları', read: 'Porkod’dan arama / sayfalama', write: 'CRM yerel kaydı', status: 'Kısmi' },
  { module: 'Teklifler', read: 'Porkod’dan arama / sayfalama', write: 'ELEK_TEST başlık / satır; durum eşlemesi ayrıca doğrulanmalı', status: 'İki yönlü (kısmi)' },
  { module: 'Siparişler', read: 'Porkod’dan arama / sayfalama', write: 'ELEK_TEST başlık / satır; durum eşlemesi ayrıca doğrulanmalı', status: 'İki yönlü (kısmi)' },
  { module: 'Startup / teknik servis', read: 'Porkod’dan arama / sayfalama', write: 'CRM yerel kaydı', status: 'Kısmi' },
  { module: 'Ürün hazırlık, sevkiyat, cihaz, bakım, fatura, depo transferi', read: 'CRM kayıtları', write: 'CRM yerel kaydı', status: 'CRM yerel' },
  { module: 'Fırsatlar, zaman çizelgesi, otomasyon, raporlar', read: 'CRM kayıtları', write: 'CRM yerel kaydı', status: 'CRM yerel' },
];

export const SystemSettingsModule: React.FC = () => {
  const {
    state,
    activeUser,
    activeCompany,
    visibleDepartmentIds,
    canViewDept,
    hasModulePerm,
    systemSettings,
    updateSystemSettings,
    setActiveCompany,
    setDisplayCurrency,
    syncWithMikro,
    updatePorkodCookie,
    mikroLiveConnected,
    mikroStatusText,
  } = useCRM();

  const userDisplayCurrency: CurrencyCode =
    state.displayCurrencyByUser?.[activeUser.id] ?? state.displayCurrency;

  const perm = hasModulePerm('settings');
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<SystemSettings>(systemSettings);
  React.useEffect(() => {
    setTimeout(() => setDraft(systemSettings), 0);
  }, [systemSettings]);
  const [savedToast, setSavedToast] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [cookieInput, setCookieInput] = useState('');
  const [cookieOpen, setCookieOpen] = useState(false);

  const visibleCodes = state.departments
    .filter((d) => visibleDepartmentIds.has(d.id))
    .map((d) => d.code);

  const pendingSyncCount =
    state.quotes.filter((q) => (q.porkodDirty || q.porkodWriteError) && canViewDept(q.ownerDepartmentId)).length +
    state.orders.filter((o) => (o.porkodDirty || o.porkodWriteError) && canViewDept(o.ownerDepartmentId)).length;

  // Custom fields filter & add modal
  const [tableFilter, setTableFilter] = useState<string>('ALL');
  const [addFieldOpen, setAddFieldOpen] = useState(false);
  const [cfTable, setCfTable] = useState<CustomFieldDef['table']>('Verilen Teklifler');
  const [cfLabel, setCfLabel] = useState('');
  const [cfKey, setCfKey] = useState('');
  const [cfType, setCfType] = useState<CustomFieldDef['type']>('TextBox');
  const [cfRequired, setCfRequired] = useState(false);

  // Selected template to edit
  const [selectedTplId, setSelectedTplId] = useState<string>(
    systemSettings.templates[0]?.id ?? 'tpl-1'
  );

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Sistem Ayarları, Özel Alan & Şablonlar" />;
  }

  const canEdit = perm.edit;

  const handleSave = (next: SystemSettings = draft) => {
    if (!canEdit) return;
    updateSystemSettings(next);
    setDraft(next);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfLabel.trim()) return;
    const key =
      cfKey.trim() ||
      `ozel_${cfLabel
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')}`;
    const newField: CustomFieldDef = {
      id: `cf-${Date.now()}`,
      table: cfTable,
      fieldKey: key,
      label: cfLabel.trim(),
      type: cfType,
      required: cfRequired,
      active: true,
    };
    const next: SystemSettings = {
      ...draft,
      customFields: [newField, ...draft.customFields],
    };
    handleSave(next);
    setCfLabel('');
    setCfKey('');
    setCfRequired(false);
    setAddFieldOpen(false);
  };

  const toggleCustomField = (id: string) => {
    if (!canEdit) return;
    const next: SystemSettings = {
      ...draft,
      customFields: draft.customFields.map((f) =>
        f.id === id ? { ...f, active: !f.active } : f
      ),
    };
    handleSave(next);
  };

  const updateTemplate = (tplId: string, patch: Partial<DocumentTemplateConfig>) => {
    setDraft((prev) => ({
      ...prev,
      templates: prev.templates.map((t) => (t.id === tplId ? { ...t, ...patch } : t)),
    }));
  };

  const activeTemplate =
    draft.templates.find((t) => t.id === selectedTplId) ?? draft.templates[0];

  const filteredFields =
    tableFilter === 'ALL'
      ? draft.customFields
      : draft.customFields.filter((f) => f.table === tableFilter);

  return (
    <div>
      <PageHeader
        title="Sistem Ayarları"
        actions={
          savedToast ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Ayarlar Kaydedildi & Uygulandı
            </span>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 mb-6 overflow-x-auto">
        {[
          { id: 'general' as SettingsTab, label: 'Kur, Depo & Evrak Serileri', icon: Coins },
          {
            id: 'customFields' as SettingsTab,
            label: `Tablo Özel Alanları (${draft.customFields.length})`,
            icon: Sliders,
          },
          {
            id: 'templates' as SettingsTab,
            label: `Belge & PDF Şablonları (${draft.templates.length})`,
            icon: FileText,
          },
          { id: 'integration' as SettingsTab, label: 'Porkod & Kademeli Geçiş', icon: Database },
          { id: 'monitor' as SettingsTab, label: 'Kullanıcı Monitörü & Sistem Durumu', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#0056A4] text-[#0056A4]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GENERAL, EXCHANGE RATES & SERIES PREFIXES */}
      {tab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          {/* Per-User Display Currency Preference */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#0056A4]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Kişisel Para Birimi Gösterimi
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#0056A4] text-[10px] font-semibold">
                  {activeUser.name}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Seçtiğiniz para birimi yalnızca aktif kullanıcı hesabınız için ayrı olarak kaydedilir ve tüm tutar görünümlerinde uygulanır.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              {(['TRY', 'USD', 'EUR'] as CurrencyCode[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => {
                    setDisplayCurrency(cur);
                    setSavedToast(true);
                    setTimeout(() => setSavedToast(false), 1800);
                  }}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    userDisplayCurrency === cur
                      ? 'bg-[#0056A4] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cur === 'TRY' ? '₺ TL' : cur === 'USD' ? '$ USD' : '€ EUR'}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Coins className="w-4 h-4 text-[#0056A4]" />
              <h2 className="text-sm font-bold text-slate-900">
                Canlı Döviz Kurları (Tüm Ekranlara Anında Yansır)
              </h2>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(['USD', 'EUR', 'GBP'] as const).map((cur) => (
                <div key={cur} className="border border-slate-200 rounded-md p-3 bg-slate-50/70">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    1 {cur} (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={!canEdit}
                    value={draft.exchangeRates[cur]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        exchangeRates: {
                          ...draft.exchangeRates,
                          [cur]: Number(e.target.value) || 1,
                        },
                      })
                    }
                    className="w-full font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Varsayılan KDV (%)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={draft.defaultVatRate}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultVatRate: Number(e.target.value) || 20 })
                  }
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Varsayılan Vade (Gün)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={draft.defaultPaymentDays}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultPaymentDays: Number(e.target.value) || 30 })
                  }
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Varsayılan Depo</label>
                <select
                  disabled={!canEdit}
                  value={draft.defaultWarehouse}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultWarehouse: e.target.value as MikroWarehouse })
                  }
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                >
                  {MIKRO_WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Settings className="w-4 h-4 text-[#0056A4]" />
              <h2 className="text-sm font-bold text-slate-900">
                Otomatik Evrak Seri Önekleri
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(
                [
                  { k: 'quote', label: 'Verilen Teklif Serisi' },
                  { k: 'order', label: 'Alınan Sipariş Serisi' },
                  { k: 'preparation', label: 'Ürün Hazırlık Serisi' },
                  { k: 'shipment', label: 'Sevkiyat Serisi' },
                  { k: 'startup', label: 'Teknik Servis / Startup' },
                  { k: 'maintenance', label: 'Bakım Sözleşme Serisi' },
                  { k: 'invoice', label: 'e-Fatura Serisi' },
                ] as const
              ).map((item) => (
                <div key={item.k}>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {item.label}
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.seriesPrefixes[item.k]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        seriesPrefixes: {
                          ...draft.seriesPrefixes,
                          [item.k]: e.target.value.toUpperCase(),
                        },
                      })
                    }
                    className="w-full font-mono font-bold border border-slate-300 rounded px-2.5 py-1.5 bg-white uppercase"
                  />
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <div className="lg:col-span-2 flex justify-end">
              <button
                onClick={() => handleSave(draft)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
              >
                <Save className="w-4 h-4" />
                Sistem Ayarlarını Kaydet & Uygula
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CUSTOM TABLE FIELDS (PORKOD TABLO ÖZEL ALANLARI) */}
      {tab === 'customFields' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setTableFilter('ALL')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  tableFilter === 'ALL'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Tümü ({draft.customFields.length})
              </button>
              {TABLES.map((tbl) => (
                <button
                  key={tbl}
                  onClick={() => setTableFilter(tbl)}
                  className={`px-2.5 py-1 rounded-md font-semibold ${
                    tableFilter === tbl
                      ? 'bg-[#0056A4] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tbl}
                </button>
              ))}
            </div>
            {canEdit && (
              <button
                onClick={() => setAddFieldOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
              >
                <Plus className="w-3.5 h-3.5" />
                Yeni Özel Alan Ekle
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                  <th className="py-3 px-4">Hedef Tablo</th>
                  <th className="py-3 px-4">Alan Kodu (DB Key)</th>
                  <th className="py-3 px-4">Görünen Etiket</th>
                  <th className="py-3 px-4">Alan Tipi</th>
                  <th className="py-3 px-4 text-center">Zorunlu</th>
                  <th className="py-3 px-4 text-center">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFields.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{f.table}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#0056A4]">
                      {f.fieldKey}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{f.label}</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                        {f.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      {f.required ? (
                        <span className="text-red-600 font-bold">Evet</span>
                      ) : (
                        <span className="text-slate-400">Hayır</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        disabled={!canEdit}
                        onClick={() => toggleCustomField(f.id)}
                        className={`px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                          f.active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-400 border border-slate-200'
                        }`}
                      >
                        {f.active ? 'Aktif' : 'Pasif'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENT & PRINT TEMPLATES */}
      {tab === 'templates' && activeTemplate && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-4 space-y-2">
            {draft.templates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => setSelectedTplId(tpl.id)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                  tpl.id === activeTemplate.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold">{tpl.name}</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    tpl.id === activeTemplate.id ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Kod: <span className="font-mono">{tpl.code}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeTemplate.name}</h3>
                <p className="text-[11px] text-slate-500">
                  Bu şablonda yapılan değişiklikler ilgili tüm PDF/Yazdır önizlemelerine yansır.
                </p>
              </div>
              {canEdit && (
                <button
                  onClick={() => handleSave(draft)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
                >
                  <Save className="w-3.5 h-3.5" />
                  Şablonu Kaydet
                </button>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Belge Üst Başlığı</label>
              <input
                type="text"
                disabled={!canEdit}
                value={activeTemplate.headerTitle}
                onChange={(e) =>
                  updateTemplate(activeTemplate.id, { headerTitle: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-3 py-2 font-semibold"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Ticari Koşullar / Garanti & Teslimat Metni
              </label>
              <textarea
                rows={3}
                disabled={!canEdit}
                value={activeTemplate.termsText}
                onChange={(e) =>
                  updateTemplate(activeTemplate.id, { termsText: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Banka / IBAN / SWIFT Bilgisi
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={activeTemplate.bankInfo}
                onChange={(e) =>
                  updateTemplate(activeTemplate.id, { bankInfo: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-3 py-2 font-mono text-[11px]"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Alt Bilgi (Footer)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={activeTemplate.footerNote}
                onChange={(e) =>
                  updateTemplate(activeTemplate.id, { footerNote: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={activeTemplate.showMultiCurrency}
                onChange={(e) =>
                  updateTemplate(activeTemplate.id, { showMultiCurrency: e.target.checked })
                }
              />
              <span className="font-semibold text-slate-800">
                Çıktıda Eşzamanlı TL / USD / EUR Toplamlar Matrisini Göster
              </span>
            </label>
          </div>
        </div>
      )}

      {tab === 'integration' && (
        <div className="space-y-5 text-xs">
          {/* Company, Live DB Sync, Cookie & Visible Departments Panel (moved from Topbar) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-[#0B1F3A]">
                <Database className="w-4 h-4 text-[#0056A4]" />
                Aktif Şirket & Veritabanı
              </div>
              <select
                value={activeCompany.id}
                onChange={(e) => setActiveCompany(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white font-semibold text-slate-800"
              >
                {MIKRO_COMPANIES.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.shortName} ({comp.dbName})
                  </option>
                ))}
              </select>
              <div className="text-[11px] text-slate-500">
                Son senkronizasyon: <span className="font-mono">{state.lastMikroSyncAt}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0B1F3A] flex items-center gap-2">
                  <RefreshCw className={`w-4 h-4 text-emerald-600 ${syncing ? 'animate-spin' : ''}`} />
                  Canlı Senkronizasyon
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  mikroLiveConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                }`}>
                  {mikroStatusText} ({pendingSyncCount})
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    setSyncFeedback(null);
                    const res = await syncWithMikro();
                    setSyncing(false);
                    setSyncFeedback(res.message);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057] disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Eşitleniyor...' : 'Canlı Veri Çek / Eşitle'}
                </button>
                <button
                  type="button"
                  onClick={() => setCookieOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Oturum / Cookie
                </button>
              </div>
              {syncFeedback && (
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                  {syncFeedback}
                </div>
              )}
              {cookieOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSyncing(true);
                    const res = await updatePorkodCookie(cookieInput);
                    setSyncing(false);
                    setSyncFeedback(res.message);
                    if (res.ok) {
                      setCookieInput('');
                      setCookieOpen(false);
                    }
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    required
                    value={cookieInput}
                    onChange={(e) => setCookieInput(e.target.value)}
                    placeholder="ASP.NET_SessionId veya Cookie JSON..."
                    className="flex-1 border border-slate-300 rounded px-2.5 py-1.5 font-mono text-[11px]"
                  />
                  <button
                    type="submit"
                    disabled={syncing}
                    className="px-3 py-1.5 rounded bg-[#0056A4] text-white font-semibold"
                  >
                    Güncelle
                  </button>
                </form>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-[#0B1F3A]">
                <Eye className="w-4 h-4 text-[#0056A4]" />
                Görünür Departman Kapsamı ({visibleCodes.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleCodes.map((code) => (
                  <span
                    key={code}
                    className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-bold text-slate-800"
                  >
                    {code}
                  </span>
                ))}
              </div>
              <div className="text-[11px] text-slate-500">
                Aktif rol ve organizasyon hiyerarşisine göre erişilebilen departman kodları.
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Porkod ERP Çift Yönlü Yazma (Write-Through)</h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  Açık olduğunda ve Porkod oturumu bağlıyken tüm teklif ve sipariş kayıt/güncelleme işlemleri ek onay istemeden otomatik olarak Porkod ERP’ye de yazılır. Kapalıyken yalnızca SQLite CRM veritabanına kaydedilir.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateSystemSettings({
                    ...systemSettings,
                    porkodWriteEnabled: !systemSettings.porkodWriteEnabled,
                  })
                }
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                  systemSettings.porkodWriteEnabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                {systemSettings.porkodWriteEnabled ? 'Aktif (Çift Yönlü Yazma Açık)' : 'Pasif (Yalnızca SQLite CRM)'}
              </button>
            </div>
          </div>

          <div className={`rounded-lg border p-4 ${systemSettings.porkodWriteEnabled && mikroLiveConnected ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">
                {systemSettings.porkodWriteEnabled && mikroLiveConnected
                  ? 'Çift yönlü senkronizasyon aktif: SQLite CRM + Porkod ERP'
                  : 'SQLite CRM veritabanı aktif (Porkod yazımı isteğe bağlı)'}
              </strong>
              <span className={`rounded-full px-2.5 py-1 font-bold ${
                mikroLiveConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}>
                {mikroLiveConnected ? mikroStatusText : 'Porkod bağlantısı yok'}
              </span>
            </div>
            <p className="mt-2 leading-5">
              Tüm CRM kayıtları merkezi SQLite veritabanında tutulur. Ayarlardan çift yönlü yazma açıldığında teklif ve siparişler eşzamanlı olarak Porkod ERP’ye (ELEK_TEST güvenlik kontrolüyle) aktarılır.
            </p>
            <p className="mt-2 font-semibold">
              Seçili CRM şirketi: {activeCompany.shortName}. Bu seçim Porkod’daki şirket oturumunu değiştirmez.
            </p>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Modül / veri alanı</th>
                  <th className="px-3 py-2.5">Porkod’dan okuma</th>
                  <th className="px-3 py-2.5">Yazma / sahiplik</th>
                  <th className="px-3 py-2.5">Bugünkü kapsam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {INTEGRATION_CAPABILITIES.map((capability) => (
                  <tr key={capability.module}>
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{capability.module}</td>
                    <td className="px-3 py-2.5 text-slate-600">{capability.read}</td>
                    <td className="px-3 py-2.5 text-slate-600">{capability.write}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded px-2 py-1 font-semibold ${
                        capability.status.startsWith('İki')
                          ? 'bg-emerald-50 text-emerald-700'
                          : capability.status === 'Kısmi'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}>
                        {capability.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="font-bold text-slate-900">Gerçek kullanıcı geçişi için zorunlu kapılar</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-slate-600">
              <li>Merkezi sunucu veritabanı ve gerçek kimlik doğrulama (tarayıcı localStorage yerine).</li>
              <li>Porkod kullanıcı/rol/plasiyer kodlarının CRM kullanıcılarıyla doğrulanmış eşlemesi.</li>
              <li>Her modül için alan eşleme, sahip sistem, çift yönlü senkron kuyruğu, çakışma çözümü ve idempotent yeniden deneme.</li>
              <li>Her modül için test ortamında mutabakat ve kullanıcı bazlı yetki/RBAC kabul testleri tamamlanmadan CRM birincil kayıt sistemi yapılmamalı.</li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 4: USER MONITOR & SYSTEM HEALTH */}
      {tab === 'monitor' && (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0056A4]" /> Aktif Kullanıcı / Rol
              </div>
              <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {state.users.length} Personel • {state.roles.length} Rol
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500 flex items-center gap-1.5">
                <Database className="w-4 h-4 text-emerald-600" /> Mikro / Porkod Test DB Köprüsü
              </div>
              <div
                className={`text-sm font-bold mt-1.5 ${
                  mikroLiveConnected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {mikroStatusText}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#D9232E]" /> Toplam Denetim Logu
              </div>
              <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {state.auditLogs.length} İşlem
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
              Son 10 Sistem Aktivitesi (Kullanıcı Monitörü)
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2 px-4">Zaman</th>
                  <th className="py-2 px-4">Kullanıcı</th>
                  <th className="py-2 px-4">Modül</th>
                  <th className="py-2 px-4">İşlem</th>
                  <th className="py-2 px-4">Detay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.auditLogs.slice(0, 10).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-4 font-mono text-[11px] text-slate-500">
                      {l.timestamp}
                    </td>
                    <td className="py-2 px-4 font-semibold">{l.userName}</td>
                    <td className="py-2 px-4">{l.module}</td>
                    <td className="py-2 px-4 font-semibold text-[#0056A4]">{l.action}</td>
                    <td className="py-2 px-4 text-slate-600">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Custom Field Modal */}
      <Modal
        open={addFieldOpen}
        onClose={() => setAddFieldOpen(false)}
        title="Yeni Tablo Özel Alanı Tanımla"
        subtitle="İstediğiniz ERP/CRM tablosuna yeni bir özel veri alanı ekleyin"
      >
        <form onSubmit={handleAddCustomField} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Hedef Tablo</label>
            <select
              value={cfTable}
              onChange={(e) => setCfTable(e.target.value as CustomFieldDef['table'])}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              {TABLES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Görünen Etiket *</label>
              <input
                type="text"
                required
                placeholder="Örn: İhale Kayıt Numarası"
                value={cfLabel}
                onChange={(e) => setCfLabel(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Alan Tipi</label>
              <select
                value={cfType}
                onChange={(e) => setCfType(e.target.value as CustomFieldDef['type'])}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="TextBox">TextBox (Metin)</option>
                <option value="Number">Number (Sayı)</option>
                <option value="Date">Date (Tarih)</option>
                <option value="SelectBox">SelectBox (Liste)</option>
                <option value="CheckBox">CheckBox (Evet/Hayır)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              DB Alan Kodu (Opsiyonel)
            </label>
            <input
              type="text"
              placeholder="ozel_ihale_no"
              value={cfKey}
              onChange={(e) => setCfKey(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cfRequired}
              onChange={(e) => setCfRequired(e.target.checked)}
            />
            <span>Zorunlu alan olarak işaretle</span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddFieldOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Özel Alanı Ekle
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
