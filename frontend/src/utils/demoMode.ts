/**
 * Demo Data Mode — a single global switch that fills every screen with
 * fabricated data so the UI can be exercised without touching real records.
 *
 * How it works: while enabled, window.fetch is patched. Requests to the API are
 * answered from utils/demoData instead of the backend. Everything else (Next.js
 * assets, external URLs) passes straight through untouched.
 *
 * Safety rules baked in:
 *  - /auth/* is NEVER intercepted, so sign-in still works against the real
 *    backend and you can't lock yourself out by leaving demo mode on.
 *  - Writes (POST/PUT/PATCH/DELETE) are swallowed and answered with a simulated
 *    success, so nothing in the real database is created, changed or deleted.
 *  - Unknown GET endpoints fall through to the real backend rather than
 *    returning something malformed.
 */

import * as D from './demoData';

export const DEMO_MODE_STORAGE_KEY = 'radflow-demo-mode';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

type Handler = (match: RegExpMatchArray) => unknown;

/** Ordered most-specific-first; the first match wins. */
const ROUTES: Array<[RegExp, Handler]> = [
  // staff
  [/\/staff\/departments$/, () => D.departments],
  [/\/staff\/qualifications$/, () => D.qualifications],
  [/\/staff\/([^/?]+)$/, (m) => D.staff.find((s) => s.id === m[1]) ?? D.staff[0]],
  [/\/staff$/, () => D.staff],

  // qualifications
  [/\/qualifications$/, () => D.qualifications],

  // users & roles
  [/\/users\/roles$/, () => D.roles],
  [/\/users\/([^/?]+)$/, (m) => D.users.find((u) => u.id === m[1]) ?? D.users[0]],
  [/\/users$/, () => D.users],
  [/\/roles$/, () => D.roles],

  // shifts
  [/\/shifts\/templates$/, () => D.shiftTemplates],
  [/\/shifts\/staff\/([^/?]+)$/, (m) => D.staffShifts.filter((s) => s.staffId === m[1])],
  [/\/shifts$/, () => D.staffShifts],

  // leave
  [/\/leave\/calendar$/, () => D.leaveRequests],
  [/\/leave$/, () => D.leaveRequests],

  // assignments & router
  [/\/router\/pending$/, () => D.pendingRouterRequests],
  [/\/router\/assignments$/, () => D.assignments],
  [/\/assignments$/, () => D.assignments],

  // emergency
  [/\/emergency\/([0-9a-zA-Z-]+)$/, (m) => D.emergencyRequests.find((e) => e.id === m[1]) ?? D.emergencyRequests[0]],
  [/\/emergency$/, () => D.emergencyRequests],

  // theatre & c-arm
  [/\/theatre\/alerts$/, () => D.theatreAlerts],
  [/\/theatre\/schedule$/, () => D.theatreRequests],
  [/\/theatre\/c-arm$/, () => D.carmAssets],
  [/\/theatre\/([0-9a-zA-Z-]+)$/, (m) => D.theatreRequests.find((t) => t.id === m[1]) ?? D.theatreRequests[0]],
  [/\/theatre$/, () => D.theatreRequests],
  [/\/carm\/assets$/, () => D.carmAssets],
  [/\/carm$/, () => D.carmAssets],

  // notifications
  [/\/notifications\/preferences$/, () => ({ sound_enabled: true, vibration_enabled: true })],
  [/\/notifications$/, () => D.notifications],

  // reports
  [/\/reports\/([0-9a-zA-Z-]+)$/, (m) => D.reports.find((r) => r.id === m[1]) ?? D.reports[0]],
  // ReportsModule expects a paginated envelope, not a bare array.
  [/\/reports$/, () => ({ reports: D.reports, meta: { total: D.reports.length, page: 1, limit: 20, totalPages: 1 } })],

  // analytics
  [/\/analytics\/kpis$/, () => D.analyticsKpis],
  [/\/analytics\/workforce$/, () => D.analyticsWorkforce],
  [/\/analytics\/performance$/, () => D.analyticsPerformance],
  [/\/analytics\/system-report$/, () => D.systemReport],
  [/\/analytics$/, () => D.analyticsKpis],

  // audit
  [/\/audit$/, () => D.auditLogs],
  [/\/audit-logs$/, () => D.auditLogs],

  // config
  [/\/config\/maintenance_mode$/, () => ({ key: 'maintenance_mode', value: 'false' })],
  [/\/config\/([^/?]+)$/, (m) => ({ key: m[1], value: (D.configEntries as Record<string, string>)[m[1]] ?? '' })],
  [/\/config$/, () => D.configEntries],

  // integrations
  [/\/integrations?\/telemetry$/, () => D.integrationTelemetry],
  [/\/integrations?\/error-queue$/, () => D.integrationErrorQueue],
  [/\/integrations?\/ris\/status$/, () => ({ enabled: true, status: 'Connected (demo)', latencyMs: 12 })],
  [/\/integrations?\/hl7\/status$/, () => ({ enabled: true, status: 'Active (demo)', protocol: 'MLLP' })],

  // health & infrastructure
  [/\/health\/metrics$/, () => D.healthMetrics],
  [/\/health$/, () => D.healthData],

  // backups
  [/\/backups?$/, () => D.backups],

  // upgrade / go-live
  [/\/upgrade\/history$/, () => D.upgradeHistory],
  [/\/upgrade\/pre-check$/, () => ({ ready: true, checks: [{ name: 'Schema drift', passed: true }, { name: 'Backup freshness', passed: true }] })],

  // dashboard
  [/\/dashboard\/summary$/, () => D.dashboardSummary],
];

const envelope = (data: unknown, message = 'Success') =>
  new Response(JSON.stringify({ success: true, message, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'X-RadFlow-Demo': 'true' },
  });

const isApiRequest = (url: string) => {
  try {
    // Relative or absolute — compare against the configured API base path.
    const basePath = new URL(API_BASE, window.location.origin).pathname;
    const target = new URL(url, window.location.origin);
    return target.pathname.startsWith(basePath);
  } catch {
    return false;
  }
};

const pathAfterBase = (url: string) => {
  const basePath = new URL(API_BASE, window.location.origin).pathname;
  const target = new URL(url, window.location.origin);
  return target.pathname.slice(basePath.length) || '/';
};

let originalFetch: typeof window.fetch | null = null;

export const isDemoModeInstalled = () => originalFetch !== null;

export function installDemoMode() {
  if (typeof window === 'undefined' || originalFetch) return;
  originalFetch = window.fetch.bind(window);
  const real = originalFetch;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

    if (!isApiRequest(url)) return real(input as RequestInfo, init);

    const path = pathAfterBase(url);

    // Never intercept authentication — sign-in must always hit the real backend.
    if (path.startsWith('/auth')) return real(input as RequestInfo, init);

    // Swallow writes so demo mode can never modify real data.
    if (method !== 'GET' && method !== 'HEAD') {
      return envelope({}, 'Demo mode: change simulated, nothing was saved.');
    }

    for (const [pattern, handler] of ROUTES) {
      const match = path.match(pattern);
      if (match) return envelope(handler(match));
    }

    // Unknown endpoint — let the real backend answer rather than guessing a shape.
    return real(input as RequestInfo, init);
  };
}

export function uninstallDemoMode() {
  if (typeof window === 'undefined' || !originalFetch) return;
  window.fetch = originalFetch;
  originalFetch = null;
}
