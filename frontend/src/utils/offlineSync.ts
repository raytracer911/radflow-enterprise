// Re-export all offline sync queue interfaces and methods from the new centralized PWA service layer
export type { QueuedRequest } from '@/services/offlineQueue';
export {
  enqueueOfflineRequest,
  enqueueAction,
  getQueuedCount,
  getQueuedRequests,
  getQueuedActions,
  deleteQueuedRequest,
  deleteQueuedAction,
  syncOfflineQueue,
} from '@/services/offlineQueue';
