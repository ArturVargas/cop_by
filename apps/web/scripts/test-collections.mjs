import {createRequire} from "node:module";
import {mkdtemp,rm,readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=fileURLToPath(new URL("../",import.meta.url)),require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const directory=await mkdtemp(join(tmpdir(),"copby-collection-tests-"));
try{const output=join(directory,"collections.test.cjs");const tests=(await readdir(join(root,"src/lib/collections"))).filter(name=>name.endsWith(".test.ts")).sort();await build({stdin:{contents:tests.map(name=>`import "./src/lib/collections/${name}";`).join("\n"),resolveDir:root,loader:"ts"},outfile:output,bundle:true,platform:"node",packages:"external",alias:{"@":join(root,"src")}});execFileSync(process.execPath,["--test",output],{stdio:"inherit",env:{...process.env,NODE_PATH:join(root,"node_modules")}});}finally{await rm(directory,{recursive:true,force:true});}
