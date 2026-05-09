import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sysfit.app',
  appName: 'System Fitness',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
