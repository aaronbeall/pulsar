// Pure helpers behind the install banner, the menu's Install button and the install sheet.
//
// On iPhone and iPad the Home Screen app keeps its own storage, apart from Safari's
// (https://bugs.webkit.org/show_bug.cgi?id=181849). Someone who builds a routine in Safari
// and then installs Pulsar opens an empty app. So on those devices we ask people to install
// before they start, and anyone who already has data is walked through saving a backup in
// Safari and restoring it in the installed app.

/**
 * Whether this is an iPhone, iPad or iPod. iPadOS reports itself as a Mac by default
 * ("Request Desktop Website" is on for iPads), so a "Mac" with a touch screen counts too:
 * real Macs have no touch points.
 */
export function isIOSDevice(userAgent: string, platform: string | undefined, maxTouchPoints: number | undefined): boolean {
  if (/iphone|ipad|ipod/i.test(userAgent)) return true;
  const looksLikeMac = platform === 'MacIntel' || /macintosh/i.test(userAgent);
  return looksLikeMac && (maxTouchPoints ?? 0) > 1;
}

// Other iPhone browsers name themselves in the user agent; Safari doesn't. In-app browsers
// (Facebook, Instagram, Google app) count as "your browser" too.
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser|FBAN|FBAV|Instagram/i;

/**
 * What to call the browser in install copy on iPhone/iPad: "Safari" when it is Safari,
 * otherwise "your browser", since Chrome and the rest keep their own data too.
 */
export function iosBrowserLabel(userAgent: string): 'Safari' | 'your browser' {
  return NOT_SAFARI.test(userAgent) ? 'your browser' : 'Safari';
}

/**
 * What to tell an iPhone/iPad user about installing:
 * - 'none': not iOS, or already installed (Android and desktop browsers share storage with
 *   the installed app, so there's nothing to carry over).
 * - 'install-first': nothing made yet, so install now and start in the app.
 * - 'move-data': they have data in Safari that the installed app won't see, so back it up first.
 */
export type IOSInstallAdvice = 'none' | 'install-first' | 'move-data';

export function iosInstallAdvice(options: { isIOS: boolean; isInstalled: boolean; hasData: boolean }): IOSInstallAdvice {
  if (!options.isIOS || options.isInstalled) return 'none';
  return options.hasData ? 'move-data' : 'install-first';
}
