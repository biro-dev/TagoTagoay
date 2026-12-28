import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.birodev.tagotagoay",
  appName: "TagoTagoay",
  webDir: "public",
  server: {
    // Loads the live Vercel deployment so every Git push / Vercel deploy
    // updates the app automatically without reinstalling the APK.
    url: "https://tagotagoay.vercel.app",
    cleartext: false,
  },
  android: {
    backgroundColor: "#E11D1D",
    allowMixedContent: false,
  },
};

export default config;
