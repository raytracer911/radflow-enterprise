import { enqueueOfflineRequest } from '@/services/offlineQueue';

export async function customFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const method = options.method || 'GET';

  const getEnqueuedResponse = async () => {
    // Extract headers as a serializable object
    const serializableHeaders: Record<string, string> = {};
    if (options.headers) {
      if (options.headers instanceof Headers) {
        options.headers.forEach((val, key) => {
          serializableHeaders[key] = val;
        });
      } else if (Array.isArray(options.headers)) {
        options.headers.forEach(([key, val]) => {
          serializableHeaders[key] = val;
        });
      } else {
        Object.entries(options.headers).forEach(([key, val]) => {
          if (typeof val === 'string') {
            serializableHeaders[key] = val;
          }
        });
      }
    }

    // Extract body object/payload if present
    let bodyPayload: unknown = null;
    if (options.body) {
      try {
        bodyPayload = JSON.parse(options.body as string);
      } catch {
        bodyPayload = options.body;
      }
    }

    await enqueueOfflineRequest(url, method, bodyPayload, serializableHeaders);

    // Return a simulated response with 202 Accepted and offline indicator
    const mockResponsePayload = {
      offline: true,
      message: 'Offline state detected. Action stashed in queue.',
    };

    return new Response(JSON.stringify(mockResponsePayload), {
      status: 202,
      statusText: 'Accepted',
      headers: new Headers({
        'Content-Type': 'application/json',
        'X-Offline-Synced': 'false',
      }),
    });
  };

  // If we are offline and attempting a mutation, intercept and cache in IndexedDB
  if (!navigator.onLine && ['POST', 'PUT', 'DELETE'].includes(method.toUpperCase())) {
    console.warn(`[Offline Intercept] Connection lost. Stashing mutation request: ${method} ${url}`);
    return getEnqueuedResponse();
  }

  // Otherwise, proceed with the normal fetch request
  try {
    let res = await fetch(url, options);

    // Auto token refresh on 401 Unauthorized
    if (res.status === 401 && typeof window !== 'undefined' && !url.includes('/auth/refresh') && !url.includes('/auth/login')) {
      const refreshToken = localStorage.getItem('refresh_token') || sessionStorage.getItem('refresh_token');
      if (refreshToken) {
        try {
          const apiBase = url.includes('/api/v1') ? url.substring(0, url.indexOf('/api/v1') + 7) : 'http://localhost:3001/api/v1';
          const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          });

          if (refreshRes.ok) {
            const refreshData = await refreshRes.json();
            const newAccess = refreshData.data?.accessToken || refreshData.accessToken;
            const newRefresh = refreshData.data?.refreshToken || refreshData.refreshToken;

            if (newAccess) {
              if (localStorage.getItem('access_token') || localStorage.getItem('refresh_token')) {
                localStorage.setItem('access_token', newAccess);
                if (newRefresh) localStorage.setItem('refresh_token', newRefresh);
              } else {
                sessionStorage.setItem('access_token', newAccess);
                if (newRefresh) sessionStorage.setItem('refresh_token', newRefresh);
              }

              // Retry original request with renewed access token
              const retryHeaders = new Headers(options.headers || {});
              retryHeaders.set('Authorization', `Bearer ${newAccess}`);
              res = await fetch(url, { ...options, headers: retryHeaders });
            }
          }
        } catch {
          // Token refresh failure, return original 401
        }
      }
    }

    return res;
  } catch (err) {
    // Capture silent network drops where navigator.onLine is true but fetch fails
    if (['POST', 'PUT', 'DELETE'].includes(method.toUpperCase())) {
      console.warn(`[Offline Intercept] Fetch failed (${err}). Stashing mutation request: ${method} ${url}`);
      return getEnqueuedResponse();
    }
    throw err;
  }
}
