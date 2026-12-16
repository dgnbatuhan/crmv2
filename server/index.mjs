import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// Load .env.local if present
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '127.0.0.1';
const BASE_URL = (process.env.PORKOD_BASE_URL || 'https://server1.porkod.com').replace(/\/$/, '');
const DEFAULT_VAT_RATE = Number(process.env.DEFAULT_VAT_RATE || 20);
const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS || 35000);
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const LINE_FETCH_CONCURRENCY = 6;
const COOKIE_STORE_PATH = path.resolve(process.cwd(), 'server', 'data', '.porkod_cookie');

function loadPersistedCookie() {
  try {
    if (fs.existsSync(COOKIE_STORE_PATH)) {
      return sanitizeCookie(fs.readFileSync(COOKIE_STORE_PATH, 'utf8'));
    }
  } catch {
    // ignore read errors
  }
  return '';
}

function savePersistedCookie(cookie) {
  try {
    const dir = path.dirname(COOKIE_STORE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(COOKIE_STORE_PATH, cookie, 'utf8');
  } catch {
    // ignore write errors
  }
}

let activeCookie = sanitizeCookie(process.env.PORKOD_COOKIE || '') || loadPersistedCookie();

function sanitizeCookie(raw) {
  return String(raw || '').replace(/[\r\n\0]/g, '').trim();
}

// Every upstream request gets a timeout so a hanging Porkod call never blocks the bridge.
const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input, init = {}) => {
  if (init.signal) return nativeFetch(input, init);
  return nativeFetch(input, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
};

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Parses Turkish & international number formats:
 * "1.250" -> 1250, "1.250,50" -> 1250.5, "12,5" -> 12.5, "35.4" -> 35.4
 */
function parseNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const s = String(val)
    .replace(/[^\d.,-]/g, '')
    .trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) {
    return s.lastIndexOf(',') > s.lastIndexOf('.')
      ? Number(s.replace(/\./g, '').replace(',', '.')) || 0
      : Number(s.replace(/,/g, '')) || 0;
  }
  if (s.includes(',')) {
    return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
  }
  // Only dots: treat as thousands separators when every group after the first has exactly 3 digits
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    return Number(s.replace(/\./g, '')) || 0;
  }
  return Number(s) || 0;
}

function stripHtml(val) {
  if (val == null) return '';
  return String(val).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function parseDateAny(val) {
  const s = stripHtml(val);
  // YYYY/MM/DD (Porkod standard)
  const slash = s.match(/(\d{4})\/(\d{2})\/(\d{2})/);
  if (slash) return `${slash[1]}-${slash[2]}-${slash[3]}`;
  // DD.MM.YYYY
  const dot = s.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (dot) return `${dot[3]}-${dot[2]}-${dot[1]}`;
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

async function queryDataBox(queryGrupKod, queryParameters, length = 50, search = '', offset = 0) {
  const form = new URLSearchParams();
  form.set('sEcho', '1');
  form.set('iColumns', '1');
  form.set('sColumns', '');
  form.set('iDisplayStart', String(Math.max(0, Number(offset) || 0)));
  form.set('iDisplayLength', String(length));
  form.set('mDataProp_0', '_id');
  form.set('sSearch', String(search || ''));
  form.set('bRegex', 'false');
  form.set('iSortingCols', '0');
  form.set('_firmaId', '0');
  form.set('_multipleCompany', 'false');
  form.set('_queryKod', '');
  form.set('_queryGrupKod', queryGrupKod);
  form.set('_queryParameters', JSON.stringify(queryParameters));

  const res = await fetch(`${BASE_URL}/DataBox/DataTableResult`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: activeCookie,
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
    body: form.toString(),
    redirect: 'manual',
  });

  const text = await res.text();
  if (res.status >= 300 || text.trim().startsWith('<')) {
    throw new Error(`SESSION_EXPIRED (${res.status})`);
  }
  return JSON.parse(text);
}

function normalizeCookieInput(raw) {
  const trimmed = sanitizeCookie(raw);
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr
          .filter((c) => c && c.name && c.value)
          .map((c) => `${c.name}=${c.value}`)
          .join('; ');
      }
    } catch {
      // fall through
    }
  }
  if (!trimmed.includes('=')) {
    return `ASP.NET_SessionId=${trimmed}`;
  }
  return trimmed;
}

function inferCategory(name, group = '') {
  const txt = `${group} ${name}`.toUpperCase();
  if (txt.includes('AKÜ') || txt.includes('BAT')) return 'Akü Grubu';
  if (txt.includes('SOLAR') || txt.includes('İNVERTÖR') || txt.includes('INVERTER')) return 'Solar İnvertör';
  if (txt.includes('REG')) return 'Regülatör';
  if (txt.includes('60') || txt.includes('MODULAR') || txt.includes('3/3')) return 'Endüstriyel UPS';
  return 'Online UPS';
}

function mapCustomers(rows) {
  return rows
    .filter((r) => {
      const code = stripHtml(r['Kod'] || r['_kod']);
      const name = stripHtml(r['Ticari Ünvan (Adı)'] || r['Cari Ünvan (Soyadı)']);
      return code && name && name !== '.';
    })
    .map((r, idx) => {
      const code = stripHtml(r['Kod'] || r['_kod']);
      const name =
        stripHtml(r['Ticari Ünvan (Adı)']) ||
        stripHtml(r['Cari Ünvan (Soyadı)']) ||
        code;
      const shippingAddress = stripHtml(r['Sevk Adresi']);
      const billingAddress = stripHtml(r['Fatura Adresi']);
      const shipAddrText = shippingAddress || billingAddress;
      const city = stripHtml(r['İl']);
      const district = stripHtml(r['İlçe']);
      const groupRaw = stripHtml(r['Grup']).toUpperCase();
      const customerGroup = groupRaw.includes('BAY')
        ? 'BAYİ'
        : groupRaw.includes('GES')
          ? 'GES'
          : groupRaw.includes('VER')
            ? 'VERİ MERKEZİ'
            : 'KURUMSAL';

      return {
        id: `pk-cust-${code}`,
        code,
        accountingCode: stripHtml(r['Muhasebe Kodu']),
        name,
        connectionType: stripHtml(r['Bağlantı Tipi']) || 'Müşteri',
        customerGroup,
        salesRepCode: stripHtml(r['Temsilci']),
        responsibilityCenter: '',
        eInvoiceType: stripHtml(r['E-Fatura Cinsi']).includes('Temel')
          ? 'Temel Fatura'
          : 'Ticari Fatura',
        billingAddress: billingAddress || '',
        taxOffice: stripHtml(r['Vergi Dairesi']) || '—',
        taxNumber: stripHtml(r['Vergi Kimlik No']) || '—',
        sector: stripHtml(r['Sektör']),
        phone: stripHtml(r['Telefon 1'] || r['Cep Telefonu']) || '—',
        email: stripHtml(r['Mail Adresi']) || '—',
        creditLimit: 0,
        balance: 0,
        porkodCreditDataAvailable: false,
        porkodRecordIncomplete: true,
        ownerDepartmentId: 'dept-sales',
        addresses: shipAddrText || city || district
          ? [
              {
                id: `pk-addr-${code}-${idx}`,
                label: shippingAddress
                  ? city || district
                    ? `${city} / ${district} Sevk Adresi`
                    : 'Sevk Adresi'
                  : 'Fatura Adresi',
                city,
                district,
                fullAddress: shipAddrText,
                contactName: '',
                contactPhone: '',
              },
            ]
          : [],
      };
    });
}

function ensureCustomer(customersMap, code, name) {
  const cleanCode = stripHtml(code) || 'M1.GENEL';
  const cleanName = stripHtml(name) || cleanCode;
  if (customersMap.has(cleanCode)) {
    return customersMap.get(cleanCode);
  }
  const created = {
    id: `pk-cust-${cleanCode}`,
    code: cleanCode,
    accountingCode: '',
    name: cleanName,
    connectionType: 'Müşteri',
    customerGroup: 'KURUMSAL',
    salesRepCode: '',
    responsibilityCenter: '',
    eInvoiceType: 'Ticari Fatura',
    billingAddress: '',
    taxOffice: '—',
    taxNumber: '—',
    sector: '',
    phone: '—',
    email: '—',
    creditLimit: 0,
    balance: 0,
    porkodCreditDataAvailable: false,
    porkodRecordIncomplete: true,
    ownerDepartmentId: 'dept-sales',
    addresses: [],
  };
  customersMap.set(cleanCode, created);
  return created;
}

function ensureProduct(productsMap, sku, name, unitPriceTL = 0, stockQty = 0) {
  const cleanSku = stripHtml(sku) || 'TSK-GENEL';
  const cleanName = stripHtml(name) || cleanSku;
  if (productsMap.has(cleanSku)) {
    const existing = productsMap.get(cleanSku);
    if (existing.listPrice === 0 && unitPriceTL > 0) {
      existing.listPrice = unitPriceTL;
    }
    return existing;
  }
  const created = {
    id: `pk-prod-${cleanSku}`,
    sku: cleanSku,
    name: cleanName,
    brand: 'TUNÇMATİK',
    category: inferCategory(cleanName),
    powerRating: 'Standart',
    priceListName: 'Mikro ERP Test Listesi',
    listPrice: unitPriceTL,
    costPrice: 0,
    vatRate: DEFAULT_VAT_RATE,
    stockQty,
    warehouseStock: stockQty > 0 ? { 'Merkez Depo': stockQty } : {},
    defaultWarrantyMonths: 24,
    maxDiscountPercent: 15,
    porkodCostDataAvailable: false,
    porkodPolicyDataAvailable: true,
    porkodWarehouseDataAvailable: false,
  };
  productsMap.set(cleanSku, created);
  return created;
}

function mapProducts(rows) {
  const clean = rows
    .filter((r) => {
      const sku = stripHtml(r['Kod'] || r['_kod']);
      const name = stripHtml(r['Adı']);
      return sku && !sku.startsWith('000.000') && name && name.length > 2 && name !== '.';
    })
    .map((r) => {
      const sku = stripHtml(r['Kod'] || r['_kod']);
      const name = stripHtml(r['Adı'] || r['Kısa Adı']);
      const stockQty = Math.max(0, Math.round(parseNumber(r['Depodaki Miktar'])));
      const listPrice = Math.max(0, parseNumber(r['Liste Fiyatı']));
      return {
        id: `pk-prod-${sku}`,
        sku,
        name,
        brand: stripHtml(r['Marka Adı'] || r['Marka']) || 'TUNÇMATİK',
        category: inferCategory(name, stripHtml(r['Ana Grup Adı'])),
        powerRating: stripHtml(r['Model Adı'] || r['Kategori Adı']) || 'Standart',
        priceListName: 'Mikro ERP Test Listesi',
        listPrice,
        costPrice: 0,
        vatRate: DEFAULT_VAT_RATE,
        stockQty,
        warehouseStock: stockQty > 0 ? { 'Merkez Depo': stockQty } : {},
        defaultWarrantyMonths: 24,
        maxDiscountPercent: 15,
        porkodCostDataAvailable: false,
        porkodPolicyDataAvailable: true,
        porkodWarehouseDataAvailable: false,
      };
    });

  // Prioritize real stocked TSK products at the top
  clean.sort((a, b) => {
    const aScore = (a.sku.startsWith('TSK') ? 2 : 0) + (a.stockQty > 0 ? 1 : 0);
    const bScore = (b.sku.startsWith('TSK') ? 2 : 0) + (b.stockQty > 0 ? 1 : 0);
    return bScore - aScore;
  });

  return clean;
}

const PORKOD_CODE_TO_WAREHOUSE = {
  '1': 'Merkez Depo',
  '2': 'ÜRÜN HAZIRLIK',
  '3': 'TEKNİK SERVİS DEPO',
  '4': 'YEDEK PARÇA DEPO',
};

const PORKOD_VERGI_NO_TO_RATE = {
  '1': 0,
  '2': 1,
  '3': 10,
  '4': 20,
  '5': 18,
};

