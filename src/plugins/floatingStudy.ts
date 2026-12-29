import { Capacitor, registerPlugin } from '@capacitor/core';

interface FloatingStudyPluginInterface {
  canDrawOverlays(): Promise<{ granted: boolean }>;
  requestOverlayPermission(): Promise<{ opened: boolean }>;
  startBubble(options?: { fen?: string }): Promise<{ running: boolean }>;
  stopBubble(): Promise<{ running: boolean }>;
  isRunning(): Promise<{ running: boolean }>;
}

const NativeFloatingStudy =
  registerPlugin<FloatingStudyPluginInterface>('FloatingStudy');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function canDrawOverlays(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  const res = await NativeFloatingStudy.canDrawOverlays();
  return res.granted;
}

export async function requestOverlayPermission(): Promise<void> {
  if (!isAndroidNative()) return;
  await NativeFloatingStudy.requestOverlayPermission();
}

export async function startFloatingBubble(fen?: string): Promise<boolean> {
  if (!isAndroidNative()) return false;
  const res = await NativeFloatingStudy.startBubble({ fen });
  return res.running;
}

export async function stopFloatingBubble(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  const res = await NativeFloatingStudy.stopBubble();
  return res.running;
}

export async function isFloatingBubbleRunning(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  const res = await NativeFloatingStudy.isRunning();
  return res.running;
}
