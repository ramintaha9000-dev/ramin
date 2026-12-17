package com.ramin.invoicevoice.reader;

import android.app.Activity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "DeviceBiometric")
public class DeviceBiometricPlugin extends Plugin {
    private static final int AUTHENTICATORS =
        BiometricManager.Authenticators.BIOMETRIC_WEAK |
        BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    @PluginMethod
    public void availability(PluginCall call) {
        try {
            int result = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
            JSObject ret = new JSObject();
            ret.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
            ret.put("reason", result);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("بررسی قفل امن گوشی ممکن نشد.", "BIOMETRIC_CHECK_FAILED", e);
        }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        try {
            int result = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
            if (result != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("قفل امن دستگاه برای تأیید در دسترس نیست.", "BIOMETRIC_UNAVAILABLE");
                return;
            }
            Activity current = getActivity();
            if (!(current instanceof FragmentActivity)) {
                call.reject("صفحه امن اندروید در این لحظه قابل اجرا نیست.", "BIOMETRIC_ACTIVITY_UNAVAILABLE");
                return;
            }

            Executor executor = ContextCompat.getMainExecutor(getContext());
            AtomicBoolean settled = new AtomicBoolean(false);
            BiometricPrompt[] promptRef = new BiometricPrompt[1];
            promptRef[0] = new BiometricPrompt((FragmentActivity) current, executor,
                new BiometricPrompt.AuthenticationCallback() {
                    private int failedAttempts = 0;

                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult authResult) {
                        if (!settled.compareAndSet(false, true)) return;
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        if (!settled.compareAndSet(false, true)) return;
                        String message = errString == null ? "تأیید هویت انجام نشد." : errString.toString();
                        call.reject(message, "BIOMETRIC_ERROR");
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        failedAttempts++;
                        if (failedAttempts >= 2 && settled.compareAndSet(false, true)) {
                            promptRef[0].cancelAuthentication();
                            call.reject("دو بار تأیید اثر انگشت یا چهره انجام نشد؛ رمز پول‌یار را وارد کن.", "BIOMETRIC_FALLBACK");
                        }
                    }
                });

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("ورود به پول‌یار")
                .setSubtitle("برای ورود، هویت خود را تأیید کن")
                .setAllowedAuthenticators(AUTHENTICATORS)
                .build();
            promptRef[0].authenticate(info);
        } catch (Exception e) {
            call.reject("باز کردن پنجره تأیید هویت ممکن نشد؛ با رمز پول‌یار وارد شو.", "BIOMETRIC_START_FAILED", e);
        }
    }
}
