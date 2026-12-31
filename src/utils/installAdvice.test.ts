import { describe, expect, it } from 'vitest';
import { iosBrowserLabel, iosInstallAdvice, isIOSDevice } from './installAdvice';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

describe('isIOSDevice', () => {
  it('spots iPhones, in Safari and in other browsers', () => {
    expect(isIOSDevice(IPHONE, 'iPhone', 5)).toBe(true);
    expect(isIOSDevice(IPHONE_CHROME, 'iPhone', 5)).toBe(true);
  });

  it('spots iPads that report themselves as Macs, by their touch screen', () => {
    expect(isIOSDevice(IPAD_AS_MAC, 'MacIntel', 5)).toBe(true);
  });

  it('leaves real Macs and Android phones out', () => {
    expect(isIOSDevice(IPAD_AS_MAC, 'MacIntel', 0)).toBe(false);
    expect(isIOSDevice(IPAD_AS_MAC, 'MacIntel', undefined)).toBe(false);
    expect(isIOSDevice(ANDROID, 'Linux armv8l', 5)).toBe(false);
  });
});

describe('iosBrowserLabel', () => {
  it('names Safari, including iPads that report as Macs', () => {
    expect(iosBrowserLabel(IPHONE)).toBe('Safari');
    expect(iosBrowserLabel(IPAD_AS_MAC)).toBe('Safari');
  });

  it('says "your browser" for Chrome, Firefox and others on iPhone', () => {
    expect(iosBrowserLabel(IPHONE_CHROME)).toBe('your browser');
    expect(iosBrowserLabel(IPHONE.replace('Version/18.2', 'FxiOS/133.0'))).toBe('your browser');
    expect(iosBrowserLabel(IPHONE.replace('Safari/604.1', 'EdgiOS/131.0 Safari/604.1'))).toBe('your browser');
  });
});

describe('iosInstallAdvice', () => {
  it('says nothing off iOS or once installed', () => {
    expect(iosInstallAdvice({ isIOS: false, isInstalled: false, hasData: true })).toBe('none');
    expect(iosInstallAdvice({ isIOS: true, isInstalled: true, hasData: false })).toBe('none');
  });

  it('asks to install first when nothing is made yet', () => {
    expect(iosInstallAdvice({ isIOS: true, isInstalled: false, hasData: false })).toBe('install-first');
  });

  it('asks to carry data over with a backup when there is some', () => {
    expect(iosInstallAdvice({ isIOS: true, isInstalled: false, hasData: true })).toBe('move-data');
  });
});
