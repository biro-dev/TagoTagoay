import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TagoTagoay — Real-World Hide & Seek",
  description:
    "Play real-world Infection Hide-and-Seek with friends right from your phone browser. Live camera tags, GPS proximity verification, and a shrinking play zone.",
};

export const viewport: Viewport = {
  themeColor: "#070b0a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased selection:bg-emerald-500/30">
        {children}
      </body>
    </html>
  );
}
