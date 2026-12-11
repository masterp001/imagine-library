/**
 * Failed picture / video sources, counted per host and kind (thumbnail, original, offline).
 * Shown in Import & settings so a problem on a phone can be read off the screen.
 */
class MediaErrors {
  total = $state(0);
  byKey = $state<Record<string, number>>({});
  last = $state('');

  add(url: string) {
    let key = 'other';
    try {
      const u = new URL(url, location.href);
      const kind = u.searchParams.has('il-thumb') ? 'scaled thumbnail' : /_capacitor_file_|\/library\/|\/offline\//.test(u.pathname) ? 'offline copy' : /preview|thumb/i.test(u.pathname) ? 'preview' : 'original';
      key = `${u.host || 'local'} · ${kind}`;
    } catch {
      /* keep 'other' */
    }
    this.total++;
    this.byKey[key] = (this.byKey[key] ?? 0) + 1;
    this.last = url.length > 140 ? url.slice(0, 137) + '…' : url;
  }

  reset() {
    this.total = 0;
    this.byKey = {};
    this.last = '';
  }
}

export const mediaErrors = new MediaErrors();
