import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Droguería Turquesa",
  description: "Panel de atención al cliente vía WhatsApp",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-CO">
      <body className="antialiased">{children}</body>
    </html>
  );
}
