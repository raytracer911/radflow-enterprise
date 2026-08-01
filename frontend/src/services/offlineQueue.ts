export interface QueuedRequest {
  id: string;
  url: string;
  method: string;
  body: string | null;
  headers: Record<string, string>;
  timestamp: string;
}

const DB_NAME = 'radflow_offline_db';
const STORE_NAME = 'sync_queue';

/**
 * Open IndexedDB database connection
 */
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Stash data-mutating operational actions in IndexedDB while disconnected
 */
export async function enqueueOfflineRequest(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string>
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);

  const queuedReq: QueuedRequest = {
    id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    url,
    method,
    body: body ? JSON.stringify(body) : null,
    headers,
    timestamp: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const req = store.add(queuedReq);
    req.onsuccess = () => {
      console.log(`[Offline Queue] Enqueued transaction ${queuedReq.id} for ${method} ${url}`);
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

// Alias mapping for explicit naming guidelines
export const enqueueAction = enqueueOfflineRequest;

/**
 * Retrieve total number of stashed transactions
 */
export async function getQueuedCount(): Promise<number> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  return new Promise((resolve, reject) => {
    const req = store.count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Retrieve stashed requests sorted chronologically
 */
export async function getQueuedRequests(): Promise<QueuedRequest[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => {
      const sorted = (req.result as QueuedRequest[]).sort((a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      resolve(sorted);
    };
    req.onerror = () => reject(req.error);
  });
}

// Alias mapping
export const getQueuedActions = getQueuedRequests;

/**
 * Delete a stashed request by its transaction ID
 */
export async function deleteQueuedRequest(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  return new Promise((resolve, reject) => {
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Alias mapping
export const deleteQueuedAction = deleteQueuedRequest;

/**
 * Automated Sync Recovery with strict Server-Wins conflict directive
 */
export async function syncOfflineQueue(
  accessToken: string,
  onProgress?: (msg: string) => void
): Promise<{ successCount: number; failedCount: number }> {
  const queued = await getQueuedRequests();
  if (queued.length === 0) {
    return { successCount: 0, failedCount: 0 };
  }

  let successCount = 0;
  let failedCount = 0;

  for (const req of queued) {
    if (!navigator.onLine) {
      if (onProgress) onProgress('Network connectivity lost. Postponing remaining sync operations.');
      break;
    }

    if (onProgress) {
      onProgress(`Syncing stashed transaction: ${req.method} ${req.url.split('/').pop()}...`);
    }

    try {
      const fetchHeaders: HeadersInit = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        ...req.headers,
      };

      const res = await fetch(req.url, {
        method: req.method,
        headers: fetchHeaders,
        body: req.body,
      });

      if (res.ok) {
        successCount++;
        await deleteQueuedRequest(req.id);
        if (onProgress) onProgress(`Transaction ${req.id} synchronized successfully.`);
      } else {
        // Handle authentication or authorization failures (401/403) by postponing the sync
        // instead of deleting the request (avoiding data loss on session expiration).
        if (res.status === 401 || res.status === 403) {
          console.error(`[Sync Auth Error] Server returned ${res.status} for transaction ${req.id}. Aborting sync.`);
          if (onProgress) onProgress(`Session expired or unauthorized. Please log in again.`);
          break;
        }

        // Strict Server-Wins validation directive (Sections 40 & 42):
        // If a stashed item fails due to database conflict or structural validation (4xx client error),
        // we discard the local conflict payload cleanly as the live database state takes precedence.
        if (res.status >= 400 && res.status < 500) {
          const errorData = await res.json().catch(() => ({}));
          console.warn(
            `[Conflict Resolution - Server Wins] Discarding local transaction ${req.id} due to server-side precedence constraint. ` +
            `URL: ${req.url}, Status: ${res.status}, Reason: ${errorData.message || 'Validation Conflict'}`
          );
          failedCount++;
          await deleteQueuedRequest(req.id);
          if (onProgress) onProgress(`Conflict detected. Server state took precedence; stashed action discarded.`);
        } else {
          // If server error (5xx), abort sync loop and keep in queue for retry later
          console.error(`[Sync Server Error] Server returned ${res.status} for transaction ${req.id}. Postponing.`);
          if (onProgress) onProgress(`Server returned error. Retrying later.`);
          break;
        }
      }
    } catch (err) {
      // Host unreachable or socket error. Stash in queue and abort sync loop.
      console.error(`[Sync Connection Error] Network request failed for transaction ${req.id}:`, err);
      if (onProgress) onProgress(`Connection failed. Transaction stashed for next network check.`);
      break;
    }
  }

  return { successCount, failedCount };
}
