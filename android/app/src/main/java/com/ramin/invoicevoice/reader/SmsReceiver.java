package com.ramin.invoicevoice.reader;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
public class SmsReceiver extends BroadcastReceiver {
 @Override public void onReceive(Context context, Intent intent) {
  if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
  // پیامک‌ها در صندوق ورودی سیستم باقی می‌مانند؛ برنامه هنگام بازشدن صندوق را می‌خواند.
 }
}
