import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const josefin = localFont({
  src: [
    { path: "../fonts/JosefinSans-Light.ttf", weight: "300", style: "normal" },
    { path: "../fonts/JosefinSans-SemiBold.ttf", weight: "600", style: "normal" },
  ],
  variable: "--font-strandtrace",
  display: "swap",
});

const plexSans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "StrandTrace",
  description: "Track fiber terminations, patch panels, and cable routes on an interactive map.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/strandtrace-icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${plexSans.variable} ${plexMono.variable} ${josefin.variable}`}>{children}</body>
    </html>
  );
}