function mapRealLineItems(lineRows, productsMap, prefix) {
  return lineRows.map((lr, lidx) => {
    const sku = stripHtml(lr['Kod']) || `STOK-${lidx + 1}`;
    const name = stripHtml(lr['Adı']) || sku;
    const qty = Math.max(0, parseNumber(lr['Miktar']));
    const dovRaw = stripHtml(lr['Döviz']).toUpperCase();
    const currency = dovRaw.includes('USD')
      ? 'USD'
      : dovRaw.includes('EUR')
        ? 'EUR'
        : dovRaw.includes('GBP')
          ? 'GBP'
          : 'TRY';
    const rawRate = parseNumber(lr['Döviz Kuru']);
    const exchangeRate = currency === 'TRY' ? 1 : rawRate > 0 ? rawRate : undefined;
    const rawVat = parseNumber(
      lr['KDV %'] || lr['Vergi Oranı'] || lr['KDV Oranı'] || lr['Vergi %'] || lr['_vergi_oran'] || lr['vergi_oran']
    );
    const vergiNoKey = stripHtml(lr['Vergi No'] || lr['vergi_no'] || lr['_vergi_no'] || '');
    const mappedVatFromNo = PORKOD_VERGI_NO_TO_RATE[vergiNoKey];
    const resolvedVat = rawVat > 0 ? rawVat : mappedVatFromNo !== undefined ? mappedVatFromNo : DEFAULT_VAT_RATE;
    const unitPriceOrig = parseNumber(lr['Birim Fiyat'] || lr['Birim Fiyat (TL)']);
    const unitPriceTL = parseNumber(lr['Birim Fiyat (TL)'] || lr['Birim Fiyat']);
    const disc1 = parseNumber(lr['İskonto 1 %']);
    const disc2 = parseNumber(lr['İskonto 2 %']);
    const prod = ensureProduct(productsMap, sku, name, unitPriceTL, 0);
    return {
      id: `${prefix}-li-${lr['_satir_id'] || lidx}`,
      porkodSatirId: lr['_satir_id'] ? String(lr['_satir_id']) : undefined,
      lineType: stripHtml(lr['Cinsi']) === 'Hizmet' ? 'Hizmet' : 'Stok',
      productId: prod.id,
      quantity: qty,
      deliveredQty: 0,
      currency,
      exchangeRate,
      unitPrice: unitPriceOrig,
      discountPercent: disc1,
      discount2Percent: disc2,
      vatRate: resolvedVat,
      serialNumbers: [],
    };
  });
}

async function mapOrdersWithRealLines(rows, customersMap, productsMap) {
  const results = await mapWithConcurrency(rows, LINE_FETCH_CONCURRENCY, async (r, idx) => {
      const cust = ensureCustomer(customersMap, r['Cari Kodu'], r['Cari Adı']);
      const seri = stripHtml(r['Seri No'] || r['_seri_no']);
      const sira = stripHtml(r['Sıra No'] || r['_sira_no']);
      const orderNo = seri ? `${seri}-${sira}` : stripHtml(r['Belge No']) || `SIP-${sira || idx + 1}`;

      let items = [];
      let detail = null;
      const dataWarnings = [];
      try {
        const [lineRes, detailRes] = await Promise.all([
          queryDataBox(
            'ERP_SIPARIS_L_ALINAN_SIPARIS_SATIR_LISTESI',
            [
              ['sip_evrakno_seri', seri],
              ['sip_evrakno_sira', sira],
            ],
            50
          ),
          getOrderDetail(seri, sira).catch(() => null),
        ]);
        detail = detailRes;
        if (lineRes.data && lineRes.data.length > 0) {
          items = mapRealLineItems(lineRes.data, productsMap, `pk-ord-${sira}`);
          if (lineRes.data.some((line) => stripHtml(line['Döviz']).toUpperCase() !== 'TRY' && !parseNumber(line['Döviz Kuru']))) {
            dataWarnings.push('Bazı dövizli satırlarda kur bilgisi bulunamadı.');
          }
        } else {
          dataWarnings.push('ERP sipariş satır sorgusu boş sonuç döndürdü; sentetik kalem oluşturulmadı.');
        }
      } catch (error) {
        dataWarnings.push(`ERP sipariş satırları alınamadı: ${error instanceof Error ? error.message : String(error)}`);
      }

      const totalQty = Math.max(1, parseNumber(r['Miktar']) || 1);
      const remQty = Math.max(0, parseNumber(r['Kalan Miktar']));
      const deliveredTotal = Math.max(0, totalQty - remQty);

      if (deliveredTotal > 0 && items.length > 0) {
        let leftToAssign = deliveredTotal;
        items = items.map((it) => {
          const d = Math.min(it.quantity, leftToAssign);
          leftToAssign -= d;
          return { ...it, deliveredQty: d };
        });
      }

      const sonuc = stripHtml(r['Sonuç']);
      const status = sonuc.includes('Onay Bekliyor') || sonuc.includes('Beklemede')
        ? 'Onay Bekliyor'
        : sonuc.includes('Sevk Edil')
        ? 'Sevk Edildi'
        : sonuc.includes('Kısmi')
          ? 'Kısmi Sevk Edildi'
          : sonuc.includes('Onaylan')
            ? 'Onaylandı'
            : sonuc.includes('İptal')
              ? 'İptal Edildi'
              : 'Hazırlanıyor';

      const depoCode = stripHtml(detail?.sip_depo || detail?.sip_depo_no || '');
      const warehouse = PORKOD_CODE_TO_WAREHOUSE[depoCode] || (depoCode && depoCode !== '0' ? depoCode : '');
      const paymentPlanDays = parseNumber(detail?.sip_odeme_plani) || 0;
      const deliveryType = stripHtml(detail?.sip_teslim_turu || '');
      const matchOrCreateAddress = (adresNo, adresText, defaultLabel = 'Sevk Adresi') => {
        let addrId = cust.addresses?.[0]?.id || '';
        if (adresNo || adresText) {
          const matchedAddr = cust.addresses?.find(
            (a) => a.id.endsWith(`-${adresNo}`) || (adresText && a.fullAddress === adresText)
          );
          if (matchedAddr) {
            addrId = matchedAddr.id;
          } else if (adresText) {
            const newAddrId = `pk-addr-${cust.code}-${adresNo || '1'}`;
            cust.addresses = [
              ...(cust.addresses || []),
              { id: newAddrId, label: `${defaultLabel} #${adresNo || '1'}`, city: '', district: '', fullAddress: adresText, contactName: '', contactPhone: '' },
            ];
            addrId = newAddrId;
          }
        }
        return addrId;
      };
      const adresNo = stripHtml(detail?.sip_cari_sevk_adres || detail?.sip_adres_no || '');
      const adresText = stripHtml(detail?.sip_cari_sevk_adres_adi || '');
      const shippingAddressId = matchOrCreateAddress(adresNo, adresText, 'Sevk Adresi');
      const billingAdresNo = stripHtml(detail?.sip_cari_fatura_adres || '');
      const billingAddressText = stripHtml(detail?.sip_cari_fatura_adres_adi || '');
      const billingAddressId = billingAdresNo || billingAddressText ? matchOrCreateAddress(billingAdresNo, billingAddressText, 'Fatura Adresi') : shippingAddressId;
      const contactCode = stripHtml(detail?.sip_cari_yetkili || '');
      const contactName = stripHtml(detail?.sip_cari_yetkili_adi || '');
      const salesRepCode = stripHtml(detail?.sip_sorumlu || detail?.sip_plasiyer_kodu || r['Sorumlu Kodu']);
      const salesRepName = stripHtml(detail?.sip_sorumlu_adi || r['Sorumlu Adı'] || '');
      const responsibilityCenter = stripHtml(detail?.sip_sorumluluk_merkezi || r['Sorumluluk Merkezi Adı']);
      const notes = stripHtml(detail?.sip_aciklama || detail?.aciklama || '');
      const orderCurrency = Number(detail?.sip_doviz_cinsi ?? r['_sip_doviz_cinsi']) === 1 ? 'USD' : Number(detail?.sip_doviz_cinsi ?? r['_sip_doviz_cinsi']) === 2 ? 'EUR' : 'TRY';
      const orderExchangeRate = parseNumber(detail?.sip_doviz_kuru) || (orderCurrency === 'TRY' ? 1 : 0);

      return {
        id: `pk-ord-${r['_id'] || idx}`,
        orderNo,
        porkodSeri: seri,
        porkodSira: sira,
        quoteRef: stripHtml(r['Teklif Sıra No'])
          ? `${stripHtml(r['Teklif Seri No']) ? stripHtml(r['Teklif Seri No']) + '-' : ''}${stripHtml(r['Teklif Sıra No'])}`
          : undefined,
        orderType: stripHtml(r['Cinsi']).includes('İhracat')
          ? 'İhracat'
          : stripHtml(r['Cinsi']).includes('Konsinye')
            ? 'Konsinye'
            : 'Normal',
        warehouse,
        currency: orderCurrency,
        exchangeRate: orderExchangeRate,
        deliveryType,
        paymentPlanDays,
        customerId: cust.id,
        shippingAddressId,
        billingAddressId,
        billingAddressText,
        contactCode,
        contactName,
        ownerDepartmentId: 'dept-sales',
        salesRepCode,
        salesRepName,
        responsibilityCenter,
        projectCode: stripHtml(detail?.sip_proje || r['Proje Kodu'] || r['Proje Adı'] || ''),
        documentNo: stripHtml(detail?.sip_belge_no || r['Belge No'] || ''),
        documentDate: detail?.sip_belge_tarihi ? parseDateAny(detail.sip_belge_tarihi) : parseDateAny(r['Tarih']),
        exportCode: stripHtml(detail?.sip_exim_kodu || ''),
        exportDeliveryType: stripHtml(detail?.sip_teslim_turu_ihracat || ''),
        orderSource: stripHtml(detail?.sip_evrak_kaynak || ''),
        orderSourceDocNo: stripHtml(detail?.sip_evrak_kaynak_belge_no || ''),
        orderGroupNo: stripHtml(detail?.sip_verilen_grup_no || ''),
        orderDate: parseDateAny(r['Tarih']),
        deliveryDate: parseDateAny(r['Teslim Tarihi']),
        status,
        items,
        notes,
        porkodDataWarnings: [
          ...(!warehouse ? ['Depo bilgisi Porkod detayında bulunmadı.'] : []),
          ...(!salesRepCode ? ['Sorumlu kodu Porkod kaydında bulunmadı.'] : []),
          ...(!responsibilityCenter ? ['Sorumluluk merkezi Porkod kaydında bulunmadı.'] : []),
          ...dataWarnings,
        ],
      };
  });
  return results;
}

async function mapQuotesWithRealLines(rows, customersMap, productsMap) {
  const results = await mapWithConcurrency(rows, LINE_FETCH_CONCURRENCY, async (r, idx) => {
      const cust = ensureCustomer(customersMap, r['Cari Kodu'], r['Cari Adı']);
      const seri = stripHtml(r['Seri No'] || r['_seri_no']);
      const sira = stripHtml(r['Sıra No'] || r['_sira_no']);
      const quoteNo = seri ? `${seri}-${sira}` : stripHtml(r['Belge No']) || `TKL-${sira || idx + 1}`;

      let items = [];
      let detail = null;
      const dataWarnings = [];
      try {
        const [lineRes, detailRes] = await Promise.all([
          queryDataBox(
            'ERP_TEKLIF_L_VERILEN_TEKLIF_SATIR_LISTESI',
            [
              ['tkl_evrakno_seri', seri],
              ['tkl_evrakno_sira', sira],
            ],
            50
          ),
          getQuoteDetail(seri, sira).catch(() => null),
        ]);
        detail = detailRes;
        if (lineRes.data && lineRes.data.length > 0) {
          items = mapRealLineItems(lineRes.data, productsMap, `pk-qt-${seri}-${sira}`);
          if (lineRes.data.some((line) => stripHtml(line['Döviz']).toUpperCase() !== 'TRY' && !parseNumber(line['Döviz Kuru']))) {
            dataWarnings.push('Bazı dövizli satırlarda kur bilgisi bulunamadı.');
          }
        } else {
          dataWarnings.push('ERP teklif satır sorgusu boş sonuç döndürdü; sentetik kalem oluşturulmadı.');
        }
      } catch (error) {
        dataWarnings.push(`ERP teklif satırları alınamadı: ${error instanceof Error ? error.message : String(error)}`);
      }

      const sonuc = stripHtml(r['Sonuç']);
      const status = sonuc.includes('Onaylan')
        ? 'Onaylandı'
        : sonuc.includes('Onay Bekliyor') || sonuc.includes('Beklemede')
          ? 'Onay Bekliyor'
          : sonuc.includes('İptal')
            ? 'İptal Edildi'
            : 'Hazırlanıyor';

      const paymentPlanDays = parseNumber(detail?.tkl_odeme_plani) || 0;
      const deliveryType = stripHtml(detail?.tkl_teslim_turu || '');
      const matchOrCreateAddress = (adresNo, adresText, defaultLabel = 'Sevk Adresi') => {
        let addrId = cust.addresses?.[0]?.id || '';
        if (adresNo || adresText) {
          const matchedAddr = cust.addresses?.find(
            (a) => a.id.endsWith(`-${adresNo}`) || (adresText && a.fullAddress === adresText)
          );
          if (matchedAddr) {
            addrId = matchedAddr.id;
          } else if (adresText) {
            const newAddrId = `pk-addr-${cust.code}-${adresNo || '1'}`;
            cust.addresses = [
              ...(cust.addresses || []),
              { id: newAddrId, label: `${defaultLabel} #${adresNo || '1'}`, city: '', district: '', fullAddress: adresText, contactName: '', contactPhone: '' },
            ];
            addrId = newAddrId;
          }
        }
        return addrId;
      };
      const adresNo = stripHtml(detail?.tkl_cari_sevk_adres || detail?.tkl_adres_no || '');
      const adresText = stripHtml(detail?.tkl_cari_sevk_adres_adi || '');
      const shippingAddressId = matchOrCreateAddress(adresNo, adresText, 'Sevk Adresi');
      const billingAdresNo = stripHtml(detail?.tkl_cari_fatura_adres || '');
      const billingAddressText = stripHtml(detail?.tkl_cari_fatura_adres_adi || '');
      const billingAddressId = billingAdresNo || billingAddressText ? matchOrCreateAddress(billingAdresNo, billingAddressText, 'Fatura Adresi') : shippingAddressId;
      const contactCode = stripHtml(detail?.tkl_cari_yetkili || '');
      const contactName = stripHtml(detail?.tkl_cari_yetkili_adi || '');
      const salesRepCode = stripHtml(detail?.tkl_sorumlu || detail?.tkl_plasiyer_kodu || r['Sorumlu Kodu']);
      const salesRepName = stripHtml(detail?.tkl_sorumlu_adi || r['Sorumlu Adı'] || '');
      const responsibilityCenter = stripHtml(detail?.tkl_sorumluluk_merkezi || r['Sorumluluk Merkezi Adı']);
      const notes = stripHtml(detail?.tkl_aciklama || detail?.aciklama || '');
      const exchangeRate =
        parseNumber(detail?.tkl_doviz_kuru) ||
        parseNumber(r['_tkl_doviz_kuru']) ||
        (Number(r['_tkl_doviz_cinsi']) === 0 ? 1 : 0);

      return {
        id: `pk-qt-${r['_id'] || idx}`,
        quoteNo,
        porkodSeri: seri,
        porkodSira: sira,
        revisionNo: 1,
        customerId: cust.id,
        shippingAddressId,
        billingAddressId,
        billingAddressText,
        contactCode,
        contactName,
        ownerDepartmentId: 'dept-sales',
        salesRepCode,
        salesRepName,
        responsibilityCenter,
        projectCode: stripHtml(detail?.tkl_proje || r['Proje Kodu'] || r['Proje Adı'] || ''),
        opportunityRef: stripHtml(detail?.tkl_firsat || ''),
        documentNo: stripHtml(detail?.tkl_belge_no || r['Belge No'] || ''),
        documentDate: detail?.tkl_belge_tarihi ? parseDateAny(detail.tkl_belge_tarihi) : parseDateAny(r['Tarih']),
        startDate: detail?.tkl_baslangic_tarihi ? parseDateAny(detail.tkl_baslangic_tarihi) : parseDateAny(r['Tarih']),
        closingReason: stripHtml(detail?.tkl_kapatma_nedeni || ''),
        porkodLocked: Boolean(detail?.tkl_kilitli),
        currency: Number(r['_tkl_doviz_cinsi']) === 1 ? 'USD' : Number(r['_tkl_doviz_cinsi']) === 2 ? 'EUR' : 'TRY',
        exchangeRate,
        deliveryType,
        paymentPlanDays,
        issueDate: parseDateAny(r['Tarih']),
        validUntil: parseDateAny(r['Geçerlilik Tarihi']),
        status,
        items,
        notes,
        porkodDataWarnings: [
          ...(!salesRepCode ? ['Sorumlu kodu Porkod kaydında bulunmadı.'] : []),
          ...(!responsibilityCenter ? ['Sorumluluk merkezi Porkod kaydında bulunmadı.'] : []),
          ...(Number(r['_tkl_doviz_cinsi']) !== 0 && !exchangeRate
            ? ['Teklif döviz kuru Porkod kaydında bulunmadı.']
            : []),
          ...dataWarnings,
        ],
      };
  });
  return results;
}

