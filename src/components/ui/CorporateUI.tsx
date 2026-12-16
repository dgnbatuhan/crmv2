import React from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { FieldAccess } from '../../types/crm';

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, string> = {
    // Prep
    Planlandı: 'bg-slate-100 text-slate-700 border-slate-200',
    Hazırlanıyor: 'bg-blue-50 text-blue-700 border-blue-200',
    'Kalite Kontrolde': 'bg-amber-50 text-amber-700 border-amber-200',
    'Sevke Hazır': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    // Shipment
    'Sevk Bekliyor': 'bg-slate-100 text-slate-700 border-slate-200',
    Yolda: 'bg-blue-50 text-blue-700 border-blue-200',
    'Teslim Edildi': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    // Startup
    Sahada: 'bg-amber-50 text-amber-700 border-amber-200',
    Tamamlandı: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    // Quote / Order
    Taslak: 'bg-slate-100 text-slate-700 border-slate-200',
    'Onay Bekliyor': 'bg-amber-50 text-amber-700 border-amber-200',
    Gönderildi: 'bg-blue-50 text-blue-700 border-blue-200',
    Onaylandı: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Siparişe Çevrildi': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'Kısmi Sevk Edildi': 'bg-amber-50 text-amber-700 border-amber-200',
    'Sevk Edildi': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'İptal Edildi': 'bg-red-50 text-red-700 border-red-200',
    Faturalandı: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    // Invoice
    'Kısmi Ödendi': 'bg-amber-50 text-amber-700 border-amber-200',
    Ödendi: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  const cls = map[status] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border ${cls}`}
    >
      {status}
    </span>
  );
};

/**
 * Strict Zero-Leakage Field Guard:
 * When access === 'hidden', renders NOTHING (null) so unauthorized users
 * never see lock badges or learn that hidden financial/restricted fields exist.
 */
export const RestrictedValue: React.FC<{
  access: FieldAccess;
  children: React.ReactNode;
  compact?: boolean;
}> = ({ access, children }) => {
  if (access === 'hidden') {
    return null;
  }
  return <>{children}</>;
};

export const AccessDeniedBanner: React.FC<{ moduleName: string }> = ({ moduleName }) => (
  <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-xl mx-auto mt-12 shadow-xs">
    <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 border border-red-100">
      <ShieldAlert className="w-6 h-6" />
    </div>
    <h2 className="text-lg font-semibold text-slate-900 mb-1">
      Erişim Yetkisi Bulunmuyor
    </h2>
    <p className="text-sm text-slate-600">
      Mevcut rolünüz <strong>{moduleName}</strong> modülünü görüntüleme yetkisine sahip
      değildir. Üst çubuktan farklı bir kullanıcıya geçiş yapabilir veya{' '}
      <strong>Organizasyon & Yetki Yönetimi</strong> ekranından rol izinlerini
      güncelleyebilirsiniz.
    </p>
  </div>
);

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="mb-5 flex min-h-[68px] flex-col justify-center gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
    <div className="min-w-0">
      <h1 className="text-xl font-bold tracking-tight text-[#0B1F3A] sm:text-2xl">{title}</h1>
      {subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">{subtitle}</p>}
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

const modalStack: symbol[] = [];

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-2xl', children }) => {
  const modalIdRef = React.useRef<symbol>(Symbol('modal'));
  const onCloseRef = React.useRef(onClose);

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    if (!open) return;
    const id = modalIdRef.current;
    modalStack.push(id);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === id) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      const idx = modalStack.lastIndexOf(id);
      if (idx >= 0) modalStack.splice(idx, 1);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
    >
      <div
        className={`bg-white rounded-lg shadow-xl border border-slate-200 w-full ${maxWidth} max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
