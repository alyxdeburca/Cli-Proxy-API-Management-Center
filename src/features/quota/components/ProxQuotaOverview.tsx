import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  proxApi,
  type ProxBurnHours,
  type ProxFutureMode,
  type ProxPoolSeriesPoint,
  type ProxProviderPool,
  type ProxQuotaAnalyticsResponse,
} from '@/services/api/prox';
import { useAuthStore } from '@/stores';
import styles from './ProxQuotaOverview.module.scss';

const PROVIDER_COLORS: Record<string, string> = {
  claude: '#e07a5f',
  codex: '#60a5fa',
  antigravity: '#34d399',
  xai: '#f59e0b',
  kimi: '#a78bfa',
  devin: '#38bdf8',
  meta: '#818cf8',
};

const PROVIDER_DISPLAY: Record<string, string> = {
  claude: 'Claude',
  antigravity: 'Antigravity',
  codex: 'Codex',
  xai: 'xAI',
  kimi: 'Kimi',
  devin: 'Devin',
  meta: 'Muse (Meta)',
};

const KNOWN_PROVIDER_PILLS = ['claude', 'antigravity', 'codex', 'xai', 'kimi', 'devin', 'meta'];

const FUTURE_MODE_OPTIONS: Array<{ value: ProxFutureMode; label: string }> = [
  { value: 'same', label: 'Same as now' },
  { value: 'zero', label: 'Zero (idle)' },
  { value: 'double', label: '2x burn' },
  { value: 'half', label: '0.5x burn' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

function formatShortDate(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDayTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toLocaleString('en-US', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatRelativeDuration(targetUnix: number, nowUnix: number): string {
  const diff = Math.max(0, targetUnix - nowUnix);
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `in ${days}d ${hours}h`;
  if (hours > 0) return `in ${hours}h ${mins}m`;
  return `in ${mins}m`;
}

function maskEmail(raw: string): string {
  const trimmed = raw.trim();
  const at = trimmed.indexOf('@');
  if (at <= 1) return trimmed ? `${trimmed[0]}***` : 'account';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

function displayIdentity(email: string | undefined, name: string, showEmails: boolean): string {
  const target = (email || name || 'account').trim();
  if (showEmails) return target;
  if (target.includes('@')) return maskEmail(target);
  return target.length > 10 ? `${target.slice(0, 4)}…${target.slice(-4)}` : target;
}

interface ChartPoint extends ProxPoolSeriesPoint {
  kind: 'recorded' | 'projected';
}

function ProviderPoolChart({
  pool,
  startUnix,
  endUnix,
  nowUnix,
}: {
  pool: ProxProviderPool;
  startUnix: number;
  endUnix: number;
  nowUnix: number;
}) {
  const gradId = useId();
  const [hover, setHover] = useState<{
    xPct: number;
    yPct: number;
    point: ChartPoint;
  } | null>(null);

  const width = 920;
  const height = 230;
  const padL = 48;
  const padR = 16;
  const padT = 22;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = Math.max(100, pool.capacity_pct || 100);
  const span = Math.max(1, endUnix - startUnix);
  const color = PROVIDER_COLORS[pool.provider] ?? '#e07a5f';

  const toX = useCallback(
    (ts: number) => padL + ((Math.min(endUnix, Math.max(startUnix, ts)) - startUnix) / span) * plotW,
    [endUnix, plotW, span, startUnix]
  );
  const toY = useCallback(
    (pct: number) => padT + (1 - Math.min(maxY, Math.max(0, pct)) / maxY) * plotH,
    [maxY, plotH]
  );

  const recorded = useMemo(
    () => (pool.recorded_series ?? []).filter((p) => p.ts >= startUnix && p.ts <= endUnix),
    [endUnix, pool.recorded_series, startUnix]
  );
  const projected = useMemo(
    () => (pool.projected_series ?? []).filter((p) => p.ts >= startUnix && p.ts <= endUnix),
    [endUnix, pool.projected_series, startUnix]
  );

  const recordedLine = useMemo(() => {
    if (recorded.length === 0) return '';
    return recorded
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.ts).toFixed(1)} ${toY(p.remaining_pct).toFixed(1)}`)
      .join(' ');
  }, [recorded, toX, toY]);

  const recordedArea = useMemo(() => {
    if (recorded.length === 0) return '';
    const first = recorded[0];
    const last = recorded[recorded.length - 1];
    const baseY = toY(0).toFixed(1);
    return `${recordedLine} L ${toX(last.ts).toFixed(1)} ${baseY} L ${toX(first.ts).toFixed(1)} ${baseY} Z`;
  }, [recorded, recordedLine, toX, toY]);

  const projectedLine = useMemo(() => {
    if (projected.length === 0) return '';
    return projected
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.ts).toFixed(1)} ${toY(p.remaining_pct).toFixed(1)}`)
      .join(' ');
  }, [projected, toX, toY]);

  const allPoints = useMemo<ChartPoint[]>(() => {
    const rec: ChartPoint[] = recorded.map((p) => ({ ...p, kind: 'recorded' }));
    const proj: ChartPoint[] = projected.map((p) => ({ ...p, kind: 'projected' }));
    return [...rec, ...proj];
  }, [projected, recorded]);

  const dayTicks = useMemo(() => {
    const ticks: Array<{ ts: number; label: string }> = [];
    const startDate = new Date(startUnix * 1000);
    startDate.setHours(0, 0, 0, 0);
    let cursor = Math.floor(startDate.getTime() / 1000);
    if (cursor < startUnix) cursor += 86400;
    const totalDays = Math.ceil(span / 86400);
    const stepDays = totalDays > 16 ? 2 : 1;
    while (cursor <= endUnix) {
      const d = new Date(cursor * 1000);
      ticks.push({
        ts: cursor,
        label: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }),
      });
      cursor += stepDays * 86400;
    }
    return ticks;
  }, [endUnix, span, startUnix]);

  const nowX = nowUnix >= startUnix && nowUnix <= endUnix ? toX(nowUnix) : null;

  const resetMarkers = useMemo(
    () => projected.filter((p) => p.event_type === 'reset' && (p.delta_pct ?? 0) > 0),
    [projected]
  );
  const emptyMarker = useMemo(
    () => projected.find((p) => p.event_type === 'empty'),
    [projected]
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (allPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const targetTs = startUnix + ((relX - padL) / plotW) * span;
    let best = allPoints[0];
    let bestDist = Math.abs(best.ts - targetTs);
    for (const pt of allPoints) {
      const d = Math.abs(pt.ts - targetTs);
      if (d < bestDist) {
        best = pt;
        bestDist = d;
      }
    }
    const cx = toX(best.ts);
    const cy = toY(best.remaining_pct);
    setHover({
      xPct: (cx / width) * 100,
      yPct: (cy / height) * 100,
      point: best,
    });
  };

  return (
    <div className={styles.chartWrap}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={styles.chartSvg}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={`${pool.provider} quota pool chart`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines: 0%, 50%, 100% */}
        {[0, 0.5, 1].map((frac) => {
          const val = Math.round(maxY * frac);
          const y = toY(val);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--border-color)"
                strokeWidth="1"
                strokeDasharray={frac === 0 ? undefined : '2 4'}
              />
              <text x={padL - 8} y={y + 4} textAnchor="end" className={styles.axisLabel}>
                {val}%
              </text>
            </g>
          );
        })}

        {/* Vertical day ticks */}
        {dayTicks.map((tick) => {
          const x = toX(tick.ts);
          return (
            <g key={tick.ts}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke="var(--border-color)"
                strokeWidth="0.6"
                opacity="0.55"
              />
              <text x={x} y={height - 6} textAnchor="middle" className={styles.axisLabel}>
                {tick.label}
              </text>
            </g>
          );
        })}

        {/* Recorded fill & solid curve */}
        {recordedArea && <path d={recordedArea} fill={`url(#${gradId})`} />}
        {recordedLine && (
          <path d={recordedLine} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
        )}

        {/* Projected dashed curve */}
        {projectedLine && (
          <path
            d={projectedLine}
            fill="none"
            stroke={color}
            strokeWidth="1.9"
            strokeDasharray="5 4"
            opacity="0.88"
          />
        )}

        {/* Now reference line */}
        {nowX !== null && (
          <g>
            <line
              x1={nowX}
              y1={padT - 6}
              x2={nowX}
              y2={padT + plotH}
              stroke="var(--text-tertiary)"
              strokeWidth="1.1"
            />
            <text x={nowX} y={padT - 10} textAnchor="middle" className={styles.nowLabel}>
              Now
            </text>
          </g>
        )}

        {/* Reset step labels (+100%, etc.) */}
        {resetMarkers.slice(0, 8).map((pt, idx) => {
          const x = toX(pt.ts);
          const y = Math.max(padT + 10, toY(pt.remaining_pct) - 7);
          const deltaLabel = `+${Math.round(pt.delta_pct ?? 0)}%`;
          return (
            <text
              key={`${pt.ts}-${idx}`}
              x={x}
              y={y}
              textAnchor="middle"
              className={styles.eventLabel}
            >
              {deltaLabel}
            </text>
          );
        })}

        {/* Empty warning marker */}
        {emptyMarker && (
          <g>
            <circle
              cx={toX(emptyMarker.ts)}
              cy={toY(0)}
              r="4.2"
              fill="var(--bg-primary)"
              stroke="var(--text-primary)"
              strokeWidth="1.8"
            />
            <text
              x={toX(emptyMarker.ts)}
              y={toY(0) - 10}
              textAnchor="middle"
              className={styles.nowLabel}
            >
              {emptyMarker.event_label || `Empty ${formatDayTime(emptyMarker.ts)}`}
            </text>
          </g>
        )}

        {/* Hover crosshair */}
        {hover && (
          <g>
            <line
              x1={toX(hover.point.ts)}
              y1={padT}
              x2={toX(hover.point.ts)}
              y2={padT + plotH}
              stroke="var(--text-secondary)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={toX(hover.point.ts)}
              cy={toY(hover.point.remaining_pct)}
              r="4"
              fill={color}
              stroke="var(--bg-primary)"
              strokeWidth="1.6"
            />
          </g>
        )}
      </svg>

      {hover && (
        <div
          className={styles.tooltip}
          style={{
            left: `${Math.min(88, Math.max(12, hover.xPct))}%`,
            top: `${Math.max(14, hover.yPct - 4)}%`,
          }}
        >
          {formatDayTime(hover.point.ts)} · {Math.round(hover.point.remaining_pct)}% left ·{' '}
          {hover.point.kind}
        </div>
      )}
    </div>
  );
}

