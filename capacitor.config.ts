import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.codetok.app",
  appName: "CodeTok",
  webDir: "out",
  backgroundColor: "#04070c",
  android: {
    backgroundColor: "#04070c",
    allowMixedContent: false,
  },
  server: {
    androidScheme: "https",
  },
  plugins: {
    SystemBars: {
      // Dark background behind the bars, with light icons, regardless of system theme.
      style: "DARK",
    },
  },
};

export default config;