async function getOpportunityDetail(firsatId) {
  if (!firsatId) return null;
  const res = await porkodFetch(`/Firsat/DetayData?firsat_id=${encodeURIComponent(String(firsatId))}`, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
  });
  const json = parsePorkodJson(await res.text());
  return json.type === 0 && json.data && json.data.rf_id ? json.data : null;
}

async function mapOpportunities(rows, customersMap) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\.+$/, '').trim().toLocaleLowerCase('tr-TR');
  const byName = new Map();
  for (const c of customersMap.values()) {
    const k = norm(c.name);
    if (k && !byName.has(k)) byName.set(k, c);
  }
  return mapWithConcurrency(rows, LINE_FETCH_CONCURRENCY, async (r, idx) => {
    const detail = r['_id'] ? await getOpportunityDetail(r['_id']).catch(() => null) : null;
    const explicitCode = stripHtml(detail?.rf_cari || r['Cari Kodu'] || r['_cari_kodu'] || '');
    const custName = stripHtml(detail?.rf_cari_adi || r['Cari Adı'] || r['Cari Ünvanı'] || r['Cari'] || explicitCode);
    const matchedByName = !explicitCode && custName ? byName.get(norm(custName)) : undefined;
    const cust = explicitCode
      ? ensureCustomer(customersMap, explicitCode, custName)
      : matchedByName || (custName ? ensureCustomer(customersMap, custName, custName) : null);
    const code = stripHtml(detail?.rf_kod || r['Fırsat Kodu'] || r['Kod'] || r['_kod'] || `FRS-PK-${idx + 1}`);
    const durumRaw = stripHtml(r['Durum'] || '').toLowerCase();
    const status = durumRaw.includes('kazan')
      ? 'Kazanıldı'
      : durumRaw.includes('kayb')
        ? 'Kaybedildi'
        : durumRaw.includes('teklif')
          ? 'Teklife Çevrildi'
          : 'Açık';
    return {
      id: `pk-opp-${r['_id'] || code}`,
      porkodId: String(detail?.rf_id || r['_id'] || ''),
      code,
      title: stripHtml(detail?.rf_baslik || r['Başlık'] || r['Fırsat Başlığı'] || code),
      customerId: cust?.id || '',
      ownerDepartmentId: 'dept-mgmt',
      source: stripHtml(r['Kaynak'] || 'Porkod'),
      sectorGroup: stripHtml(r['Grup'] || r['Sektör'] || ''),
      valueRange: stripHtml(r['Değer'] || '10.000 - 25.000 USD'),
      estimatedAmountTRY: 0,
      ownerName: stripHtml(detail?.rf_sorumlu_adi || r['Sorumlu Personel'] || r['Oluşturan Personel'] || ''),
      projectCode: stripHtml(detail?.rf_proje || r['Proje'] || ''),
      status,
      createdAt: parseDateAny(r['Oluşturma Tarihi'] || r['Başlangıç Tarihi'] || '') || new Date().toISOString().slice(0, 10),
      notes: stripHtml(detail?.rf_aciklama || r['Açıklama'] || ''),
    };
  });
}

function mapStartups(rows, customersMap) {
  return rows.map((r, idx) => {
    const custCode = stripHtml(r['Cari']);
    const custName = stripHtml(r['Cari Adı']) || custCode;
    const cust = custCode ? ensureCustomer(customersMap, custCode, custName) : null;
    const takipNo = stripHtml(r['Takip No'] || r['_takip_no'] || String(idx + 1));
    const durumRaw = stripHtml(r['Durum']).toUpperCase();
    const status =
      durumRaw.includes('TAMAM') || durumRaw.includes('KAPALI')
        ? 'Tamamlandı'
        : durumRaw.includes('BAŞLA') || durumRaw.includes('SAHA')
          ? 'Sahada'
          : 'Planlandı';

    return {
      id: `pk-stp-${r['_id'] || idx}`,
      startupNo: `TS-${takipNo}`,
      requestSource: 'İç Operasyon',
      externalCustomerName: custName,
      externalAddressText: stripHtml(r['Servis Bölge'] || r['Teknik Servis Deposu']),
      serviceMovement: stripHtml(r['Servis Hareketi']).includes('Yerinde')
        ? 'Yerinde Teknik Servis'
        : 'Teknik Serviste Servis',
      customerId: cust?.id,
      shippingAddressId: cust?.addresses[0]?.id,
      ownerDepartmentId: 'dept-service',
      engineerName: stripHtml(r['Sorumlular']),
      commissionDate: parseDateAny(r['Teslim Alma Tarihi']),
      warrantyEndDate: '',
      status,
      serialNumbers: stripHtml(r['Seri No']) ? [stripHtml(r['Seri No'])] : [],
      measurements: {
        inputVoltageV: 0,
        outputVoltageV: 0,
        inputR: 0,
        inputS: 0,
        inputT: 0,
        outputR: 0,
        outputS: 0,
        outputT: 0,
        inputNeutralGroundV: 0,
        frequencyHz: 0,
        loadPercent: 0,
        batteryVoltageV: 0,
        ambientTempC: 0,
        groundingOk: false,
      },
      measurementsAvailable: false,
      customerSignatory: stripHtml(r['Cari Yetkili']) || '',
      notes: '',
    };
  });
}

const ALLOWED_ORIGIN_RX =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[a-z0-9.-]+\.local)(:\d+)?$/i;
const EXTRA_ALLOWED_ORIGINS = new Set(
  String(process.env.PORKOD_ALLOWED_ORIGINS || process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGIN_RX.test(origin) || EXTRA_ALLOWED_ORIGINS.has(origin);
}

function corsHeaders(req) {
  const origin = req?.headers?.origin;
  if (origin && isAllowedOrigin(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
  }
  return {};
}

let currentRequest = null;

function sendJson(res, status, data) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...corsHeaders(res.__req || currentRequest),
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Safety Guard: NEVER write to production DB — only allow writes when TUNCMATIK ELEK_TEST is active!
async function assertTestDatabase() {
  const r = await fetch(`${BASE_URL}/Account/CompanyList`, {
    headers: { Cookie: activeCookie, 'X-Requested-With': 'XMLHttpRequest' },
    redirect: 'manual',
  });
  const text = await r.text();
  if (r.status >= 300 || text.trim().startsWith('<')) {
    throw new Error('SESSION_EXPIRED');
  }
  const list = JSON.parse(text);
  const selected = Array.isArray(list) ? list.find((c) => c.Selected) : null;
  if (!selected || !/(^|[\s_\-(])TEST([\s_\-)]|$)/i.test(String(selected.Text || ''))) {
    throw new Error(
      `PRODUCTION_WRITE_BLOCKED: Aktif şirket "${selected?.Text || 'Bilinmiyor'}". Güvenlik gereği yalnızca TEST veritabanına yazılabilir!`
    );
  }
  return selected.Text;
}

async function getFormContext(pagePath = '/ErpTeklifVerilen/Liste', formAction = '/Erp/TeklifVerilen/SatirKaydet') {
  const r = await fetch(`${BASE_URL}${pagePath}`, {
    headers: { Cookie: activeCookie },
    redirect: 'manual',
  });
  const html = await r.text();
  const idx = html.indexOf(`action="${formAction}"`);
  const block = idx >= 0 ? html.slice(idx, idx + 2500) : html;
  const tokMatch = block.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/i);
  const firmaMatch = block.match(/name="firma_id"[^>]*value="([^"]+)"/i);
  return {
    token: tokMatch ? tokMatch[1] : '',
    firmaId: firmaMatch ? firmaMatch[1] : '2306',
  };
}

function currencyToMikroCode(cur) {
  if (cur === 'USD') return '1';
  if (cur === 'EUR') return '2';
  if (cur === 'GBP') return '12';
  return '0';
}

function formatNumberTR(num) {
  return String(Number(num || 0).toFixed(2)).replace('.', ',');
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function porkodFetch(path, options = {}) {
  return fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      Cookie: activeCookie,
      'User-Agent': BROWSER_UA,
      ...(options.headers || {}),
    },
    redirect: 'manual',
  });
}

function parsePorkodJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { type: 1, message: text.slice(0, 300), raw: text.slice(0, 300) };
  }
}

function formatDateTR(value) {
  const iso = parseDateAny(value);
  if (!iso) return '';
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

async function getFormMeta(pagePath) {
  const res = await porkodFetch(pagePath, {
    headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
  });
  const html = await res.text();
  const token = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/i)?.[1] || '';
  const firmaId = html.match(/id="firma_id"[^>]*value="([^"]*)"/i)?.[1] || '2306';
  return { token, firmaId };
}

async function querySelect(queryKod, queryParameters = [], length = 100) {
  const form = new URLSearchParams();
  form.set('sEcho', '1');
  form.set('iColumns', '1');
  form.set('sColumns', '');
  form.set('iDisplayStart', '0');
  form.set('iDisplayLength', String(length));
  form.set('mDataProp_0', '_id');
  form.set('sSearch', '');
  form.set('bRegex', 'false');
  form.set('iSortingCols', '0');
  form.set('_firmaId', '0');
  form.set('_multipleCompany', 'false');
  form.set('_queryKod', queryKod);
  form.set('_queryGrupKod', '');
  form.set('_queryParameters', JSON.stringify(queryParameters));

  const res = await porkodFetch('/DataBox/DataTableResult', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
    body: form.toString(),
  });
  const text = await res.text();
  if (!res.ok || text.trim().startsWith('<')) {
    throw new Error(`Porkod seçim listesi alınamadı (${queryKod}, HTTP ${res.status}).`);
  }
  const json = JSON.parse(text);
  if (!Array.isArray(json.data)) {
    throw new Error(`Porkod seçim listesi beklenen veri biçiminde değil (${queryKod}).`);
  }
  return json.data;
}

