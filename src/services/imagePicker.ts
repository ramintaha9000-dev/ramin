import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';

function isUserCancelledError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('cancel') || msg.includes('user cancelled');
}

export async function captureInvoiceFromNativeCamera(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }

  let permissions = await Camera.checkPermissions().catch(() => null);
  if (!permissions || permissions.camera !== 'granted') {
    permissions = await Camera.requestPermissions({ permissions: ['camera'] });
  }

  if (permissions.camera === 'denied') {
    throw new Error(
      'اجازه دوربین داده نشد. لطفاً از تنظیمات گوشی دسترسی دوربین را برای برنامه روشن کنید.'
    );
  }

  try {
    const photo = await Camera.getPhoto({
      quality: 92,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
      correctOrientation: true,
      saveToGallery: false,
    });
    return photo.dataUrl ?? null;
  } catch (err) {
    if (isUserCancelledError(err)) return null;
    throw new Error('امکان گرفتن عکس با دوربین وجود نداشت. لطفاً دسترسی دوربین را بررسی کنید.');
  }
}

export async function pickInvoiceFromNativeGallery(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }

  let permissions = await Camera.checkPermissions().catch(() => null);
  if (!permissions || (permissions.photos !== 'granted' && permissions.photos !== 'limited')) {
    permissions = await Camera.requestPermissions({ permissions: ['photos'] });
  }

  if (permissions.photos === 'denied') {
    throw new Error(
      'اجازه دسترسی به گالری داده نشد. لطفاً از تنظیمات گوشی دسترسی تصاویر را برای برنامه روشن کنید.'
    );
  }

  try {
    const photo = await Camera.getPhoto({
      quality: 92,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Photos,
      correctOrientation: true,
    });
    return photo.dataUrl ?? null;
  } catch (err) {
    if (isUserCancelledError(err)) return null;
    throw new Error('امکان باز کردن عکس از گالری وجود نداشت. لطفاً دسترسی تصاویر را بررسی کنید.');
  }
}
