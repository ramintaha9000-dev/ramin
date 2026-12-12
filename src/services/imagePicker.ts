import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';

export async function captureInvoiceFromNativeCamera(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }

  const permissions = await Camera.requestPermissions({ permissions: ['camera'] });
  if (permissions.camera === 'denied') {
    throw new Error('لطفاً دسترسی دوربین را برای برنامه فعال کنید.');
  }

  const photo = await Camera.getPhoto({
    quality: 95,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Camera,
    correctOrientation: true,
    saveToGallery: false,
  });

  return photo.dataUrl ?? null;
}

export async function pickInvoiceFromNativeGallery(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }

  const permissions = await Camera.requestPermissions({ permissions: ['photos'] });
  if (permissions.photos === 'denied') {
    throw new Error('لطفاً دسترسی گالری را برای برنامه فعال کنید.');
  }

  const photo = await Camera.getPhoto({
    quality: 95,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Photos,
    correctOrientation: true,
  });

  return photo.dataUrl ?? null;
}
