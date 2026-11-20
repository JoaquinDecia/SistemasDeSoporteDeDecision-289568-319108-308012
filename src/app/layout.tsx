import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MercaNova",
  description: "AI Shopping Assistant de MercaNova",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
