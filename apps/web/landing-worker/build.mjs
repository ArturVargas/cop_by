// Build only the public pages. Never bundle wallet routes, API handlers or local .env files.
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { join } from "node:path";

const dir = fileURLToPath(new URL(".", import.meta.url));
const cwd = mkdtempSync(join(dir, ".build-"));
const require = createRequire(import.meta.url);
const write = (name, text) => writeFileSync(join(cwd,name),text);
try {
  for (const item of ["app/landing","app/empezar","components/landing"]) {
    cpSync(join(dir,"../src",item),join(cwd,"src",item),{recursive:true});
  }
  mkdirSync(join(cwd,"public/landing"),{recursive:true});
  cpSync(join(dir,"../public/landing/barrio-copby.webp"),join(cwd,"public/landing/barrio-copby.webp"));
  write("next.config.mjs",'export default { output:"export",assetPrefix:"/_copby",images:{unoptimized:true},devIndicators:false };');
  write("tsconfig.json",JSON.stringify({extends:"../../tsconfig.json",compilerOptions:{baseUrl:".",paths:{"@/*":["./src/*"]}},include:["src/**/*.tsx"]}));
  write("src/app/page.tsx",'export {default} from "./landing/page";export const metadata={alternates:{canonical:"https://copby.money/"}};');
  write("src/app/layout.tsx",`import {Inter} from "next/font/google";
import "./base.css";
const inter=Inter({subsets:["latin"]});
export const metadata={title:"COP By | Dólares y pesos digitales en tu wallet",description:"Recibe, envía y paga con dólares y pesos digitales. Haz pagos a cuentas bancarias en Colombia, México y Brasil desde COP By."};
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="es"><body className={inter.className}>{children}</body></html>
}`);
  write("base.css","@tailwind base;");
  execFileSync(process.execPath,[require.resolve("tailwindcss/lib/cli.js"),"-i","base.css","-o","src/app/base.css","--minify"],{cwd,stdio:"inherit"});
  execFileSync(process.execPath,[require.resolve("next/dist/bin/next"),"build"],{cwd,stdio:"inherit"});
  const out=join(cwd,"out");
  mkdirSync(join(out,"_copby"));
  renameSync(join(out,"_next"),join(out,"_copby/_next"));
  const dest=join(dir,"public");
  rmSync(dest,{recursive:true,force:true});
  renameSync(out,dest);
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
