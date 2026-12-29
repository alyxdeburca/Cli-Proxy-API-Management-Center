import { useCallback, useEffect, useState } from 'react';
import { proxApi, type ProxTelemetryResponse } from '@/services/api/prox';
import { useAuthStore } from '@/stores';
import { formatCompactNumber } from '@/utils/format';
import styles from './ProxTokenTelemetry.module.scss';

type RangeOpt = '24h' | '7d' | '14d' | '30d';

const fmtTokens = (n: number) => (n < 100_000 ? n.toLocaleString() : formatCompactNumber(n));

export function ProxTokenTelemetry() {
  const connectionStatus = useAuthStore((s) => s.connectionStatus);
  const [range, setRange] = useState<RangeOpt>('24h');
  const [data, setData] = useState<ProxTelemetryResponse | null>(null);

  const load = useCallback(async () => {
    if (connectionStatus !== 'connected') return;
    try {
      const resp = await proxApi.getTelemetry(range);
      setData(resp);
    } catch {
      // Ignore transient errors on initial dashboard load
    }
  }, [connectionStatus, range]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = data?.totals;

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>Token &amp; Cache Telemetry</span>
          <h2 className={styles.title}>Token Consumption &amp; Affinity Health</h2>
        </div>
        <div className={styles.rangeGroup}>
          {(['24h', '7d', '14d', '30d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.rangeBtn} ${range === r ? styles.rangeBtnActive : ''}`}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total tokens</span>
          <span className={styles.kpiValue}>{totals ? fmtTokens(totals.total_tokens) : '—'}</span>
          <span className={styles.kpiSub}>{totals ? `${totals.requests.toLocaleString()} reqs` : ''}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Input</span>
          <span className={styles.kpiValue}>{totals ? fmtTokens(totals.input_tokens) : '—'}</span>
          <span className={styles.kpiSub}>prompt tokens</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Cache read</span>
          <span className={styles.kpiValue}>
            {totals ? fmtTokens(totals.cache_read_tokens) : '—'}
          </span>
          <span className={styles.kpiSub}>
            {totals ? `${totals.cache_hit_rate_pct.toFixed(1)}% hit rate` : ''}
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Cache write</span>
          <span className={styles.kpiValue}>
            {totals ? fmtTokens(totals.cache_creation_tokens) : '—'}
          </span>
          <span className={styles.kpiSub}>cache creation</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Output</span>
          <span className={styles.kpiValue}>{totals ? fmtTokens(totals.output_tokens) : '—'}</span>
          <span className={styles.kpiSub}>
            {totals && totals.reasoning_tokens > 0
              ? `${fmtTokens(totals.reasoning_tokens)} reasoning`
              : 'completion tokens'}
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Avg latency</span>
          <span className={styles.kpiValue}>
            {totals && totals.requests > 0 ? `${Math.round(totals.avg_latency_ms)}ms` : '—'}
          </span>
          <span className={styles.kpiSub}>
            {totals && totals.failed > 0 ? `${totals.failed} failed` : '0 failed'}
          </span>
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.panel}>
          <h3 className={styles.panelTitle}>By model</h3>
          {!data || data.by_model.length === 0 ? (
            <p className={styles.empty}>No token telemetry recorded in this window yet.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Reqs</th>
                  <th>Input</th>
                  <th>Cache read</th>
                  <th>Cache write</th>
                  <th>Output</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {data.by_model.slice(0, 10).map((row) => (
                  <tr key={row.key}>
                    <td className={styles.monoKey}>{row.key}</td>
                    <td>{row.requests.toLocaleString()}</td>
                    <td>{fmtTokens(row.input_tokens)}</td>
                    <td>{fmtTokens(row.cache_read_tokens)}</td>
                    <td>{fmtTokens(row.cache_creation_tokens)}</td>
                    <td>{fmtTokens(row.output_tokens)}</td>
                    <td>{fmtTokens(row.total_tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className={styles.panel}>
          <h3 className={styles.panelTitle}>Recent requests</h3>
          {!data || data.recent.length === 0 ? (
            <p className={styles.empty}>Waiting for live traffic…</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Cache R/W</th>
                  <th>Out</th>
                  <th>Total</th>
                  <th>Latency</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.slice(0, 10).map((req, idx) => (
                  <tr key={`${req.ts}-${idx}`}>
                    <td className={styles.monoKey}>{req.model}</td>
                    <td>
                      {fmtTokens(req.cache_read_tokens)} / {fmtTokens(req.cache_creation_tokens)}
                    </td>
                    <td>{fmtTokens(req.output_tokens)}</td>
                    <td>{fmtTokens(req.total_tokens)}</td>
                    <td>{req.latency_ms}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
