import type { Metadata } from "next";
import { Suspense } from "react";
import { AttributionTracker } from "@/components/analytics/AttributionTracker";
import { ClarityAnalytics } from "@/components/analytics/ClarityAnalytics";
import { GoogleTagAnalytics } from "@/components/analytics/GoogleTagAnalytics";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.vetadorada.co"),
  title: "Veta Dorada — Carpintería arquitectónica en Bogotá",
  description:
    "Estudio de carpintería arquitectónica en Bogotá. Diseñamos, fabricamos e instalamos cocinas, closets, centros de entretenimiento y espacios integrales en madera a la medida. Tres generaciones de oficio.",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

export function viewport() {
  return {
    viewTransition: true,
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className="h-full antialiased"
    >
      <head>
        <link rel="icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <style>{`
          ::view-transition-old(root),
          ::view-transition-new(root) {
            animation-duration: 200ms;
            animation-timing-function: var(--ease-out);
          }
          ::view-transition-old(root) {
            animation-name: fade-out;
          }
          ::view-transition-new(root) {
            animation-name: fade-in;
          }
          @keyframes fade-in { from { opacity: 0; } }
          @keyframes fade-out { to { opacity: 0; } }
        `}</style>
      </head>
      <body className="min-h-full flex flex-col">
        <GoogleTagAnalytics />
        <Suspense fallback={null}>
          <AttributionTracker />
        </Suspense>
        <ClarityAnalytics />
        {children}
      </body>
    </html>
  );
}