function mapPorkodOptions(rows) {
  const options = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const value = stripHtml(row.kod || row.Kod || row.code || row.id || row.ID || row.adi || row['Adı'] || '');
    const label = stripHtml(row.adi || row['Adı'] || row.aciklama || row.Aciklama || row.Kod || row.kod || value);
    if (value && !options.has(value)) options.set(value, { value, label: label || value });
  }
  return Array.from(options.values());
}

async function getQuoteDetail(seri, sira) {
  if (!seri || !sira) return null;
  const qs = new URLSearchParams({
    seri_no: String(seri),
    sira_no: String(sira),
    firsat: '',
    firsat_id: '',
  });
  const res = await porkodFetch(`/ErpTeklifVerilen/DetayData?${qs}`, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
  });
  const json = parsePorkodJson(await res.text());
  return json.type === 0 && json.data && json.data.tkl_id !== '0' ? json.data : null;
}

async function getOrderDetail(seri, sira) {
  if (!sira) return null;
  const qs = new URLSearchParams({ seri_no: String(seri || ''), sira_no: String(sira) });
  const res = await porkodFetch(`/ErpSiparisAlinan/DetayData?${qs}`, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
  });
  const json = parsePorkodJson(await res.text());
  return json.type === 0 && json.data && json.data.sip_id !== '0' ? json.data : null;
}

async function resolveAddressNo(cariKod, hint) {
  const rows = (await queryDataBox('CARI_ADRES_L_LISTESI', [['cari_kod', cariKod]], 20)).data || [];
  const wanted = stripHtml(hint).toLocaleLowerCase('tr-TR');
  if (wanted && /^\d+$/.test(wanted)) {
    const byNo = rows.find((r) => String(r['_no']) === wanted);
    if (byNo) return String(byNo['_no']);
  }
  if (wanted) {
    const byText = rows.find((r) =>
      stripHtml(r['Adres']).toLocaleLowerCase('tr-TR').includes(wanted)
    );
    if (byText) return String(byText['_no']);
  }
  if (rows.length > 0) {
    return String(rows[0]['_no'] || '1');
  }
  // Fallback to Porkod select queries if CARI_ADRES_L_LISTESI returned empty
  const selectRows =
    (await querySelect('ERP_TEKLIF_A_VERILEN_TEKLIF_CARI_ADRES_ARA', [['cari_kod', cariKod]], 10).catch(() => [])) ||
    [];
  if (selectRows[0]?.No !== undefined) return String(selectRows[0].No);
  const firsatRows =
    (await querySelect('FIRSAT_A_CARI_ADRES_ARA', [['cari_kod', cariKod]], 10).catch(() => [])) || [];
  if (firsatRows[0]?.No !== undefined) return String(firsatRows[0].No);
  return '1';
}

async function resolveCariYetkili(cariKod, queryKod) {
  const rows = await querySelect(queryKod, [['cari_kod', cariKod]], 10);
  if (rows.length > 0) {
    const first = String(rows[0].id || rows[0]['id'] || rows[0].Kod || rows[0]['Kod'] || '');
    if (first) return first;
  }
  const fallbackRows = await querySelect('FIRSAT_A_CARI_YETKILI_ARA', [['cari_kod', cariKod]], 10).catch(() => []);
  if (fallbackRows.length > 0) {
    const first = String(fallbackRows[0].Kod || fallbackRows[0].id || '');
    if (first) return first;
  }
  try {
    const modalPath = `/CariHizli/CariHizliYetkiliDetay?cari_kod=${encodeURIComponent(cariKod)}`;
    const { token } = await getFormMeta(modalPath);
    const form = new URLSearchParams();
    if (token) form.set('__RequestVerificationToken', token);
    form.set('yetkili_id', '');
    form.set('yetkili_cari_kod', cariKod);
    form.set('yetkili_adi', 'Satınalma');
    form.set('yetkili_soyadi', 'Yetkilisi');
    form.set('yetkili_email_adresi', '');
    form.set('yetkili_telefon', '');
    form.set('yetkili_dogum_tarihi', '1990-01-01');
    form.set('yetkili_es_dogum_tarihi', '1990-01-01');
    form.set('yetkili_evlenme_tarihi', '1990-01-01');
    const created = await postPorkodForm('/CariHizli/CariHizliYetkiliKaydet', form, modalPath);
    if (created?.data?.yetkili_id) {
      return String(created.data.yetkili_id);
    }
  } catch {
    // ignore auto-contact creation error and let upstream report if still missing
  }
  return '';
}

async function resolveSorumlu(code, queryKod, fallback = '') {
  const rows = await querySelect(queryKod, [], 500);
  const requestedCode = String(code || fallback || '').trim();
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr-TR');
  const match =
    rows.find((r) => norm(r.Kod || r['Kod']) === norm(requestedCode)) ||
    rows.find((r) => norm(r['Adı'] || r.adi) === norm(requestedCode)) ||
    rows.find((r) => r.Kod || r['Kod']);
  if (!match) {
    throw new Error(`Porkod sorumlu kodu bulunamadı: ${requestedCode || '(boş)'}.`);
  }
  return String(match.Kod || match['Kod'] || '');
}

async function resolveDeliveryCode(value, queryKod) {
  if (!value) return '';
  const rows = await querySelect(queryKod, [], 100);
  const text = stripHtml(value).toLocaleLowerCase('tr-TR');
  const match =
    rows.find((r) => {
      const adi = stripHtml(r.adi || r['adi'] || r['Adı'] || '').toLocaleLowerCase('tr-TR');
      const kod = stripHtml(r.kod || r['kod'] || r['Kod'] || '').toLocaleLowerCase('tr-TR');
      return adi === text || kod === text || adi.includes(text) || text.includes(adi);
    }) || rows[0];
  if (!match) return '';
  return String(match.kod || match.Kod || match.adi || match['Adı'] || '');
}

function appendDetailFields(form, detail, prefix) {
  for (const [key, value] of Object.entries(detail || {})) {
    if (key.startsWith(prefix) && value !== undefined && value !== null) {
      form.set(key, String(value));
    }
  }
}

function statusToOnayDurumu(status, type = 'quote') {
  const value = String(status || '');
  if (value.includes('İptal')) return 2;
  if (value.includes('Onaylandı') || value.includes('Siparişe Çevrildi') || value.includes('Sevk')) return 1;
  if (type === 'order' && value.includes('Kısmi')) return 0;
  return 0;
}

function orderTypeToCode(value) {
  if (value === 'Konsinye') return '1';
  if (value === 'İhracat') return '3';
  return '0';
}

