import type { Metadata } from "next";
import { Schibsted_Grotesk, Newsreader, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// One grotesque for the whole interface, a serif for the contract document
// itself, and a mono face for identifiers and code only.
const sans = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--f-sans",
  display: "swap",
});

const serif = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--f-serif",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--f-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SmartSign · Contracts negotiated and signed by AI agents",
  description:
    "Two AI agents negotiate, sign, and settle a contract under human-delegated authority, with a result anyone can verify.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${serif.variable} ${mono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
