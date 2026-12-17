package com.ramin.invoicevoice.reader;
import android.Manifest;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import org.json.JSONArray;
import org.json.JSONObject;
@CapacitorPlugin(name="SmsInbox", permissions={
 @Permission(alias="readSms", strings={Manifest.permission.READ_SMS}),
 @Permission(alias="receiveSms", strings={Manifest.permission.RECEIVE_SMS})
})
public class SmsInboxPlugin extends Plugin {
 @PluginMethod public void requestAccess(PluginCall call) {
  if (getPermissionState("readSms") != PermissionState.GRANTED || getPermissionState("receiveSms") != PermissionState.GRANTED) {
   requestPermissionForAliases(new String[]{"readSms","receiveSms"}, call, "smsPerms");
  } else { JSObject r=new JSObject(); r.put("granted",true); call.resolve(r); }
 }
 @PermissionCallback private void smsPerms(PluginCall call) {
  boolean ok=getPermissionState("readSms")==PermissionState.GRANTED && getPermissionState("receiveSms")==PermissionState.GRANTED;
  JSObject r=new JSObject(); r.put("granted",ok); call.resolve(r);
 }
 @PluginMethod public void readInbox(PluginCall call) {
  if (getPermissionState("readSms")!=PermissionState.GRANTED) { call.reject("مجوز خواندن پیامک داده نشده"); return; }
  JSONArray rows=new JSONArray(); Cursor c=null;
  try {
   c=getContext().getContentResolver().query(Uri.parse("content://sms/inbox"),new String[]{"address","body","date"},"",null,"date DESC");
   if(c!=null){int bodyCol=c.getColumnIndex("body"),dateCol=c.getColumnIndex("date"),addrCol=c.getColumnIndex("address");int count=0;
    while(c.moveToNext()&&count<300){JSONObject o=new JSONObject();o.put("body",c.getString(bodyCol));o.put("date",c.getLong(dateCol));o.put("address",c.getString(addrCol));rows.put(o);count++;}
   }
   JSObject r=new JSObject();r.put("messages",rows.toString().equals("[]")?new JSONArray():JSArray.from(rows));call.resolve(r);
  } catch(Exception e){call.reject("خواندن صندوق پیامک ممکن نشد",e);} finally{if(c!=null)c.close();}
 }
}
