import { Newsreader } from "next/font/google";
import "./wallet.css";
import { AppCavosProvider } from "@/components/cavos-provider";
import { Navbar } from "@/components/navbar";

const editorial = Newsreader({subsets:["latin"],style:"italic",variable:"--cash-serif"});

export default function WalletLayout({children}:{children:React.ReactNode}) {
  return <div className={`cash-shell relative flex min-h-screen flex-col bg-wallet-surface ${editorial.variable}`}>
    <AppCavosProvider>
      <Navbar/>
      <main className="flex-1">{children}</main>
    </AppCavosProvider>
  </div>;
}
