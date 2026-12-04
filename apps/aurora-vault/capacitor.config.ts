import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ke.co.primegramx.vault',
  appName: 'Aurora Vault',
  webDir: 'dist',
  backgroundColor: '#050508',
  android: {
    backgroundColor: '#050508',
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: { style: 'DARK', backgroundColor: '#050508', overlaysWebView: false },
  },
};

export default config;
