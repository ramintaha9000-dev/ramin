package com.ramin.invoicevoice.reader;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.telephony.SmsMessage;
import org.json.JSONArray;
import org.json.JSONObject;

public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!"android.provider.Telephony.SMS_RECEIVED".equals(intent.getAction())) return;
        Bundle bundle = intent.getExtras();
        if (bundle == null) return;
        Object[] pdus = (Object[]) bundle.get("pdus");
        if (pdus == null) return;
        String format = bundle.getString("format");
        SharedPreferences prefs = context.getSharedPreferences("moneyyar_sms", Context.MODE_PRIVATE);
        JSONArray list;
        try { list = new JSONArray(prefs.getString("messages", "[]")); }
        catch (Exception e) { list = new JSONArray(); }
        for (Object pdu : pdus) {
            try {
                SmsMessage sms = SmsMessage.createFromPdu((byte[]) pdu, format);
                if (sms == null || sms.getMessageBody() == null) continue;
                JSONObject item = new JSONObject();
                item.put("address", sms.getOriginatingAddress() == null ? "" : sms.getOriginatingAddress());
                item.put("body", sms.getMessageBody());
                item.put("date", sms.getTimestampMillis());
                list.put(item);
            } catch (Exception ignored) { }
        }
        JSONArray limited = new JSONArray();
        int start = Math.max(0, list.length() - 100);
        for (int i = start; i < list.length(); i++) limited.put(list.opt(i));
        prefs.edit().putString("messages", limited.toString()).apply();
    }
}