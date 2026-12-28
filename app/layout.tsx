import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Buy-Products — Transforming residuals into resources",
  description: "Connect industrial waste with its next purpose. Discover material exchanges, plan logistics, and measure your circular impact with Buy-Products.",
  openGraph: {
    title: "Buy-Products — Transforming residuals into resources",
    description: "Buy and sell surplus industrial materials. Compare quantities and prices, review quality reports, plan pickup and track estimated waste diverted.",
    type: "website",
    images: ["https://buy-product-tau.vercel.app/images/metal-offcuts.webp"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
