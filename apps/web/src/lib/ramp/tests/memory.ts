import { SPEI_LIMIT_CENTS, speiBudget, speiLimitError, speiMonth, speiQuotaFromCents } from "../spei-limit";
import type { ProviderEvent, RampOperation, RampProviderId, RampRepository } from "../types";

/** Test double only; production always requires D1. */
export class MemoryRepository implements RampRepository {
  operations = new Map<string, RampOperation>();
  events = new Map<string, { provider: RampProviderId; event: ProviderEvent; done: boolean }>();
  async speiQuota(customer:string,at=Date.now()) {
    const month=speiMonth(at);let used=0n,reserved=0n;
    for(const operation of this.operations.values()){
      const budget=speiBudget(operation);if(operation.customerId!==customer||budget.month!==month||!budget.reserved)continue;
      if(["processing","paid"].includes(operation.state))used+=BigInt(budget.cents);else reserved+=BigInt(budget.cents);
    }
    return speiQuotaFromCents(month,used,reserved);
  }
  async reserve(operation: RampOperation) {
    const existing = [...this.operations.values()].find(v => v.customerId === operation.customerId && v.idempotencyKey === operation.idempotencyKey);
    if (existing) return { operation: structuredClone(existing), created: false };
    this.operations.set(operation.id, structuredClone(operation)); return { operation, created: true };
  }
  async history(customer:string){return [...this.operations.values()].filter(v=>v.customerId===customer&&v.provider==="tucop").sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id)).slice(0,200).map(v=>structuredClone(v));}
  async get(customer: string, id: string) { const v = this.operations.get(id); return v?.customerId === customer ? structuredClone(v) : null; }
  async save(operation: RampOperation, version: number) {
    if (this.operations.get(operation.id)?.version !== version) return false;
    const previous=this.operations.get(operation.id)!,next=speiBudget(operation);
    if(operation.state==="awaiting_funding"&&next.reserved&&!speiBudget(previous).reserved){
      let held=0n;
      for(const other of this.operations.values()){const budget=speiBudget(other);if(other.id!==operation.id&&other.customerId===operation.customerId&&budget.month===next.month&&budget.reserved)held+=BigInt(budget.cents);}
      if(held+BigInt(next.cents)>SPEI_LIMIT_CENTS)throw speiLimitError(speiQuotaFromCents(next.month!,held,0n).remaining);
    }
    this.operations.set(operation.id, structuredClone(operation)); return true;
  }
  async candidates(limit: number) { return [...this.operations.values()].filter(v => v.quote && !["paid", "refunded", "failed", "expired"].includes(v.state)).slice(0, limit).map(v => structuredClone(v)); }
  async inbox(provider: RampProviderId, event: ProviderEvent) {
    const key = `${provider}:${event.id}`, old = this.events.get(key);
    if (old && old.event.digest !== event.digest) throw new Error("Webhook conflict");
    if (!old) this.events.set(key, { provider, event, done: !event.relevant });
    return !old;
  }
  async pendingEvents(limit: number) { return [...this.events.values()].filter(v => !v.done).slice(0, limit); }
  async byKey(customer:string,key:string){const value=[...this.operations.values()].find(v=>v.customerId===customer&&v.idempotencyKey===key);return value?structuredClone(value):null;}
  async byAction(provider: RampProviderId, action: string) { const v = [...this.operations.values()].find(v => v.provider === provider && v.quote?.providerActionId === action); return v ? structuredClone(v) : null; }
  async completeEvent(provider: RampProviderId, id: string) { this.events.get(`${provider}:${id}`)!.done = true; }
}