export interface ProxQuotaOverviewProps {
  selectedProvider: string;
  onSelectProvider: (provider: string) => void;
  showAccounts: boolean;
  onToggleAccounts: () => void;
  onRefreshExternal?: () => void;
}

export function ProxQuotaOverview({
  selectedProvider,
  onSelectProvider,
  showAccounts,
  onToggleAccounts,
  onRefreshExternal,
}: ProxQuotaOverviewProps) {
  const connectionStatus = useAuthStore((s) => s.connectionStatus);
  const [data, setData] = useState<ProxQuotaAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [showEmails, setShowEmails] = useState(false);
  const [viewMode, setViewMode] = useState<'remaining' | 'drain'>('remaining');
  const [burnHours, setBurnHours] = useState<ProxBurnHours>(3);
  const [futureMode, setFutureMode] = useState<ProxFutureMode>('same');
  const [startOffsetDays, setStartOffsetDays] = useState(0);

  const queryParams = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const defaultStart = Math.floor(now.getTime() / 1000) - 3 * 86400;
    const startUnix = startOffsetDays === 0 ? undefined : defaultStart + startOffsetDays * 86400;
    return { days: 14, burnHours, futureMode, startUnix };
  }, [burnHours, futureMode, startOffsetDays]);

  const load = useCallback(async () => {
    if (connectionStatus !== 'connected') {
      setLoading(false);
      return;
    }
    setError('');
    try {
      const resp = await proxApi.getQuota(queryParams);
      setData(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quota analytics');
    } finally {
      setLoading(false);
    }
  }, [connectionStatus, queryParams]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRefreshAll = async () => {
    if (connectionStatus !== 'connected' || refreshing) return;
    setRefreshing(true);
    setError('');
    try {
      const resp = await proxApi.refreshQuota(queryParams);
      setData(resp);
      onRefreshExternal?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh credentials');
    } finally {
      setRefreshing(false);
    }
  };

  const providerCounts = data?.provider_counts ?? {};
  const pillProviders = useMemo(() => {
    const extra = Object.keys(providerCounts).filter((p) => !KNOWN_PROVIDER_PILLS.includes(p));
    return [...KNOWN_PROVIDER_PILLS, ...extra];
  }, [providerCounts]);

  const visiblePools = useMemo(() => {
    const pools = data?.pools ?? [];
    if (selectedProvider === 'all') return pools;
    return pools.filter((p) => p.provider === selectedProvider);
  }, [data?.pools, selectedProvider]);

  const dateRangeText = useMemo(() => {
    if (!data) return 'Last 14 days';
    return `${formatShortDate(data.window_start_unix)} to ${formatShortDate(data.window_end_unix)}`;
  }, [data]);

  return (
    <section className={styles.root}>
      {/* Top header matching Theo's prox Quota Management */}
      <div className={styles.topBar}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>Quota Management</h1>
          <span className={styles.meta}>
            {data
              ? `${data.total_credentials} credentials · ${data.loaded_count} loaded`
              : loading
                ? 'Loading credentials…'
                : '0 credentials'}
          </span>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.pillBtn} ${showEmails ? styles.pillBtnActive : ''}`}
            onClick={() => setShowEmails((v) => !v)}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            {showEmails ? 'Hide emails' : 'Show emails'}
          </button>

          <button
            type="button"
            className={styles.pillBtn}
            onClick={() => void handleRefreshAll()}
            disabled={refreshing || connectionStatus !== 'connected'}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={refreshing ? styles.spin : ''}
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            {refreshing ? 'Refreshing…' : 'Refresh all credentials'}
          </button>
        </div>
      </div>

      {/* Provider filter pills */}
      <div className={styles.providerTabs} role="tablist" aria-label="Provider filter">
        <button
          type="button"
          className={`${styles.providerTab} ${selectedProvider === 'all' ? styles.providerTabActive : ''}`}
          onClick={() => onSelectProvider('all')}
        >
          <span>All</span>
          <span className={styles.tabCount}>{data?.total_credentials ?? 0}</span>
        </button>

        {pillProviders.map((prov) => {
          const count = providerCounts[prov] ?? 0;
          const color = PROVIDER_COLORS[prov] ?? '#94a3b8';
          return (
            <button
              key={prov}
              type="button"
              className={`${styles.providerTab} ${selectedProvider === prov ? styles.providerTabActive : ''}`}
              onClick={() => onSelectProvider(prov)}
            >
              <span className={styles.tabDot} style={{ background: color }} />
              <span>{PROVIDER_DISPLAY[prov] ?? prov}</span>
              <span className={styles.tabCount}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Controls row */}
      <div className={styles.controlsBar}>
        <div className={styles.controlsLeft}>
          <div className={styles.segmented}>
            <button
              type="button"
              className={`${styles.segBtn} ${viewMode === 'remaining' ? styles.segBtnActive : ''}`}
              onClick={() => setViewMode('remaining')}
            >
              Remaining
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${viewMode === 'drain' ? styles.segBtnActive : ''}`}
              onClick={() => setViewMode('drain')}
            >
              Drain rate
            </button>
          </div>

          <div className={styles.controlGroup}>
            <span>Burn rate</span>
            <div className={styles.segmented}>
              {([1, 3, 6] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`${styles.segBtn} ${burnHours === h ? styles.segBtnActive : ''}`}
                  onClick={() => setBurnHours(h)}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>

          <label className={styles.controlGroup}>
            <span>Future usage</span>
            <select
              className={styles.selectInput}
              value={futureMode}
              onChange={(e) => setFutureMode(e.target.value as ProxFutureMode)}
            >
              {FUTURE_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className={`${styles.pillBtn} ${showAccounts ? styles.pillBtnActive : ''}`}
            onClick={onToggleAccounts}
          >
            Accounts
          </button>
        </div>

        <div className={styles.dateNav}>
          <span className={styles.dateLabel}>{dateRangeText}</span>
          <div className={styles.segmented}>
            <button
              type="button"
              className={styles.segBtn}
              onClick={() => setStartOffsetDays((d) => d - 7)}
              aria-label="Previous week"
            >
              ‹
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${startOffsetDays === 0 ? styles.segBtnActive : ''}`}
              onClick={() => setStartOffsetDays(0)}
            >
              Today
            </button>
            <button
              type="button"
              className={styles.segBtn}
              onClick={() => setStartOffsetDays((d) => d + 7)}
              aria-label="Next week"
            >
              ›
            </button>
          </div>
        </div>
      </div>

      {error && <div className={styles.errorBanner}>{error}</div>}

      {/* Provider Pool Cards */}
      <div className={styles.poolList}>
        {visiblePools.length === 0 && !loading ? (
          <div className={styles.emptyPool}>
            No pooled quota snapshots yet for this selection. Click{' '}
            <strong>Refresh all credentials</strong> to fetch live usage & reset windows.
          </div>
        ) : (
          visiblePools.map((pool) => {
            const color = PROVIDER_COLORS[pool.provider] ?? '#e07a5f';
            const nowUnix = data?.generated_at_unix ?? Math.floor(Date.now() / 1000);
            const poolEmptyText = pool.pool_empty_unix
              ? formatDayTime(pool.pool_empty_unix)
              : data
                ? `Not by ${formatShortDate(data.window_end_unix)}`
                : '—';
            const firstEmptyText = pool.first_empty
              ? `${displayIdentity(pool.first_empty.label, pool.first_empty.label, showEmails)} ${formatRelativeDuration(pool.first_empty.at_unix, nowUnix)}`
              : '—';
            const nextResetText = pool.next_reset
              ? `+${Math.round(pool.next_reset.amount_pct)}% ${formatDayTime(pool.next_reset.at_unix)}`
              : '—';

            return (
              <article key={pool.provider} className={styles.poolCard}>
                <div className={styles.poolHeader}>
                  <div className={styles.poolIdentity}>
                    <div className={styles.poolTitleRow}>
                      <span className={styles.providerGlyph} style={{ background: color }} />
                      <span className={styles.poolName}>
                        {PROVIDER_DISPLAY[pool.provider] ?? pool.provider}
                      </span>
                      <span className={styles.poolAccountCount}>
                        {pool.account_count} {pool.account_count === 1 ? 'account' : 'accounts'}
                      </span>
                    </div>

                    <div className={styles.poolBigRow}>
                      <span className={styles.poolPercent}>
                        {Math.round(pool.current_remaining_pct)}%
                      </span>
                      <span className={styles.poolCapacity}>
                        of {Math.round(pool.capacity_pct)}%
                      </span>
                      {pool.max_multiplier > 1 && (
                        <span className={styles.multiplierBadge}>
                          Pro Max = {pool.max_multiplier}x
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.poolStatsGrid}>
                    <div className={styles.poolStat}>
                      <span className={styles.poolStatLabel}>Pool empty</span>
                      <span className={styles.poolStatValue}>{poolEmptyText}</span>
                    </div>
                    <div className={styles.poolStat}>
                      <span className={styles.poolStatLabel}>First empty</span>
                      <span className={styles.poolStatValue}>{firstEmptyText}</span>
                    </div>
                    <div className={styles.poolStat}>
                      <span className={styles.poolStatLabel}>Next reset</span>
                      <span className={styles.poolStatValue}>{nextResetText}</span>
                    </div>
                    <div className={styles.poolStat}>
                      <span className={styles.poolStatLabel}>Burn, last {burnHours}h</span>
                      <span className={styles.poolStatValue}>
                        {pool.burn_rate_per_hour.toFixed(1)}%/h
                      </span>
                    </div>
                  </div>
                </div>

                {viewMode === 'remaining' && data ? (
                  <>
                    <ProviderPoolChart
                      pool={pool}
                      startUnix={data.window_start_unix}
                      endUnix={data.window_end_unix}
                      nowUnix={nowUnix}
                    />
                    <div className={styles.legendRow}>
                      <div className={styles.legendItems}>
                        <span>Pool</span>
                        <span className={styles.legendItem}>
                          <span className={styles.legendLine} style={{ background: color }} />
                          Recorded
                        </span>
                        <span className={styles.legendItem}>
                          <span className={styles.legendDashed} style={{ color }} />
                          Projected
                        </span>
                      </div>
                      <span>
                        Updated {pad2(new Date(nowUnix * 1000).getHours())}:
                        {pad2(new Date(nowUnix * 1000).getMinutes())}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className={styles.drainList}>
                    {pool.accounts.map((acct) => (
                      <div key={acct.auth_id} className={styles.drainRow}>
                        <div className={styles.drainNameWrap}>
                          <span className={styles.drainName}>
                            {displayIdentity(acct.email, acct.name, showEmails)}
                          </span>
                          {acct.is_soonest_reset && (
                            <span className={styles.soonestBadge}>Soonest reset</span>
                          )}
                        </div>
                        <div className={styles.drainTrack}>
                          <div
                            className={styles.drainFill}
                            style={{
                              width: `${Math.min(100, Math.max(0, acct.effective_remaining))}%`,
                              background: color,
                            }}
                          />
                        </div>
                        <span className={styles.drainMeta}>
                          {Math.round(acct.effective_remaining)}% left ·{' '}
                          {acct.reset_at_unix > nowUnix
                            ? `resets ${formatDayTime(acct.reset_at_unix)}`
                            : acct.error || 'no reset info'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
