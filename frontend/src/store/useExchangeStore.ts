import { create } from 'zustand';

interface ExchangeState {
  connected: boolean;
  latencyMs: number | null;
  setStatus: (connected: boolean, latencyMs?: number) => void;
}

export const useExchangeStore = create<ExchangeState>((set) => ({
  connected: false,
  latencyMs: null,
  setStatus: (connected, latencyMs) =>
    set((s) => ({ connected, latencyMs: connected ? (latencyMs ?? s.latencyMs) : null })),
}));
