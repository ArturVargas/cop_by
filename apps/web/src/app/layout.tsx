import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "COP By | Tu cuenta en dólares digitales",
  description:
    "Recibe y envía dólares digitales y paga en moneda local. Consulta tus movimientos y comparte comprobantes.",
  other: {
    "talentapp:project_verification":
      "8abf4ec6d9e7825d922515f134d0ba0299c4deefc75a1b67a4c3b1712dd2e1f04e453f42e36f29110cd4efeb45dd43b6a878892c6f08b4248cab4659c124eb6a",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body className={inter.className}>
        {children}
      </body>
    </html>
  );
}
