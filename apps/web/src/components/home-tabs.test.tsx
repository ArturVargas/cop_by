import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeTabs } from "./home-tabs";
test("merchant link appears only when enabled and keeps the three wallet tabs",()=>{
  const hidden=renderToStaticMarkup(<HomeTabs id="test-actions" active="enviar" onChange={()=>undefined}/>);
  assert.equal((hidden.match(/role="tab"/g)??[]).length,3);
  assert.ok(!hidden.includes("Cobrar"));
  const enabled=renderToStaticMarkup(<HomeTabs id="test-actions" active="enviar" collectEnabled onChange={()=>undefined}/>);
  assert.equal((enabled.match(/role="tab"/g)??[]).length,3);
  assert.match(enabled,/href="\/collections\/merchant"/);
  assert.ok(enabled.includes("Cobrar"));
});
