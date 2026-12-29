import { apiClient } from './client';

export interface ProxQuotaWindow {
  label: string;
  period_hours: number;
  remaining_pct: number;
  used_pct: number;
  reset_at_unix: number;
}

export interface ProxAccountQuota {
  auth_id: string;
  auth_index: string;
  name: string;
  email?: string;
  provider: string;
  plan_type?: string;
  multiplier: number;
  disabled: boolean;
  unavailable: boolean;
  effective_remaining: number;
  reset_at_unix: number;
  period_hours: number;
  windows: ProxQuotaWindow[];
  fetched_at_unix: number;
  error?: string;
  is_soonest_reset: boolean;
}

export interface ProxPoolSeriesPoint {
  ts: number;
  remaining_pct: number;
  event_type?: string;
  event_label?: string;
  delta_pct?: number;
}

export interface ProxPoolResetEvent {
  at_unix: number;
  amount_pct: number;
  auth_id: string;
  label: string;
}

export interface ProxPoolAccountEmptyEvent {
  at_unix: number;
  auth_id: string;
  label: string;
}

export interface ProxProviderPool {
  provider: string;
  account_count: number;
  active_count: number;
  capacity_pct: number;
  current_remaining_pct: number;
  max_multiplier: number;
  burn_rate_per_hour: number;
  effective_burn_rate_per_hour: number;
  next_reset?: ProxPoolResetEvent | null;
  first_empty?: ProxPoolAccountEmptyEvent | null;
  pool_empty_unix?: number | null;
  recorded_series: ProxPoolSeriesPoint[];
  projected_series: ProxPoolSeriesPoint[];
  accounts: ProxAccountQuota[];
}

export type ProxFutureMode = 'same' | 'zero' | 'double' | 'half';
export type ProxBurnHours = 1 | 3 | 6;

export interface ProxQuotaAnalyticsResponse {
  generated_at_unix: number;
  window_start_unix: number;
  window_end_unix: number;
  burn_hours: number;
  future_mode: ProxFutureMode;
  total_credentials: number;
  loaded_count: number;
  provider_counts: Record<string, number>;
  pools: ProxProviderPool[];
}

export interface ProxTelemetryTotals {
  requests: number;
  failed: number;
  input_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  avg_latency_ms: number;
  cache_hit_rate_pct: number;
}

export interface ProxTelemetryBreakdown extends ProxTelemetryTotals {
  key: string;
}

export interface ProxTelemetrySeriesPoint {
  hour_unix: number;
  requests: number;
  failed: number;
  input_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface ProxRecentRequest {
  ts: number;
  provider: string;
  model: string;
  auth_id?: string;
  key_mask?: string;
  input_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  latency_ms: number;
  failed: boolean;
}

export interface ProxTelemetryResponse {
  range: '24h' | '7d' | '14d' | '30d';
  since_unix: number;
  until_unix: number;
  totals: ProxTelemetryTotals;
  by_provider: ProxTelemetryBreakdown[];
  by_model: ProxTelemetryBreakdown[];
  series: ProxTelemetrySeriesPoint[];
  recent: ProxRecentRequest[];
}

export interface ProxQuotaQueryParams {
  days?: number;
  burnHours?: ProxBurnHours;
  futureMode?: ProxFutureMode;
  startUnix?: number;
}

export const proxApi = {
  getQuota: (params: ProxQuotaQueryParams = {}) =>
    apiClient.get<ProxQuotaAnalyticsResponse>('/prox/quota', { params }),
  refreshQuota: (params: ProxQuotaQueryParams = {}) =>
    apiClient.post<ProxQuotaAnalyticsResponse>('/prox/quota/refresh', {}, { params }),
  getTelemetry: (range: '24h' | '7d' | '14d' | '30d' = '24h') =>
    apiClient.get<ProxTelemetryResponse>('/prox/telemetry', { params: { range } }),
};
