import { registerPlugin } from "@capacitor/core";

type BiometricResult = { available: boolean; reason?: number };
type AuthResult = { success: boolean };

interface DeviceBiometricPlugin {
  availability(): Promise<BiometricResult>;
  authenticate(): Promise<AuthResult>;
}

const DeviceBiometric = registerPlugin<DeviceBiometricPlugin>("DeviceBiometric");
export const checkDeviceBiometric = () => DeviceBiometric.availability();
export const authenticateDeviceBiometric = () => DeviceBiometric.authenticate();
