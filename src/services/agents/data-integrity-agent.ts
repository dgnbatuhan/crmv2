import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createDataIntegrityAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'data-integrity',
    name: 'Veri Tutarlılık Denetçisi',
    description: 'Orphan kayıt, seri no tekrarlama, cari bakiye ve Senkronizasyon kontrolü',
    intervalMs: 45000,
    enabled: true,
    autoFix: true,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let fixesApplied = 0;
    let status: AgentStatus = 'healthy';

    try {
      const crm = await loadAgentCrmSnapshot();
      const customers = crm.customers || [];
      const orders = crm.orders || [];
      const quotes = crm.quotes || [];
      const devices = crm.devices || [];
      const invoices = crm.invoices || [];

      // 1. Duplicate serial numbers
      const serials = devices.map((d: any) => d.serialNo).filter(Boolean);
      const dupSerials = serials.filter((s: string, _i: number) => serials.indexOf(s) !== _i);
      if (dupSerials.length > 0) {
        findings.push({
          id: `di-dup-serial-${Date.now()}`,
          agentId: 'data-integrity',
          title: 'Tekrarlayan seri numarası',
          description: `${dupSerials.length} cihazın seri numarası tekrarlanmış.`,
          severity: 'warning',
          autoFixable: true,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 2. Orders with missing customer
      const customerIds = new Set(customers.map((c: any) => c.id));
      const ordersNoCustomer = orders.filter((o: any) => !customerIds.has(o.customerId));
      if (ordersNoCustomer.length > 0) {
        findings.push({
          id: `di-orphan-order-${Date.now()}`,
          agentId: 'data-integrity',
          title: 'Müşterisiz sipariş',
          description: `${ordersNoCustomer.length} sipariş geçerli bir müşteri referansına sahip değil.`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 3. Quotes with missing customer
      const quotesNoCustomer = quotes.filter((q: any) => !customerIds.has(q.customerId));
      if (quotesNoCustomer.length > 0) {
        findings.push({
          id: `di-orphan-quote-${Date.now()}`,
          agentId: 'data-integrity',
          title: 'Müşterisiz teklif',
          description: `${quotesNoCustomer.length} teklif geçerli bir müşteri referansına sahip değil.`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 4. Customer balance vs invoice receivable mismatch
      for (const cust of customers) {
        const custInvoices = invoices.filter((i: any) => i.customerId === cust.id);
        const totalReceivable = custInvoices.reduce((sum: number, inv: any) => sum + (Number(inv.postedReceivableTRY) || 0), 0);
        if (Math.abs(totalReceivable - (Number(cust.balance) || 0)) > 0.01) {
          findings.push({
            id: `di-balance-mismatch-${cust.id}-${Date.now()}`,
            agentId: 'data-integrity',
            title: 'Cari bakiye uyuşmazlığı',
            description: `${cust.name} için fatura toplamı (${totalReceivable.toLocaleString('tr-TR')} TL) ile cari bakiye (${cust.balance.toLocaleString('tr-TR')} TL) eşleşmiyor.`,
            severity: 'warning',
            autoFixable: true,
            fixed: false,
            detectedAt: new Date().toISOString(),
            metadata: { customerId: cust.id, expectedBalance: totalReceivable, currentBalance: cust.balance },
          });
          // Auto-fix: update balance
          try {
            const updated = { ...cust, balance: totalReceivable };
            const nextCrm = { ...crm, customers: customers.map((c: any) => c.id === cust.id ? updated : c) };
            localStorage.setItem('tuncmatik_crm_enterprise_v11', JSON.stringify(nextCrm));
            findings[findings.length - 1].fixed = true;
            findings[findings.length - 1].fixedAt = new Date().toISOString();
            fixesApplied++;
          } catch {}
          status = 'warning';
        }
      }

      return {
        agentId: 'data-integrity',
        status,
        findings,
        fixesApplied,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${customers.length} müşteri, ${orders.length} sipariş, ${quotes.length} teklif, ${devices.length} cihaz kontrol edildi. ${findings.length} tutarlılık sorunu, ${fixesApplied} otomatik düzeltme.`,
      };
    } catch (err) {
      return {
        agentId: 'data-integrity',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Veri tutarlılık denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
