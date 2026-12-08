import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=fileURLToPath(new URL("../",import.meta.url)),require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const directory=await mkdtemp(join(tmpdir(),"copby-collection-tests-"));
try{const output=join(directory,"collections.test.cjs");await build({stdin:{contents:'import "./src/lib/collections/pricing.test";',resolveDir:root,loader:"ts"},outfile:output,bundle:true,platform:"node",packages:"external",alias:{"@":join(root,"src")}});execFileSync(process.execPath,["--test",output],{stdio:"inherit",env:{...process.env,NODE_PATH:join(root,"node_modules")}});}finally{await rm(directory,{recursive:true,force:true});}
