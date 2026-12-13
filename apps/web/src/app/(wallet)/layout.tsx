import { AppCavosProvider } from "@/components/cavos-provider";
import { Navbar } from "@/components/navbar";

export default function WalletLayout({children}:{children:React.ReactNode}) {
  return <div className="relative flex min-h-screen flex-col bg-wallet-surface">
    <AppCavosProvider>
      <Navbar/>
      <main className="flex-1">{children}</main>
    </AppCavosProvider>
  </div>;
}
