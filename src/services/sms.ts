import { registerPlugin, Capacitor } from "@capacitor/core";
export type SmsItem = { address?: string; body: string; date: number };
type SmsInboxPlugin = {
  requestAccess(): Promise<{granted:boolean}>;
  getPending(): Promise<{messages:SmsItem[]}>;
};
export const SmsInbox = registerPlugin<SmsInboxPlugin>("SmsInbox");
export const isNative = Capacitor.isNativePlatform();
export async function requestSmsAccess() {
  if (!isNative) return {granted:false};
  return SmsInbox.requestAccess();
}
export async function readPendingSms() {
  if (!isNative) return [];
  const result = await SmsInbox.getPending();
  return result.messages || [];
}