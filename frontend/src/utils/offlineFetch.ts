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
    return await fetch(url, options);
  } catch (err) {
    // Capture silent network drops where navigator.onLine is true but fetch fails
    if (['POST', 'PUT', 'DELETE'].includes(method.toUpperCase())) {
      console.warn(`[Offline Intercept] Fetch failed (${err}). Stashing mutation request: ${method} ${url}`);
      return getEnqueuedResponse();
    }
    throw err;
  }
}
