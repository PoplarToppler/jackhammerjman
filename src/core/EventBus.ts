import type { CollapseEventPayload, GameSnapshot, HeirloomChoice, JackhammerId, MerchantState } from '../config/types';

export interface AppEvents {
  'state:changed': GameSnapshot;
  'ui:open-inventory': void;
  'ui:close-inventory': void;
  'ui:open-merchant': MerchantState;
  'ui:close-merchant': void;
  'ui:toggle-pause': void;
  'ui:start-run': void;
  'ui:next-level': void;
  'ui:equip-jackhammer': JackhammerId;
  'ui:buy-slot': { merchantId: string; slotId: string };
  'ui:select-heirloom': HeirloomChoice;
  'ui:toggle-mute': void;
  'ui:toggle-touch': void;
  'ui:trigger-interact': void;
  'collapse:telegraph': CollapseEventPayload;
  'collapse:impact': CollapseEventPayload;
  'audio:play': string;
}

type Handler<T> = (payload: T) => void;

class TypedEventBus {
  private listeners = new Map<keyof AppEvents, Set<Handler<unknown>>>();

  on<K extends keyof AppEvents>(event: K, handler: Handler<AppEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => {
      set?.delete(handler as Handler<unknown>);
    };
  }

  emit<K extends keyof AppEvents>(
    event: K,
    ...args: AppEvents[K] extends void ? [] : [AppEvents[K]]
  ): void {
    const set = this.listeners.get(event);
    if (!set) return;
    const payload = args[0];
    for (const handler of set) {
      handler(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const eventBus = new TypedEventBus();
