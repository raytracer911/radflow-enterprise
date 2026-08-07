/**
 * App-level replacements for window.alert() / window.confirm().
 *
 * These forward to the DialogProvider (mounted in the root layout), which renders
 * in-app toasts and a styled confirm dialog instead of Chrome's native popups.
 *
 * Usage:
 *   notify('Profile updated successfully.');
 *   if (!(await confirmDialog('Delete this record?'))) return;
 */

export type NotifyVariant = 'success' | 'error' | 'info';
type NotifyFn = (message: string, variant?: NotifyVariant) => void;
type ConfirmFn = (message: string) => Promise<boolean>;

let notifyImpl: NotifyFn = (message) => {
  // Provider not mounted yet — surface it rather than losing the message silently.
  console.warn('[dialog] notify() called before DialogProvider mounted:', message);
};

// Fail closed: if the provider isn't available, treat confirmation as declined
// so destructive actions never proceed unconfirmed.
let confirmImpl: ConfirmFn = async (message) => {
  console.warn('[dialog] confirm() called before DialogProvider mounted:', message);
  return false;
};

export const registerDialogHandlers = (notifyFn: NotifyFn, confirmFn: ConfirmFn) => {
  notifyImpl = notifyFn;
  confirmImpl = confirmFn;
};

export const notify: NotifyFn = (message, variant) => notifyImpl(message, variant);

export const confirmDialog: ConfirmFn = (message) => confirmImpl(message);
