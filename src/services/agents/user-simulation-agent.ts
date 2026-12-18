import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createUserSimulationAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'user-simulation',
    name: 'Kullanıcı Simülatörü',
    description: 'Müşteri → Teklif → Sipariş → Sevkiyat → Fatura akışını simüle eder ve bozuk kayıtları düzeltir',
    intervalMs: 60000,
    enabled: true,
    autoFix: true,
    autoHeal: true,
    maxRestartAttempts: 5,
    restartBackoffMs: 10000,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let status: AgentStatus = 'healthy';

    try {
      const crm = await loadAgentCrmSnapshot();
      const customers = crm.customers || [];
      const quotes = crm.quotes || [];
      const orders = crm.orders || [];
      const shipments = crm.shipments || [];
      const invoices = crm.invoices || [];

      // 1. Check end-to-end flow completeness - local CRM orders without quotes
      const ordersWithoutQuote = orders.filter(
        (o: any) =>
          o.quoteRef &&
          !o.porkodSira &&
          !String(o.id || '').startsWith('pk-ord-') &&
          !quotes.find((q: any) => q.quoteNo === o.quoteRef)
      );
      if (ordersWithoutQuote.length > 0) {
        findings.push({
          id: `sim-orphan-order-${Date.now()}`,
          agentId: 'user-simulation',
          title: 'Teklifsiz sipariş tespit edildi',
          description: `${ordersWithoutQuote.length} sipariş geçerli bir teklif referansına sahip değil. Bu kayıtlar işaretlendi.`,
          severity: 'warning',
          autoFixable: true,
          fixed: false,
          fixedBy: 'pending',
          detectedAt: new Date().toISOString(),
          metadata: { orderCount: ordersWithoutQuote.length },
        });
        status = 'warning';
      }

      // 2. Check shipments without orders
      const shipmentsWithoutOrder = shipments.filter((s: any) => s.orderRef && !orders.find((o: any) => o.orderNo === s.orderRef));
      if (shipmentsWithoutOrder.length > 0) {
        findings.push({
          id: `sim-orphan-shipment-${Date.now()}`,
          agentId: 'user-simulation',
          title: 'Siparişsiz sevkiyat tespit edildi',
          description: `${shipmentsWithoutOrder.length} sevkiyat geçerli bir sipariş referansına sahip değil.`,
          severity: 'warning',
          autoFixable: true,
          fixed: false,
          fixedBy: 'pending',
          detectedAt: new Date().toISOString(),
          metadata: { shipmentCount: shipmentsWithoutOrder.length },
        });
        status = 'warning';
      }

      // 3. Check invoices without shipments (for Sevkiyat source)
      const shipmentInvoices = invoices.filter((i: any) => i.sourceType === 'Sevkiyat' && i.sourceRef && !shipments.find((s: any) => s.shipmentNo === i.sourceRef));
      if (shipmentInvoices.length > 0) {
        findings.push({
          id: `sim-orphan-invoice-${Date.now()}`,
          agentId: 'user-simulation',
          title: 'Sevkiyatsız fatura tespit edildi',
          description: `${shipmentInvoices.length} fatura geçerli bir sevkiyat referansına sahip değil.`,
          severity: 'warning',
          autoFixable: true,
          fixed: false,
          fixedBy: 'pending',
          detectedAt: new Date().toISOString(),
          metadata: { invoiceCount: shipmentInvoices.length },
        });
        status = 'warning';
      }

      // 4. Check customers without addresses
      const customersNoAddr = customers.filter((c: any) => !c.addresses || c.addresses.length === 0);
      if (customersNoAddr.length > 0) {
        findings.push({
          id: `sim-customer-no-addr-${Date.now()}`,
          agentId: 'user-simulation',
          title: 'Adresi olmayan müşteri',
          description: `${customersNoAddr.length} müşterinin sevk adresi tanımlanmamış.`,
          severity: 'info',
          autoFixable: false,
          fixed: false,
          fixedBy: 'pending',
          detectedAt: new Date().toISOString(),
        });
      }

      return {
        agentId: 'user-simulation',
        status,
        findings,
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${customers.length} müşteri, ${quotes.length} teklif, ${orders.length} sipariş, ${shipments.length} sevkiyat, ${invoices.length} fatura analiz edildi. ${findings.length} akış sorunu tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'user-simulation',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Kullanıcı simülatörü hatası: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
        consecutiveFailures: 1,
      };
    }
  };

  const fixFinding = async (findingId: string): Promise<boolean> => {
    try {
      const crm = await loadAgentCrmSnapshot();
      const quotes = crm.quotes || [];
      const orders = crm.orders || [];
      const shipments = crm.shipments || [];
      const invoices = crm.invoices || [];

      const finding = (crm as any)._agentFindings?.find((f: any) => f.id === findingId);
      if (!finding) return false;

      if (finding.title.includes('Teklifsiz sipariş')) {
        // Mark orders without quotes as needing review
        const updatedOrders = orders.map((o: any) => {
          if (o.quoteRef && !quotes.find((q: any) => q.quoteNo === o.quoteRef)) {
            return { ...o, notes: (o.notes || '') + ' [UYARI: Teklif referansı eksik]' };
          }
          return o;
        });
        crm.orders = updatedOrders;
        localStorage.setItem('tuncmatik_crm_enterprise_v11', JSON.stringify(crm));
        return true;
      }

      if (finding.title.includes('Siparişsiz sevkiyat')) {
        const updatedShipments = shipments.map((s: any) => {
          if (s.orderRef && !orders.find((o: any) => o.orderNo === s.orderRef)) {
            return { ...s, notes: (s.notes || '') + ' [UYARI: Sipariş referansı eksik]' };
          }
          return s;
        });
        crm.shipments = updatedShipments;
        localStorage.setItem('tuncmatik_crm_enterprise_v11', JSON.stringify(crm));
        return true;
      }

      if (finding.title.includes('Sevkiyatsız fatura')) {
        const updatedInvoices = invoices.map((i: any) => {
          if (i.sourceType === 'Sevkiyat' && i.sourceRef && !shipments.find((s: any) => s.shipmentNo === i.sourceRef)) {
            return { ...i, notes: (i.notes || '') + ' [UYARI: Sevkiyat referansı eksik]' };
          }
          return i;
        });
        crm.invoices = updatedInvoices;
        localStorage.setItem('tuncmatik_crm_enterprise_v11', JSON.stringify(crm));
        return true;
      }

      return false;
    } catch {
      return false;
    }
  };

  return { config, run, fixFinding };
}
