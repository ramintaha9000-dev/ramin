import {Capacitor,registerPlugin} from "@capacitor/core";
export type SmsMessage={body:string;date:number;address?:string};
type SmsInboxPlugin={requestAccess():Promise<{granted:boolean}>;readInbox():Promise<{messages:SmsMessage[]}>};
const SmsInbox=registerPlugin<SmsInboxPlugin>("SmsInbox");
export const isNative=Capacitor.isNativePlatform();
export async function requestSmsAccess(){if(!isNative)return {granted:false};return SmsInbox.requestAccess()}
export async function readPendingSms(){if(!isNative)return [];const result=await SmsInbox.readInbox();return result.messages||[]}
