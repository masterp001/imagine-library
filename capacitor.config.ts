import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.peter.imaginelibrary',
  appName: 'Imagine Library',
  webDir: 'dist',
  backgroundColor: '#1a1c20',
  android: {
    backgroundColor: '#1a1c20',
    allowMixedContent: false
  },
  plugins: {
    // Edge-to-edge on Android 15+: the web app pads itself with env(safe-area-inset-*).
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DARK'
    }
  }
};

export default config;