async function postPorkodForm(path, form, referer = '/Erp/TeklifVerilen/Liste') {
  const res = await porkodFetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${BASE_URL}${referer}`,
      Origin: BASE_URL,
    },
    body: form.toString(),
  });
  return parsePorkodJson(await res.text());
}

function buildActionForm(fields, token) {
  const form = new URLSearchParams();
  if (token) form.set('__RequestVerificationToken', token);
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) value.forEach((v) => form.append(key, String(v)));
    else if (value !== undefined && value !== null) form.set(key, String(value));
  }
  return form;
}

function actionResult(parsed) {
  const rawMessage = stripHtml(parsed?.message || parsed?.raw || '');
  const ok = parsed?.type === 0 || parsed?.status === 'success' || parsed?.success === true;
  const message =
    parsed?.raw?.includes('ERROR') || (!ok && !rawMessage && parsed?.raw?.includes('<div'))
      ? 'Porkod aksiyonu hata yanıtı verdi (ERP 500/ERROR).'
      : rawMessage;
  const match = rawMessage.match(/([A-ZÇĞİÖŞÜ]{1,6})\s*[\/\-]\s*(\d+)/i);
  return {
    ok,
    message,
    newSeri: match ? match[1] : '',
    newSira: match ? match[2] : '',
    porkodResponse: parsed,
  };
}

async function changeDocumentStatus(type, fields, pagePath) {
  const { token } = await getFormMeta(pagePath);
  const parsed = await postPorkodForm(
    type === 'quote' ? '/Erp/TeklifVerilen/TeklifIptalEt' : '/ErpSiparisAlinan/SiparisIptalEt',
    buildActionForm(fields, token),
    pagePath
  );
  return actionResult(parsed);
}

async function saveCommercialNotes(kind, body, seri, sira) {
  const noteKeys = ['notes', 'deviceSerialNo', 'deviceModel', 'customerTrackingNo'];
  // Run when any note field is present in the payload (even empty) so notes can also be cleared.
  const touchesNotes = noteKeys.some((key) => key in body);
  if (!touchesNotes || !sira) return null;

  const dosyaNo = kind === 'quote' ? 100 : 21;
  const evrakTip = kind === 'quote' ? 0 : orderTypeToCode(body.orderType || body.orderTypeCode || 0);
  const qs = new URLSearchParams({
    seri_no: String(seri || ''),
    sira_no: String(sira),
    dosya_no: String(dosyaNo),
    hareket_tipi: '0',
    evrak_tip: String(evrakTip),
  });
  const dataRes = await porkodFetch(`/ErpEvrakAciklamalari/DetayData?${qs}`, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/javascript, */*; q=0.01',
    },
  });
  const data = parsePorkodJson(await dataRes.text()).data || {};
  const modalPath = `/ErpEvrakAciklamalari/Detay?${qs}`;
  const { token } = await getFormMeta(modalPath);
  const form = new URLSearchParams();
  if (token) form.set('__RequestVerificationToken', token);
  for (let i = 1; i <= 10; i++) form.set(`evrak_aciklama${i}`, '');
  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith('evrak_aciklama') && value !== null && value !== undefined) {
      form.set(key, String(value));
    }
  }
  // Long notes are split across evrak_aciklama1, 5..10 (127 char Mikro limit per field) instead of being truncated.
  const noteText = String(body.notes || '').replace(/\s+/g, ' ').trim();
  const noteChunks = noteText.match(/.{1,127}/g) || [''];
  form.set('evrak_aciklama1', noteChunks[0] || '');
  const overflowSlots = [5, 6, 7, 8, 9, 10];
  overflowSlots.forEach((slot, i) => form.set(`evrak_aciklama${slot}`, noteChunks[i + 1] || ''));
  form.set(
    'evrak_aciklama2',
    body.deviceSerialNo ? `Seri No: ${body.deviceSerialNo}`.slice(0, 127) : ''
  );
  form.set('evrak_aciklama3', body.deviceModel ? `Model: ${body.deviceModel}`.slice(0, 127) : '');
  form.set(
    'evrak_aciklama4',
    body.customerTrackingNo ? `Takip No: ${body.customerTrackingNo}`.slice(0, 127) : ''
  );
  form.set('btn_evrak_aciklamalari_detay_kaydet', 'Kaydet');
  const parsed = await postPorkodForm('/Erp/EvrakAciklamalari/Kaydet', form, modalPath);
  return actionResult(parsed);
}

async function resolvePorkodCustomerCode(rawCodeOrName) {
  const raw = stripHtml(rawCodeOrName || '');
  if (!raw) return '';
  if (!raw.includes(' ') && /^(M\d|\d{3}\.)/i.test(raw)) return raw;
  const cleaned = raw.replace(/\s+\.$/, '').trim();
  const res = await queryDataBox('CARI_L_CARI_LISTESI', [['cari_kod', null], ['cari_unvan1', null]], 10, cleaned).catch(() => ({ data: [] }));
  const row = (res.data || [])[0];
  const foundCode = stripHtml(row?.['Cari Kodu'] || row?.['_cari_kod'] || row?.['Kod'] || '');
  return foundCode || raw;
}

async function buildQuoteHeaderForm(body) {
  const { token, firmaId } = await getFormMeta('/Erp/TeklifVerilen/Liste');
  const hasReference = Boolean(body.sira);
  if (hasReference && !body.seri) {
    body.seri = 'TS';
  }
  const detail = await getQuoteDetail(body.seri, body.sira);
  if (hasReference && !detail) {
    throw new Error('Güncellenecek Porkod teklifi bulunamadı; yeni kayıt oluşturulmadı.');
  }
  const customerCode = await resolvePorkodCustomerCode(body.customerCode || detail?.tkl_cari || '');
  if (!customerCode) throw new Error('Porkod cari kodu gerekli.');
  const addressNo =
    stripHtml(body.addressNo || '') ||
    (await resolveAddressNo(customerCode, body.addressText || detail?.tkl_cari_sevk_adres_adi));
  const billingAddressNo =
    stripHtml(body.billingAddressNo || '') ||
    (body.billingAddressText
      ? await resolveAddressNo(customerCode, body.billingAddressText).catch(() => addressNo)
      : addressNo);
  const yetkili =
    stripHtml(body.contactCode || '') ||
    detail?.tkl_cari_yetkili ||
    (await resolveCariYetkili(customerCode, 'ERP_TEKLIF_A_VERILEN_TEKLIF_CARI_YETKILI_ARA'));
  const sorumlu = await resolveSorumlu(
    body.salesRepCode || detail?.tkl_sorumlu,
    'ERP_TEKLIF_A_VERILEN_TEKLIF_CARI_PERSONEL_ARA'
  );
  const deliveryCode =
    (await resolveDeliveryCode(
      body.deliveryType,
      'ERP_TEKLIF_A_VERILEN_TEKLIF_TESLIM_TURU_ARA'
    )) || stripHtml(detail?.tkl_teslim_turu || '');
  const kapatma =
    stripHtml(body.kapatmaNedeni || '') ||
    (body.status?.includes('İptal')
      ? (await querySelect('ERP_TEKLIF_A_TEKLIF_KAPATMA_NEDENLERI_ARA', [], 10))[0]?.[
          'Kapatma Kodu'
        ] || 'K05'
      : stripHtml(detail?.tkl_kapatma_nedeni || ''));

  const form = new URLSearchParams();
  appendDetailFields(form, detail, 'tkl_');
  if (token) form.set('__RequestVerificationToken', token);
  form.set('firma_id', firmaId);
  form.set('tkl_id', detail?.tkl_id || '0');
  form.set(
    'tkl_onay_durumu',
    String(body.status ? statusToOnayDurumu(body.status, 'quote') : detail?.tkl_onay_durumu ?? 0)
  );
  form.set('tkl_sorumluluk_guncelle', '');
  form.set('tkl_proje_guncelle', '');
  form.set('tkl_evrakno_seri', stripHtml(detail?.tkl_evrakno_seri || body.seri || 'TS'));
  form.set('tkl_evrakno_sira', String(detail?.tkl_evrakno_sira ?? 0));
  form.set('tkl_belge_no', stripHtml(body.documentNo || body.quoteNo || detail?.tkl_belge_no || '').slice(0, 50));
  form.set('tkl_cari', customerCode);
  form.set('tkl_cari_sevk_adres', addressNo);
  form.set('tkl_cari_fatura_adres', billingAddressNo);
  form.set('tkl_cari_yetkili', yetkili);
  form.set(
    'tkl_doviz_cinsi',
    String(body.currency ? currencyToMikroCode(body.currency) : detail?.tkl_doviz_cinsi ?? 0)
  );
  form.set('tkl_doviz_kuru', formatNumberTR(body.exchangeRate || detail?.tkl_doviz_kuru || 1));
  const bugun = formatDateTR(new Date().toISOString());
  form.set('tkl_belge_tarihi', formatDateTR(body.documentDate || body.issueDate || detail?.tkl_belge_tarihi || bugun));
  form.set('tkl_evrak_tarihi', formatDateTR(body.issueDate || detail?.tkl_evrak_tarihi || bugun));
  form.set('tkl_baslangic_tarihi', formatDateTR(body.startDate || body.issueDate || detail?.tkl_baslangic_tarihi || bugun));
  form.set('tkl_gecerlilik_tarihi', formatDateTR(body.validUntil || detail?.tkl_gecerlilik_tarihi || bugun));
  form.set('tkl_teslim_turu', deliveryCode);
  form.set('tkl_odeme_plani', String(body.paymentPlanDays ?? detail?.tkl_odeme_plani ?? 0));
  form.set('tkl_proje', stripHtml(body.projectCode || detail?.tkl_proje || ''));
  form.set(
    'tkl_sorumluluk_merkezi',
    stripHtml(body.responsibilityCenter || detail?.tkl_sorumluluk_merkezi || 'N01')
  );
  const oppNumericRef = /^\d+$/.test(stripHtml(body.opportunityRef || '')) ? stripHtml(body.opportunityRef) : '';
  form.set('tkl_firsat', oppNumericRef || stripHtml(detail?.tkl_firsat || '0'));
  form.set('tkl_sorumlu', sorumlu);
  form.set('tkl_kapatma_nedeni', kapatma);
  return form;
}

async function buildOrderHeaderForm(body) {
  const { token, firmaId } = await getFormMeta('/Erp/SiparisAlinan/Liste');
  const hasReference = Boolean(body.sira);
  const detail = await getOrderDetail(body.seri, body.sira);
  if (hasReference && !detail) {
    throw new Error('Güncellenecek Porkod siparişi bulunamadı; yeni kayıt oluşturulmadı.');
  }
  const customerCode = await resolvePorkodCustomerCode(body.customerCode || detail?.sip_cari || '');
  if (!customerCode) throw new Error('Porkod cari kodu gerekli.');
  const addressNo =
    stripHtml(body.addressNo || '') ||
    (await resolveAddressNo(customerCode, body.addressText || detail?.sip_cari_sevk_adres_adi));
  const billingAddressNo =
    stripHtml(body.billingAddressNo || '') ||
    (body.billingAddressText
      ? await resolveAddressNo(customerCode, body.billingAddressText).catch(() => addressNo)
      : addressNo);
  const yetkili =
    stripHtml(body.contactCode || '') ||
    detail?.sip_cari_yetkili ||
    (await resolveCariYetkili(customerCode, 'ERP_SIPARIS_A_ALINAN_SIPARIS_CARI_YETKILI_ARA')) ||
    (await resolveCariYetkili(customerCode, 'ERP_TEKLIF_A_VERILEN_TEKLIF_CARI_YETKILI_ARA'));
  const sorumlu = await resolveSorumlu(
    body.salesRepCode || detail?.sip_sorumlu,
    'ERP_SIPARIS_A_ALINAN_SIPARIS_CARI_PERSONEL_ARA'
  );
  const deliveryCode =
    (await resolveDeliveryCode(
      body.deliveryType,
      'ERP_SIPARIS_A_ALINAN_SIPARIS_TESLIM_TURU_ARA'
    )) || stripHtml(detail?.sip_teslim_turu || '');

  const form = new URLSearchParams();
  appendDetailFields(form, detail, 'sip_');
  if (token) form.set('__RequestVerificationToken', token);
  form.set('firma_id', firmaId);
  form.set('sip_id', detail?.sip_id || '0');
  form.set('sip_onceki_cins', String(detail?.sip_cins ?? orderTypeToCode(body.orderType)));
  form.set(
    'sip_onay_durumu',
    String(
      !detail
        ? 0
        : body.status
          ? statusToOnayDurumu(body.status, 'order')
          : detail?.sip_onay_durumu ?? 0
    )
  );
  form.set('sip_sorumluluk_guncelle', '');
  form.set('sip_proje_guncelle', '');
  form.set('sip_evrakno_seri', stripHtml(detail?.sip_evrakno_seri || body.seri || ''));
  form.set('sip_evrakno_sira', String(detail?.sip_evrakno_sira ?? 0));
  form.set('sip_cins', orderTypeToCode(body.orderType || detail?.sip_cins));
  form.set('sip_belge_no', stripHtml(body.documentNo || body.orderNo || detail?.sip_belge_no || '').slice(0, 50));
  form.set('sip_exim_kodu', stripHtml(body.exportCode || detail?.sip_exim_kodu || ''));
  form.set('sip_cari', customerCode);
  form.set('sip_cari_sevk_adres', addressNo);
  form.set('sip_cari_fatura_adres', billingAddressNo);
  form.set('sip_cari_yetkili', yetkili);
  form.set(
    'sip_doviz_cinsi',
    String(body.currency ? currencyToMikroCode(body.currency) : detail?.sip_doviz_cinsi ?? 0)
  );
  form.set('sip_doviz_kuru', formatNumberTR(body.exchangeRate || detail?.sip_doviz_kuru || 1));
  const bugun = formatDateTR(new Date().toISOString());
  form.set('sip_belge_tarihi', formatDateTR(body.documentDate || body.orderDate || detail?.sip_belge_tarihi || bugun));
  form.set('sip_tarihi', formatDateTR(body.orderDate || detail?.sip_tarihi || bugun));
  form.set('sip_teslim_tarihi', formatDateTR(body.deliveryDate || detail?.sip_teslim_tarihi || bugun));
  form.set('sip_teslim_turu_ihracat', stripHtml(body.exportDeliveryType || detail?.sip_teslim_turu_ihracat || ''));
  form.set('sip_teslim_turu', deliveryCode);
  if (body.orderSource) form.set('sip_evrak_kaynak', stripHtml(body.orderSource));
  if (body.orderSourceDocNo) form.set('sip_evrak_kaynak_belge_no', stripHtml(body.orderSourceDocNo));
  if (body.orderGroupNo) form.set('sip_verilen_grup_no', stripHtml(body.orderGroupNo));
  form.set('sip_odeme_plani', String(body.paymentPlanDays ?? detail?.sip_odeme_plani ?? 0));
  form.set(
    'sip_depo',
    stripHtml(body.warehouseCode || detail?.sip_depo || '0') || '0'
  );
  form.set('sip_proje', stripHtml(body.projectCode || detail?.sip_proje || ''));
  form.set(
    'sip_sorumluluk_merkezi',
    stripHtml(body.responsibilityCenter || detail?.sip_sorumluluk_merkezi || 'N01')
  );
  form.set('sip_sorumlu', sorumlu);
  return form;
}

const server = http.createServer(async (req, res) => {
  res.__req = req;
  currentRequest = req;
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'ORIGIN_NOT_ALLOWED' }));
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  try {
    const needsSession =
      req.url.startsWith('/api/porkod/') &&
      !req.url.startsWith('/api/porkod/status') &&
      !req.url.startsWith('/api/porkod/session');
    if (needsSession && !activeCookie) {
      return sendJson(res, 401, {
        ok: false,
        error: 'NO_COOKIE: Porkod oturumu tanımlı değil. CRM yerel modda çalışmaya devam eder.',
      });
    }

    if (req.url === '/api/porkod/status' && req.method === 'GET') {
      if (!activeCookie) {
        return sendJson(res, 200, { connected: false, reason: 'Porkod oturumu tanımlı değil (yerel mod)' });
      }
      try {
        await queryDataBox('CARI_L_LISTESI', [['bag_tipi', '99']], 1);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return sendJson(res, 200, {
          connected: false,
          reason: reason.includes('SESSION_EXPIRED') ? 'Porkod oturumu süresi dolmuş' : reason,
        });
      }
      return sendJson(res, 200, { connected: true, baseUrl: BASE_URL });
    }

    if (req.url.startsWith('/api/porkod/options') && req.method === 'GET') {
      const { searchParams } = new URL(req.url, 'http://localhost');
      const document = searchParams.get('document');
      const queries = {
        quote: {
          delivery: 'ERP_TEKLIF_A_VERILEN_TEKLIF_TESLIM_TURU_ARA',
          responsible: 'ERP_TEKLIF_A_VERILEN_TEKLIF_CARI_PERSONEL_ARA',
        },
        order: {
          delivery: 'ERP_SIPARIS_A_ALINAN_SIPARIS_TESLIM_TURU_ARA',
          responsible: 'ERP_SIPARIS_A_ALINAN_SIPARIS_CARI_PERSONEL_ARA',
        },
      };
      if (document !== 'quote' && document !== 'order') {
        return sendJson(res, 400, { ok: false, error: 'Belge türü quote veya order olmalıdır.' });
      }
      const [deliveryRows, responsibleRows] = await Promise.all([
        querySelect(queries[document].delivery, [], 100),
        querySelect(queries[document].responsible, [], 500),
      ]);
      const deliveryTypes = mapPorkodOptions(deliveryRows);
      const salesReps = mapPorkodOptions(responsibleRows);
      return sendJson(res, 200, { ok: true, deliveryTypes, salesReps });
    }

    if (req.url === '/api/porkod/session' && req.method === 'POST') {
      const raw = await readBody(req);
      const parsed = JSON.parse(raw || '{}');
      const normalized = normalizeCookieInput(parsed.cookie);
      if (!normalized) {
        return sendJson(res, 400, { ok: false, error: 'Geçerli cookie giriniz.' });
      }
      activeCookie = normalized;
      savePersistedCookie(normalized);
      return sendJson(res, 200, { ok: true });
    }

    // --- TWO-WAY WRITEBACK TO TUNCMATIK ELEK_TEST: QUOTE LINE SAVE ---
    if (req.url === '/api/porkod/quote/save-line' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      const {
        seri,
        sira,
        satirId = '0',
        sku,
        customerCode = '',
        lineType = 'Stok',
        quantity = 1,
        currency = 'TRY',
        exchangeRate = 1,
        unitPrice = 0,
        discount1 = 0,
        discount2 = 0,
        vatRate = 20,
      } = body;
      if (!sira || !sku) {
        return sendJson(res, 400, { ok: false, error: 'Eksik sira veya stok kodu.' });
      }
      const { token, firmaId } = await getFormMeta('/Erp/TeklifVerilen/Liste');
      const curCode = currencyToMikroCode(currency);
      const hareketTipi = lineType === 'Hizmet' ? '1' : lineType === 'Masraf' ? '2' : '0';
      const cari = customerCode || (await getQuoteDetail(seri, sira))?.tkl_cari || '';

      const form = new URLSearchParams();
      if (token) form.set('__RequestVerificationToken', token);
      form.set('firma_id', firmaId);
      form.set('tkl_satir_id', String(satirId || '0'));
      form.set('tkl_satir_evrakno_seri', String(seri || ''));
      form.set('tkl_satir_evrakno_sira', String(sira));
      form.set('tkl_satir_cari', String(cari));
      form.set('tkl_satir_hareket_tipi', hareketTipi);
      form.set(`tkl_satir_hareket_kodu${hareketTipi}`, String(sku));
      form.set('tkl_satir_miktar', formatNumberTR(quantity));
      form.set('tkl_satir_birim_no', '1');
      form.set('tkl_satir_birim_carpan', '1,00');
      form.set('tkl_satir_doviz_cinsi', curCode);
      form.set('tkl_satir_doviz_kuru', formatNumberTR(exchangeRate));
      form.set('tkl_satir_birim_fiyati', formatNumberTR(unitPrice));
      form.set('tkl_satir_iskonto_orani1', formatNumberTR(discount1));
      form.set('tkl_satir_iskonto_orani2', formatNumberTR(discount2));
      form.set('tkl_satir_vergi_no', '4');
      form.set('tkl_satir_vergi_oran', String(vatRate ?? 20));
      form.set('tkl_satir_fiyat_liste_no', '0');

      const parsed = await postPorkodForm(
        '/Erp/TeklifVerilen/SatirKaydet',
        form,
        '/Erp/TeklifVerilen/Liste'
      );
      const ok = parsed?.type === 0 || parsed?.success === true;
      let satirLines = [];
      if (ok && sira) {
        try {
          const lineRes = await queryDataBox(
            'ERP_TEKLIF_L_VERILEN_TEKLIF_SATIR_LISTESI',
            [
              ['tkl_evrakno_seri', String(seri || '')],
              ['tkl_evrakno_sira', String(sira)],
            ],
            100
          );
          satirLines = (lineRes.data || []).map((row) => ({
            satirId: String(row['_satir_id'] || ''),
            sku: stripHtml(row['Kod']),
            lineNo: String(row['_satir_no'] ?? ''),
          })).filter((line) => line.satirId);
        } catch {
          satirLines = [];
        }
      }
      return sendJson(res, ok ? 200 : 400, {
        ok,
        dbName,
        satirIds: satirLines.map((line) => line.satirId),
        satirLines,
        porkodResponse: parsed,
      });
    }

    // --- TWO-WAY WRITEBACK TO TUNCMATIK ELEK_TEST: QUOTE LINE DELETE ---
    if (req.url === '/api/porkod/quote/delete-line' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      const satirIds = Array.isArray(body.satirIds) ? body.satirIds : body.satirId ? [body.satirId] : [];
      if (satirIds.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'satirId gerekli.' });
      }
      const page = '/Erp/TeklifVerilen/Liste';
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/ErpTeklifVerilen/SatirSil',
        buildActionForm({ ids: satirIds }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }

    // --- TWO-WAY WRITEBACK: QUOTE HEADER CREATE / UPDATE ---
    if (req.url === '/api/porkod/quote/save-header' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.customerCode) {
        return sendJson(res, 400, { ok: false, error: 'customerCode gerekli.' });
      }
      const form = await buildQuoteHeaderForm(body);
      const parsed = await postPorkodForm('/Erp/TeklifVerilen/Kaydet', form);
      const ok = parsed?.type === 0 || parsed?.success === true;
      const data = parsed?.data || {};
      const seri = stripHtml(data.tkl_evrakno_seri || body.seri || 'TS');
      const sira = String(data.tkl_evrakno_sira ?? body.sira ?? '');
      const notesResponse = ok ? await saveCommercialNotes('quote', body, seri, sira) : null;
      return sendJson(res, ok ? 200 : 400, {
        ok,
        dbName,
        porkodResponse: parsed,
        notesResponse,
        seri,
        sira,
        porkodId: String(data.tkl_id || ''),
      });
    }

    // --- READ BACK PORKOD QUOTE LINE IDS (for auto-assigned line IDs) ---
    if (req.url.startsWith('/api/porkod/quote/lines') && req.method === 'GET') {
      const dbName = await assertTestDatabase();
      const url = new URL(req.url, `http://localhost:${PORT}`);
      const seri = url.searchParams.get('seri') || '';
      const sira = url.searchParams.get('sira') || '';
      if (!sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const lineRes = await queryDataBox(
        'ERP_TEKLIF_L_VERILEN_TEKLIF_SATIR_LISTESI',
        [
          ['tkl_evrakno_seri', seri],
          ['tkl_evrakno_sira', sira],
        ],
        100
      );
      const satirLines = (lineRes.data || []).map((row) => ({
        satirId: String(row['_satir_id'] || ''),
        sku: stripHtml(row['Kod']),
        lineNo: String(row['_satir_no'] ?? ''),
      })).filter((line) => line.satirId);
      return sendJson(res, 200, {
        ok: true,
        dbName,
        satirIds: satirLines.map((line) => line.satirId),
        satirLines,
      });
    }

    // --- TWO-WAY WRITEBACK: ORDER HEADER CREATE / UPDATE ---
    if (req.url === '/api/porkod/order/save-header' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.customerCode) {
        return sendJson(res, 400, { ok: false, error: 'customerCode gerekli.' });
      }
      const form = await buildOrderHeaderForm(body);
      const parsed = await postPorkodForm('/Erp/SiparisAlinan/Kaydet', form);
      const ok = parsed?.type === 0 || parsed?.success === true;
      const data = parsed?.data || {};
      const seri = stripHtml(data.sip_evrakno_seri || body.seri || '');
      const sira = String(data.sip_evrakno_sira ?? body.sira ?? '');
      const notesResponse = ok ? await saveCommercialNotes('order', body, seri, sira) : null;
      return sendJson(res, ok ? 200 : 400, {
        ok,
        dbName,
        porkodResponse: parsed,
        notesResponse,
        seri,
        sira,
        porkodId: String(data.sip_id || ''),
      });
    }

    // --- TWO-WAY WRITEBACK: ORDER LINE SAVE ---
    if (req.url === '/api/porkod/order/save-line' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      const {
        seri = '',
        sira,
        satirId = '0',
        sku,
        customerCode = '',
        orderType = 'Normal',
        lineType = 'Stok',
        quantity = 1,
        currency = 'TRY',
        exchangeRate = 1,
        unitPrice = 0,
        discount1 = 0,
        discount2 = 0,
        vatRate = 20,
        warehouseCode = '0',
        deliveryDate = '',
      } = body;
      if (!sira || !sku) {
        return sendJson(res, 400, { ok: false, error: 'Eksik sira veya stok kodu.' });
      }
      const { token, firmaId } = await getFormMeta('/Erp/SiparisAlinan/Liste');
      const hareketTipi = lineType === 'Hizmet' ? '1' : lineType === 'Masraf' ? '2' : '0';
      const detail = !customerCode ? await getOrderDetail(seri, sira) : null;
      const cari = customerCode || detail?.sip_cari || '';
      const form = new URLSearchParams();
      if (token) form.set('__RequestVerificationToken', token);
      form.set('firma_id', firmaId);
      form.set('sip_satir_evrakno_seri', String(seri));
      form.set('sip_satir_evrakno_sira', String(sira));
      form.set('sip_satir_id', String(satirId || '0'));
      form.set('sip_satir_cari', String(cari));
      form.set('sip_satir_cins', orderTypeToCode(orderType || detail?.sip_cins));
      form.set('sip_satir_hareket_tipi', hareketTipi);
      form.set(`sip_satir_hareket_kodu${hareketTipi}`, String(sku));
      form.set('sip_satir_miktar', formatNumberTR(quantity));
      form.set('sip_satir_birim_no', '1');
      form.set('sip_satir_birim_carpan', '1,00');
      form.set('sip_satir_doviz_cinsi', currencyToMikroCode(currency));
      form.set('sip_satir_doviz_kuru', formatNumberTR(exchangeRate));
      form.set('sip_satir_birim_fiyati', formatNumberTR(unitPrice));
      form.set('sip_satir_iskonto_orani1', formatNumberTR(discount1));
      form.set('sip_satir_iskonto_orani2', formatNumberTR(discount2));
      form.set('sip_satir_vergi_no', '4');
      form.set('sip_satir_vergi_oran', String(vatRate ?? 20));
      form.set('sip_satir_fiyat_liste_no', '0');
      form.set('sip_satir_durumu', '0');
      form.set('sip_satir_depo', String(warehouseCode || '0'));
      form.set('sip_satir_teslim_tarihi', formatDateTR(deliveryDate || new Date().toISOString()));
      const parsed = await postPorkodForm(
        '/Erp/SiparisAlinan/SatirKaydet',
        form,
        '/Erp/SiparisAlinan/Liste'
      );
      const ok = parsed?.type === 0 || parsed?.success === true;
      let satirLines = [];
      if (ok && sira) {
        try {
          const lineRes = await queryDataBox(
            'ERP_SIPARIS_L_ALINAN_SIPARIS_SATIR_LISTESI',
            [
              ['sip_evrakno_seri', String(seri || '')],
              ['sip_evrakno_sira', String(sira)],
            ],
            100
          );
          satirLines = (lineRes.data || []).map((row) => ({
            satirId: String(row['_satir_id'] || ''),
            sku: stripHtml(row['Kod']),
            lineNo: String(row['_satir_no'] ?? ''),
          })).filter((line) => line.satirId);
        } catch {
          satirLines = [];
        }
      }
      return sendJson(res, ok ? 200 : 400, {
        ok,
        dbName,
        satirIds: satirLines.map((line) => line.satirId),
        satirLines,
        porkodResponse: parsed,
      });
    }

    // --- READ BACK PORKOD ORDER LINE IDS ---
    if (req.url.startsWith('/api/porkod/order/lines') && req.method === 'GET') {
      const dbName = await assertTestDatabase();
      const url = new URL(req.url, `http://localhost:${PORT}`);
      const seri = url.searchParams.get('seri') || '';
      const sira = url.searchParams.get('sira') || '';
      if (!sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const lineRes = await queryDataBox(
        'ERP_SIPARIS_L_ALINAN_SIPARIS_SATIR_LISTESI',
        [
          ['sip_evrakno_seri', seri],
          ['sip_evrakno_sira', sira],
        ],
        100
      );
      const satirLines = (lineRes.data || []).map((row) => ({
        satirId: String(row['_satir_id'] || ''),
        sku: stripHtml(row['Kod']),
        lineNo: String(row['_satir_no'] ?? ''),
      })).filter((line) => line.satirId);
      return sendJson(res, 200, {
        ok: true,
        dbName,
        satirIds: satirLines.map((line) => line.satirId),
        satirLines,
      });
    }

    // --- TWO-WAY WRITEBACK: OPPORTUNITY CREATE / UPDATE ---
    if (req.url === '/api/porkod/opportunity/save' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.title || !body.customerCode) {
        return sendJson(res, 400, { ok: false, error: 'title ve customerCode gerekli.' });
      }
      const resolvedCustomerCode = await resolvePorkodCustomerCode(body.customerCode);
      const page = '/Firsat/Liste';
      const [{ token }, addrRows, yetkiliRows, personelRows, degerRows, grupRows] = await Promise.all([
        getFormMeta(page),
        querySelect('FIRSAT_A_CARI_ADRES_ARA', [['cari_kod', resolvedCustomerCode]], 10).catch(() => []),
        querySelect('FIRSAT_A_CARI_YETKILI_ARA', [['cari_kod', resolvedCustomerCode]], 10).catch(() => []),
        querySelect('FIRSAT_A_CARI_PERSONEL_ARA', [], 500).catch(() => []),
        querySelect('FIRSAT_A_DEGER', [], 20).catch(() => []),
        querySelect('FIRSAT_A_GRUP', [], 50).catch(() => []),
      ]);

      const resolvedAddrNo =
        stripHtml(body.addressNo || '') ||
        (addrRows[0]?.No !== undefined ? String(addrRows[0].No) : '') ||
        '1';

      const resolvedYetkili =
        stripHtml(body.contactCode || '') ||
        (yetkiliRows[0]?.Kod ? String(yetkiliRows[0].Kod) : '') ||
        (await resolveCariYetkili(resolvedCustomerCode, 'FIRSAT_A_CARI_YETKILI_ARA'));

      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const matchedPersonel = personelRows.find(
        (p) => norm(p.Kod) === norm(body.salesRepCode) || norm(p['Adı']) === norm(body.ownerName)
      );
      const resolvedSorumlu = matchedPersonel?.Kod
        ? String(matchedPersonel.Kod)
        : personelRows[0]?.Kod
          ? String(personelRows[0].Kod)
          : '';

      const matchedDeger = degerRows.find((d) => norm(d._adi).includes(norm(body.valueRange).replace('.', '')));
      const resolvedDeger = matchedDeger?._id ? String(matchedDeger._id) : '2';

      const matchedGrup = grupRows.find((g) => norm(g._adi) === norm(body.sectorGroup));
      const resolvedGrup = matchedGrup?._id ? String(matchedGrup._id) : '1';

      const kaynakSrc = norm(body.source);
      const resolvedKaynak = kaynakSrc.includes('web') || kaynakSrc.includes('portal')
        ? '6'
        : kaynakSrc.includes('telefon')
          ? '12'
          : kaynakSrc.includes('fuar')
            ? '14'
            : kaynakSrc.includes('mevcut')
              ? '15'
              : kaynakSrc.includes('partner')
                ? '16'
                : kaynakSrc.includes('ihale')
                  ? '17'
                  : kaynakSrc.includes('referans')
                    ? '8'
                    : kaynakSrc.includes('sosyal')
                      ? '2'
                      : '13'; // Saha Ziyareti

      const durumSrc = norm(body.status);
      const resolvedDurum = durumSrc.includes('kazan') ? '2' : durumSrc.includes('kayb') ? '3' : '0';

      const today = (body.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const form = new URLSearchParams();
      form.set('__RequestVerificationToken', token);
      form.set('rf_id', String(body.porkodId || '0'));
      form.set('rf_kod', String(body.code || ''));
      form.set('rf_cari', resolvedCustomerCode);
      form.set('rf_cari_adres', resolvedAddrNo);
      form.set('rf_cari_yetkili', resolvedYetkili);
      form.set('rf_kaynak', resolvedKaynak);
      form.set('rf_baglanti', String(body.connectionId || '0'));
      form.set('rf_deger', resolvedDeger);
      form.set('rf_grup', resolvedGrup);
      form.set('rf_proje', String(body.projectCode || body.code || 'GENEL'));
      form.set('rf_sorumluluk_merkezi', String(body.responsibilityCenter || 'N01'));
      form.set('rf_baslangic_tarihi', today);
      form.set('rf_gecerlilik_tarihi', today);
      form.set('rf_olusturma_tarihi', today);
      form.set('rf_olusturan_kullanici_adi', String(body.ownerName || ''));
      form.set('rf_sorumlu', resolvedSorumlu);
      form.set('rf_durum', resolvedDurum);
      form.set('rf_durum_kaybetme_nedeni', '');
      form.set('rf_durum_bekleme_nedeni', '');
      form.set('rf_baslik', String(body.title || ''));
      form.set('rf_aciklama', String(body.notes || ''));

      const parsed = await postPorkodForm('/Firsat/Kaydet', form, page);
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, {
        dbName,
        ...result,
        porkodId: parsed?.data?.rf_id || parsed?.rf_id || body.porkodId,
      });
    }

    // --- PORKOD COMMERCIAL ACTIONS: QUOTE ---
    if (req.url === '/api/porkod/quote/cancel' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/TeklifVerilen/Liste';
      const { token } = await getFormMeta(page);
      // Porkod requires a closing reason on the header before the cancel action.
      const headerSave = await postPorkodForm(
        '/Erp/TeklifVerilen/Kaydet',
        await buildQuoteHeaderForm({ ...body, status: 'İptal Edildi' }),
        page
      );
      const headerResult = actionResult(headerSave);
      if (!headerResult.ok) {
        return sendJson(res, 400, { dbName, ...headerResult });
      }
      const parsed = await postPorkodForm(
        '/ErpTeklifVerilen/TeklifIptalEt',
        buildActionForm({ seri_no: body.seri || 'TS', sira_no: body.sira }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/quote/approve' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const detail = await getQuoteDetail(body.seri, body.sira);
      if (!detail) {
        return sendJson(res, 404, { ok: false, error: 'Onaylanacak Porkod teklifi bulunamadı.' });
      }
      const parsed = await postPorkodForm(
        '/Erp/TeklifVerilen/Kaydet',
        await buildQuoteHeaderForm({
          ...body,
          seri: body.seri || detail.tkl_evrakno_seri || 'TS',
          sira: body.sira,
          customerCode: body.customerCode || detail.tkl_cari,
          status: 'Onaylandı',
        }),
        '/Erp/TeklifVerilen/Liste'
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/quote/convert-to-order' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = `/ErpTeklifVerilen/TeklifSevkSiparis?seri_no=${encodeURIComponent(body.seri || '')}&sira_no=${encodeURIComponent(body.sira)}&doviz_cinsi=${encodeURIComponent(body.dovizCinsi ?? 0)}`;
      const { token } = await getFormMeta(page);
      const detail = await getQuoteDetail(body.seri, body.sira);
      if (detail && !detail.tkl_kilitli) {
        await postPorkodForm(
          '/ErpEvrakOnayGeriAlmaNedenleri/EvrakBitir',
          new URLSearchParams({
            evrak_tip: '1',
            evrak_cins: '0',
            seri_no: String(body.seri || detail.tkl_evrakno_seri || 'TS'),
            sira_no: String(body.sira),
          }),
          '/Erp/TeklifVerilen/Liste'
        ).catch(() => {});
      }
      const parsed = await postPorkodForm(
        '/Erp/TeklifVerilen/TeklifOnayla',
        buildActionForm(
          {
            tkl_sevk_sip_evrakno_seri: body.seri || detail?.tkl_evrakno_seri || 'TS',
            tkl_sevk_sip_evrakno_sira: body.sira,
            tkl_sevk_doviz_cinsi: body.dovizCinsi ?? detail?.tkl_doviz_cinsi ?? 0,
            tkl_sevk_sip_cins: body.orderTypeCode ?? 0,
            btn_teklif_sevk_siparis_detay_kaydet: 'Kaydet',
          },
          token
        ),
        page
      );
      const result = actionResult(parsed);
      if (result.ok && (!result.newSeri || !result.newSira)) {
        const d = parsed?.data || {};
        result.newSeri = String(d.sip_evrakno_seri || d.seri_no || d.evrakno_seri || result.newSeri || body.seri || 'TS');
        result.newSira = String(d.sip_evrakno_sira || d.sira_no || d.evrakno_sira || result.newSira || '');
      }
      if (result.ok && !result.newSira) {
        const found = await queryDataBox(
          'ERP_SIPARIS_L_ALINAN_SIPARIS_LISTESI',
          [
            ['baslangic_tarihi', '01.01.2020'],
            ['bitis_tarihi', '31.12.2030'],
            ['seri_no', ''],
            ['sira_no', ''],
            ['teklif_seri_no', String(body.seri || detail?.tkl_evrakno_seri || '')],
            ['teklif_sira_no', String(body.sira)],
            ['belge_no', ''],
            ['cari_kodu', null],
            ['proje_kodu', null],
            ['srmmerkezi_kodu', null],
            ['sorumlu_kodu', null],
            ['cins', ''],
            ['durum', '0'],
            ['sonuc', ''],
            ['onayci_kontrolu', null],
          ],
          5
        ).catch(() => ({ data: [] }));
        const ordRow = found?.data?.[0];
        if (ordRow) {
          result.newSeri = stripHtml(ordRow['Seri No'] || ordRow['_seri_no'] || result.newSeri || 'TS');
          result.newSira = stripHtml(ordRow['Sıra No'] || ordRow['_sira_no'] || '');
        }
      }
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }

    if (req.url === '/api/porkod/quote/delete' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/TeklifVerilen/Liste';
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/Erp/TeklifVerilen/Sil',
        buildActionForm({ seri_no: body.seri || 'TS', sira_no: body.sira }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/quote/revise' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/TeklifVerilen/Liste';
      const { token } = await getFormMeta(page);
      let kapatmaNedeni = body.kapatmaNedeni;
      if (!kapatmaNedeni) {
        const nedenler = await querySelect('ERP_TEKLIF_A_TEKLIF_KAPATMA_NEDENLERI_ARA', [], 10);
        kapatmaNedeni = nedenler[0]?.['Kapatma Kodu'] || 'K05';
      }
      const parsed = await postPorkodForm(
        '/Erp/TeklifVerilen/TeklifKopyalaRevizeEt',
        buildActionForm(
          {
            seri_no: body.seri || 'TS',
            sira_no: body.sira,
            ana_seri_no: body.anaSeri || body.seri || 'TS',
            ana_sira_no: body.anaSira || body.sira,
            tip: body.tip ?? 0,
            kapatma_nedeni: kapatmaNedeni,
          },
          token
        ),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/quote/rollback' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = `/ErpEvrakOnayGeriAlmaNedenleri/EvrakOnayGeriAlmaNedenleri?evrak_tip=1&evrak_cins=0&seri_no=${encodeURIComponent(body.seri || '')}&sira_no=${encodeURIComponent(body.sira)}`;
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/ErpEvrakOnayGeriAlmaNedenleri/EvrakGeriAl',
        buildActionForm(
          {
            evrk_serino: body.seri || 'TS',
            evrk_sirano: body.sira,
            evrk_tip: 1,
            evrk_cins: 0,
            evrk_geri_alma_neden: body.reason || 'CRM üzerinden onay geri alma',
          },
          token
        ),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    // --- PORKOD COMMERCIAL ACTIONS: ORDER ---
    if (req.url === '/api/porkod/order/cancel' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/SiparisAlinan/Liste';
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/ErpSiparisAlinan/SiparisIptalEt',
        buildActionForm({ seri_no: body.seri || '', sira_no: body.sira, cins: body.orderTypeCode ?? 0 }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/order/approve' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/SiparisAlinan/Liste';
      const { token } = await getFormMeta(page);
      const detail = await getOrderDetail(body.seri, body.sira);
      const parsed = await postPorkodForm(
        '/Erp/SiparisAlinan/SiparisOnayla',
        buildActionForm(
          {
            seri_no: body.seri || '',
            sira_no: body.sira,
            cins: body.orderTypeCode ?? detail?.sip_cins ?? 0,
            doviz_cinsi: body.dovizCinsi ?? detail?.sip_doviz_cinsi ?? 0,
          },
          token
        ),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/order/delete' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = '/Erp/SiparisAlinan/Liste';
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/ErpSiparisAlinan/Sil',
        buildActionForm({ seri_no: body.seri || '', sira_no: body.sira, cins: body.orderTypeCode ?? 0 }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/order/rollback' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.sira) return sendJson(res, 400, { ok: false, error: 'sira gerekli.' });
      const page = `/ErpEvrakOnayGeriAlmaNedenleri/EvrakOnayGeriAlmaNedenleri?evrak_tip=2&evrak_cins=${encodeURIComponent(body.orderTypeCode ?? 0)}&seri_no=${encodeURIComponent(body.seri || '')}&sira_no=${encodeURIComponent(body.sira)}`;
      const { token } = await getFormMeta(page);
      const parsed = await postPorkodForm(
        '/ErpEvrakOnayGeriAlmaNedenleri/EvrakGeriAl',
        buildActionForm(
          {
            evrk_serino: body.seri || '',
            evrk_sirano: body.sira,
            evrk_tip: 2,
            evrk_cins: body.orderTypeCode ?? 0,
            evrk_geri_alma_neden: body.reason || 'CRM üzerinden onay geri alma',
          },
          token
        ),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    if (req.url === '/api/porkod/order/delete-line' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      const satirIds = Array.isArray(body.satirIds) ? body.satirIds : body.satirId ? [body.satirId] : [];
      if (satirIds.length === 0) return sendJson(res, 400, { ok: false, error: 'satirId gerekli.' });
      const page = '/Erp/SiparisAlinan/Liste';
      const { token } = await getFormMeta(page);
      const cins = body.orderTypeCode ?? 0;
      const parsed = await postPorkodForm(
        '/ErpSiparisAlinan/SatirSil',
        buildActionForm({ ids: satirIds, cins: satirIds.map(() => cins) }, token),
        page
      );
      const result = actionResult(parsed);
      return sendJson(res, result.ok ? 200 : 400, { dbName, ...result });
    }


    // --- ON-DEMAND PORKOD FILTERED SEARCH (triggered ONLY when clicking "Ara") ---
    if (req.url === '/api/porkod/search' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const entity = String(body.entity || '');
      const f = body.filters || {};
      const limit = Math.min(150, Math.max(10, Number(body.limit) || 150));
      const offset = Math.max(0, Number(body.offset) || 0);
      const searchText = String(f.search || '').trim();

      const trDateOr = (val, fallback) => {
        if (!val) return fallback;
        return formatDateTR(val);
      };

      if (entity === 'quotes') {
        const durumParam =
          f.status === 'Onaylandı' || f.status === 'Siparişe Çevrildi'
            ? '1'
            : f.status === 'İptal Edildi'
              ? '2'
              : f.status === 'Hazırlanıyor' || f.status === 'Onay Bekliyor'
                ? '0'
                : '';
        const quoteRes = await queryDataBox(
          'ERP_TEKLIF_L_VERILEN_TEKLIF_LISTESI',
          [
            ['baslangic_tarihi', trDateOr(f.startDate, '01.01.1900')],
            ['bitis_tarihi', trDateOr(f.endDate, '31.12.2099')],
            ['seri_no', String(f.seri || '').trim()],
            ['sira_no', String(f.sira || '').trim()],
            ['belge_no', String(f.belgeNo || '').trim()],
            ['cari_kodu', f.customerCode ? String(f.customerCode).trim() : null],
            ['proje_kodu', f.projectCode ? String(f.projectCode).trim() : null],
            ['srmmerkezi_kodu', f.responsibilityCenter ? String(f.responsibilityCenter).trim() : null],
            ['sorumlu_kodu', f.salesRepCode ? String(f.salesRepCode).trim() : null],
            ['durum', durumParam],
            ['sonuc', ''],
            ['onayci_kontrolu', null],
          ],
          limit,
          searchText,
          offset
        );
        const customersMap = new Map();
        const productsMap = new Map();
        const items = await mapQuotesWithRealLines(quoteRes.data || [], customersMap, productsMap);
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: quoteRes.iTotalRecords ?? items.length,
          nextOffset: offset + (quoteRes.data || []).length,
          items,
          customers: Array.from(customersMap.values()),
          products: Array.from(productsMap.values()),
        });
      }

      if (entity === 'orders') {
        const cinsParam =
          f.orderType === 'Normal'
            ? '0'
            : f.orderType === 'Konsinye'
              ? '1'
              : f.orderType === 'İhracat'
                ? '3'
                : '';
        const durumParam =
          f.status === 'Onaylandı'
            ? '1'
            : f.status === 'İptal Edildi'
              ? '2'
              : f.status === 'Hazırlanıyor' || f.status === 'Onay Bekliyor'
                ? '0'
                : '';
        const orderRes = await queryDataBox(
          'ERP_SIPARIS_L_ALINAN_SIPARIS_LISTESI',
          [
            ['baslangic_tarihi', trDateOr(f.startDate, '01.01.1900')],
            ['bitis_tarihi', trDateOr(f.endDate, '31.12.2099')],
            ['seri_no', String(f.seri || '').trim()],
            ['sira_no', String(f.sira || '').trim()],
            ['teklif_seri_no', String(f.quoteSeri || '').trim()],
            ['teklif_sira_no', String(f.quoteSira || '').trim()],
            ['belge_no', String(f.belgeNo || '').trim()],
            ['cari_kodu', f.customerCode ? String(f.customerCode).trim() : null],
            ['proje_kodu', f.projectCode ? String(f.projectCode).trim() : null],
            ['srmmerkezi_kodu', f.responsibilityCenter ? String(f.responsibilityCenter).trim() : null],
            ['sorumlu_kodu', f.salesRepCode ? String(f.salesRepCode).trim() : null],
            ['cins', cinsParam],
            ['durum', durumParam],
            ['sonuc', ''],
            ['onayci_kontrolu', null],
          ],
          limit,
          searchText,
          offset
        );
        const customersMap = new Map();
        const productsMap = new Map();
        const items = await mapOrdersWithRealLines(orderRes.data || [], customersMap, productsMap);
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: orderRes.iTotalRecords ?? items.length,
          nextOffset: offset + (orderRes.data || []).length,
          items,
          customers: Array.from(customersMap.values()),
          products: Array.from(productsMap.values()),
        });
      }

      if (entity === 'customers') {
        const bagTipi = f.connectionType === 'Müşteri' ? '0' : f.connectionType === 'Satıcı' ? '1' : '99';
        const s = searchText || String(f.code || f.name || f.taxNumber || '').trim();
        const custRes = await queryDataBox('CARI_L_LISTESI', [['bag_tipi', bagTipi]], Math.min(limit, 100), s, offset);
        const items = mapCustomers(custRes.data || []);
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: custRes.iTotalRecords ?? items.length,
          nextOffset: offset + (custRes.data || []).length,
          items,
        });
      }

      if (entity === 'addresses') {
        const cariKod = String(f.customerCode || '').trim();
        if (!cariKod) {
          return sendJson(res, 200, { ok: true, entity, totalInDb: 0, items: [] });
        }
        const addrRes = await queryDataBox('CARI_ADRES_L_LISTESI', [['cari_kod', cariKod]], 50, searchText);
        const items = (addrRes.data || []).map((row, idx) => ({
          id: `pk-addr-${cariKod}-${row['_no'] || idx}`,
          customerCode: cariKod,
          addressNo: String(row['_no'] ?? idx + 1),
          label: stripHtml(row['Adres Adı'] || row['Adı'] || `Adres #${row['_no'] || idx + 1}`),
          city: stripHtml(row['İl'] || row['Şehir'] || ''),
          district: stripHtml(row['İlçe'] || ''),
          fullAddress: stripHtml(row['Adres'] || row['Cadde'] || row['Mahalle'] || ''),
          contactName: stripHtml(row['Yetkili'] || ''),
          contactPhone: stripHtml(row['Telefon'] || row['Tel'] || ''),
        }));
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: addrRes.iTotalRecords ?? items.length,
          nextOffset: (addrRes.data || []).length,
          items,
        });
      }

      if (entity === 'products') {
        const s = searchText || String(f.sku || f.name || '').trim();
        const prodRes = await queryDataBox('STOK_L_LISTESI', [['resim_durum', '']], Math.min(limit, 150), s, offset);
        const items = mapProducts(prodRes.data || []);
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: prodRes.iTotalRecords ?? items.length,
          nextOffset: offset + (prodRes.data || []).length,
          items,
        });
      }

      if (entity === 'startups') {
        const tsRes = await queryDataBox(
          'TS_ISEMRI_L_LISTESI',
          [
            ['ser_takip_no', String(f.trackingNo || '').trim()],
            ['ser_chz_seri_no', String(f.serialNo || '').trim()],
            ['ser_chz_durum', '0'],
            ['ser_musteri_kod', f.customerCode ? String(f.customerCode).trim() : null],
            ['ser_urun_kod', f.sku ? String(f.sku).trim() : null],
            ['servis_tip_id', '99'],
            ['servis_hareketi', '99'],
            ['ser_cari_bolge', null],
            ['ser_servis_bolge', null],
            ['ser_chz_tes_al_tarihi', trDateOr(f.startDate, '01.01.1900')],
            ['ser_chz_tes_et_tarihi', trDateOr(f.endDate, '31.12.2099')],
            ['ser_chz_depo_no', null],
            ['ser_sorumlu', f.engineerName ? String(f.engineerName).trim() : null],
          ],
          Math.min(limit, 50),
          searchText,
          offset
        );
        const customersMap = new Map();
        const items = mapStartups(tsRes.data || [], customersMap);
        return sendJson(res, 200, {
          ok: true,
          entity,
          totalInDb: tsRes.iTotalRecords ?? items.length,
          nextOffset: offset + (tsRes.data || []).length,
          items,
          customers: Array.from(customersMap.values()),
        });
      }

      return sendJson(res, 400, { ok: false, error: `Bilinmeyen arama türü: ${entity}` });
    }

    if (req.url === '/api/porkod/sync' && req.method === 'POST') {
      const syncYear = new Date().getFullYear();
      const yearStart = `01.01.${syncYear}`;
      const yearEnd = `31.12.${syncYear}`;
      const [custRes, prodRes, quoteRes, orderRes, tsRes, oppRes] = await Promise.all([
        queryDataBox('CARI_L_LISTESI', [['bag_tipi', '99']], 80),
        queryDataBox('STOK_L_LISTESI', [['resim_durum', '']], 1000),
        queryDataBox(
          'ERP_TEKLIF_L_VERILEN_TEKLIF_LISTESI',
          [
            ['baslangic_tarihi', yearStart],
            ['bitis_tarihi', yearEnd],
            ['seri_no', ''],
            ['sira_no', ''],
            ['belge_no', ''],
            ['cari_kodu', null],
            ['proje_kodu', null],
            ['srmmerkezi_kodu', null],
            ['sorumlu_kodu', null],
            ['durum', '0'],
            ['sonuc', ''],
            ['onayci_kontrolu', null],
          ],
          15
        ),
        queryDataBox(
          'ERP_SIPARIS_L_ALINAN_SIPARIS_LISTESI',
          [
            ['baslangic_tarihi', yearStart],
            ['bitis_tarihi', yearEnd],
            ['seri_no', ''],
            ['sira_no', ''],
            ['teklif_seri_no', ''],
            ['teklif_sira_no', ''],
            ['belge_no', ''],
            ['cari_kodu', null],
            ['proje_kodu', null],
            ['srmmerkezi_kodu', null],
            ['sorumlu_kodu', null],
            ['cins', ''],
            ['durum', '0'],
            ['sonuc', ''],
            ['onayci_kontrolu', null],
          ],
          15
        ),
        queryDataBox(
          'TS_ISEMRI_L_LISTESI',
          [
            ['ser_takip_no', ''],
            ['ser_chz_seri_no', ''],
            ['ser_chz_durum', '0'],
            ['ser_musteri_kod', null],
            ['ser_urun_kod', null],
            ['servis_tip_id', '99'],
            ['servis_hareketi', '99'],
            ['ser_cari_bolge', null],
            ['ser_servis_bolge', null],
            ['ser_chz_tes_al_tarihi', yearStart],
            ['ser_chz_tes_et_tarihi', `31.12.${syncYear + 1}`],
            ['ser_chz_depo_no', null],
            ['ser_sorumlu', null],
          ],
          25
        ),
        queryDataBox(
          'FIRSAT_L_LISTESI',
          [
            ['rf_kod', null],
            ['rf_kaynak', '0'],
            ['rf_baglanti', '0'],
            ['rf_deger', null],
            ['rf_grup', null],
            ['rf_olusturan_kullanici', ''],
            ['rf_sorumlu', ''],
            ['rf_cari', null],
            ['rf_proje', null],
            ['rf_durum', '99'],
            ['rf_olusturma_tarihi_baslangic', yearStart],
            ['rf_olusturma_tarihi_bitis', yearEnd],
          ],
          50
        ).catch(() => ({ data: [] })),
      ]);

      const customersMap = new Map();
      for (const c of mapCustomers(custRes.data || [])) {
        customersMap.set(c.code, c);
      }

      const productsMap = new Map();
      for (const p of mapProducts(prodRes.data || [])) {
        productsMap.set(p.sku, p);
      }

      const [quotes, orders, opportunities] = await Promise.all([
        mapQuotesWithRealLines(quoteRes.data || [], customersMap, productsMap),
        mapOrdersWithRealLines(orderRes.data || [], customersMap, productsMap),
        mapOpportunities((oppRes && oppRes.data) || [], customersMap),
      ]);
      const startups = mapStartups(tsRes.data || [], customersMap);

      const customers = Array.from(customersMap.values());
      const products = Array.from(productsMap.values());

      return sendJson(res, 200, {
        ok: true,
        counts: {
          customers: customers.length,
          totalCustomersInDb: custRes.iTotalRecords ?? customers.length,
          products: products.length,
          totalProductsInDb: prodRes.iTotalRecords ?? products.length,
          opportunities: opportunities.length,
          quotes: quotes.length,
          orders: orders.length,
          startups: startups.length,
        },
        data: { customers, products, opportunities, quotes, orders, startups },
      });
    }

    // --- TWO-WAY WRITEBACK: CUSTOMER SAVE TO PORKOD ---
    if (req.url === '/api/porkod/customer/save' && req.method === 'POST') {
      const dbName = await assertTestDatabase();
      const body = JSON.parse((await readBody(req)) || '{}');
      const {
        code,
        name,
        taxNumber,
        taxOffice,
        sector,
        phone,
        email,
        billingAddress,
        salesRepCode,
        connectionType = 'Müşteri',
        customerGroup = 'KURUMSAL',
      } = body;
      if (!code || !name) {
        return sendJson(res, 400, { ok: false, error: 'code ve name gerekli.' });
      }
      const { token, firmaId } = await getFormMeta('/Erp/Cari/Kartlar');
      const form = new URLSearchParams();
      if (token) form.set('__RequestVerificationToken', token);
      form.set('firma_id', firmaId);
      form.set('cari_kod', code);
      form.set('cari_unvan', name);
      form.set('cari_vkn_tckn', taxNumber || '');
      form.set('cari_vergi_dairesi', taxOffice || '');
      form.set('cari_sektor', sector || '');
      form.set('cari_telefon', phone || '');
      form.set('cari_mail', email || '');
      form.set('cari_fatura_adresi', billingAddress || '');
      form.set('cari_temsilci_kodu', salesRepCode || '');
      form.set('cari_baglanti_tipi', connectionType);
      form.set('cari_grup', customerGroup);
      form.set('cari_aktif_pasif', 'A');
      const parsed = await postPorkodForm('/Erp/Cari/KartKaydet', form, '/Erp/Cari/Kartlar');
      const ok = parsed?.type === 0 || parsed?.success === true;
      return sendJson(res, ok ? 200 : 400, {
        ok,
        dbName,
        code,
        name,
        porkodResponse: parsed,
      });
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      message === 'PAYLOAD_TOO_LARGE'
        ? 413
        : err instanceof SyntaxError
          ? 400
          : message.includes('SESSION_EXPIRED')
            ? 401
            : err?.name === 'TimeoutError' || err?.name === 'AbortError'
              ? 504
              : 500;
    sendJson(res, status, {
      ok: false,
      error: err?.name === 'TimeoutError' ? 'UPSTREAM_TIMEOUT: Porkod zamanında yanıt vermedi.' : message,
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Tunçmatik Porkod Test DB Bridge listening on http://${HOST}:${PORT}`);
});
