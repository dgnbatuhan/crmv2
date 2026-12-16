import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Globe,
  Send,
  Zap,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { addLocalYearsISO, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

/**
 * External / Public Commissioning (Devreye Alma / Startup) Request Portal
 * Accessible via #devreye-alma-talebi or from the CRM "Dış Talep Portalı" button.
 * Customers & dealers can submit a commissioning request directly without CRM login.
 */
export const ExternalStartupPortal: React.FC<{ onBackToCRM: () => void }> = ({
  onBackToCRM,
}) => {
  const { state, systemSettings, addStartup, addTimelineEntry } = useCRM();

  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [city, setCity] = useState('İstanbul');
  const [address, setAddress] = useState('');
  const [deviceModel, setDeviceModel] = useState(state.products[0]?.name ?? '');
  const [serialNo, setSerialNo] = useState('');
  const [preferredDate, setPreferredDate] = useState(() => getLocalTodayISO());
  const [powerPanelReady, setPowerPanelReady] = useState(true);
  const [groundingReady, setGroundingReady] = useState(true);
  const [cablingCompleted, setCablingCompleted] = useState(true);
  const [notes, setNotes] = useState('');

  const [submittedNo, setSubmittedNo] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !contactName.trim() || !serialNo.trim()) return;

    const startupNo = generateDocumentNo(
      systemSettings.seriesPrefixes.startup,
      'TS',
      state.startups.map((s) => s.startupNo),
      { pad: 3 }
    );
    const newId = `stp-ext-${Date.now()}`;

    // Match customer only on exact normalized company name (>= 6 chars) to prevent false substring linking
    const normalizedInput = companyName.trim().toLocaleLowerCase('tr-TR');
    const matchedCust =
      normalizedInput.length >= 6
        ? state.customers.find(
            (c) => c.name.trim().toLocaleLowerCase('tr-TR') === normalizedInput
          )
        : undefined;

    const baseDate = preferredDate || getLocalTodayISO();
    const warrantyEndISO = addLocalYearsISO(2, baseDate);
    const externalActor = {
      id: 'ext-portal',
      name: `Dış Portal (${contactName.trim()})`,
      departmentCode: 'EXT',
      initials: 'DP',
    };

    addStartup(
      {
        id: newId,
        startupNo,
        serviceType: 'DEVREYE ALMA',
        requestSource: 'Dış Portal (Müşteri/Bayi)',
        externalCustomerName: companyName.trim(),
        externalAddressText: `${address.trim()} / ${city}`,
        externalContactPhone: contactPhone.trim(),
        externalContactEmail: contactEmail.trim(),
        deviceModel,
        siteReadyChecklist: {
          powerPanelReady,
          groundingReady,
          cablingCompleted,
        },
        serviceMovement: 'Yerinde Teknik Servis',
        customerId: matchedCust?.id,
        shippingAddressId: matchedCust?.addresses[0]?.id,
        ownerDepartmentId: 'dept-service',
        engineerName: 'Atama Bekliyor (Teknik Servis)',
        commissionDate: baseDate,
        warrantyEndDate: warrantyEndISO,
        status: 'İlk Kayıt',
        serialNumbers: [serialNo.trim().toUpperCase()],
        measurementsAvailable: false,
        measurements: {
          inputVoltageV: 0,
          outputVoltageV: 0,
          frequencyHz: 0,
          loadPercent: 0,
          batteryVoltageV: 0,
          ambientTempC: 0,
          groundingOk: groundingReady,
        },
        customerSignatory: contactName.trim(),
        notes: notes.trim() || 'Dış Müşteri / Bayi Portalı üzerinden oluşturulan devreye alma talebi.',
      },
      externalActor
    );

    addTimelineEntry(
      {
        entityId: newId,
        type: 'system',
        content: `Dış Portal üzerinden ${companyName.trim()} (${contactName.trim()}) tarafından devreye alma talebi oluşturuldu. Seri No: ${serialNo.trim().toUpperCase()}`,
      },
      externalActor
    );

    setSubmittedNo(startupNo);
  };

  return (
    <div className="min-h-screen bg-[#f0f4f8] flex flex-col">
      {/* Public Corporate Header */}
      <header className="bg-[#0B1F3A] text-white h-16 px-6 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-[#D9232E] flex items-center justify-center">
            <Zap className="w-5 h-5 text-white fill-white" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wide">TUNÇMATİK ELEKTRİK</div>
            <div className="text-[11px] text-slate-300 flex items-center gap-1">
              <Globe className="w-3 h-3 text-emerald-400" />
              Müşteri & Bayi Online Devreye Alma (Startup) Talep Portalı
            </div>
          </div>
        </div>
        <button
          onClick={onBackToCRM}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          CRM Paneline Dön
        </button>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto p-6">
        {submittedNo ? (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center mt-8">
            <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Devreye Alma Talebiniz Alındı
            </h1>
            <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
              Talebiniz Tunçmatik Teknik Servis ekibine otomatik olarak iletildi. Süreci aşağıdaki
              takip numarası ile izleyebilirsiniz:
            </p>
            <div className="inline-block mt-4 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white font-mono text-lg font-bold tracking-wider">
              {submittedNo}
            </div>
            <div className="mt-6 flex justify-center gap-3">
              <button
                onClick={() => {
                  setSubmittedNo(null);
                  setSerialNo('');
                  setNotes('');
                }}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Yeni Talep Oluştur
              </button>
              <button
                onClick={onBackToCRM}
                className="px-4 py-2 rounded-md bg-[#0056A4] text-white text-xs font-semibold hover:bg-[#004485]"
              >
                CRM Startup Ekranında Gör
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0056A4] flex items-center justify-center">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">
                  Online Devreye Alma (Startup) Talep Formu
                </h1>
                <p className="text-xs text-slate-500">
                  UPS / İnvertör / Regülatör cihazlarınızın garanti kapsamlı ilk devreye alma işlemi
                  için aşağıdaki bilgileri doldurun.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Firma / Kurum Unvanı *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Örn: Anadolu Medikal Sağlık Grubu A.Ş."
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Yetkili Ad Soyad *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Örn: Dr. Hakan Çelik"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telefon *</label>
                  <input
                    type="text"
                    required
                    placeholder="+90 (5xx) xxx xx xx"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">E-Posta</label>
                  <input
                    type="email"
                    placeholder="yetkili@firma.com.tr"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kurulum İli *</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kurulum Lokasyonu / Açık Adres *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Mahalle, cadde, bina/kat ve teknik oda bilgisi..."
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Cihaz Modeli (UPS / İnvertör) *
                  </label>
                  <input
                    type="text"
                    required
                    list="tuncmatik-models"
                    value={deviceModel}
                    onChange={(e) => setDeviceModel(e.target.value)}
                    placeholder="Model yazın veya seçin..."
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                  <datalist id="tuncmatik-models">
                    {state.products.map((p) => (
                      <option key={p.id} value={`${p.sku} — ${p.name}`} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Cihaz Seri Numarası *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="TSK1042-2612-0001"
                    value={serialNo}
                    onChange={(e) => setSerialNo(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tercih Edilen Devreye Alma Tarihi *
                  </label>
                  <input
                    type="date"
                    required
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-3 py-2"
                  />
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5">
                  <div className="font-semibold text-slate-700 text-[11px]">
                    Saha Hazırlık Ön Kontrolü
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={powerPanelReady}
                      onChange={(e) => setPowerPanelReady(e.target.checked)}
                    />
                    <span>Giriş elektrik panosu ve sigortalar hazır</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groundingReady}
                      onChange={(e) => setGroundingReady(e.target.checked)}
                    />
                    <span>Topraklama hattı (&lt;2V) uygun</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cablingCompleted}
                      onChange={(e) => setCablingCompleted(e.target.checked)}
                    />
                    <span>Giriş/Çıkış ve akü kablo çekimi tamamlandı</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Ek Notlar / Saha Giriş Bilgileri
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="İSG belgesi, güvenlik girişi veya saat kısıtı varsa belirtiniz..."
                  className="w-full border border-slate-300 rounded-md px-3 py-2"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057] shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  Devreye Alma Talebini Gönder
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
};
