import { headers } from "next/headers";
import { authorizeClient } from "@/lib/white-label/access";
import { Newsreader } from "next/font/google";
import "./wallet.css";
import { AppCavosProvider } from "@/components/cavos-provider";
import { Navbar } from "@/components/navbar";

const editorial = Newsreader({subsets:["latin"],style:"italic",variable:"--cash-serif"});

export default async function WalletLayout({children}:{children:React.ReactNode}) {
  const h = await headers();
  const member = await authorizeClient(h.get("host") ?? "", h).catch(() => false as const);
  if (member === false) return <main className="mx-auto max-w-md p-8">
    <h1 className="text-xl font-semibold">Acceso por invitación</h1>
    <p>Verifica tu acceso con el correo autorizado para esta cuenta.</p>
    <a className="underline" href="/cdn-cgi/access/logout">Cambiar de cuenta</a>
  </main>;
  return <div className={`cash-shell relative flex min-h-screen flex-col bg-wallet-surface ${editorial.variable}`}>
    <AppCavosProvider client={member?.view}>
      <Navbar/>
      <main className="flex-1">{children}</main>
    </AppCavosProvider>
  </div>;
}
