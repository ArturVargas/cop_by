import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeTabs } from "./home-tabs";
test("merchant tab appears only when enabled and retains its tab/panel binding",()=>{
  const hidden=renderToStaticMarkup(<HomeTabs id="test-actions" active="enviar" onChange={()=>undefined}/>);
  assert.equal((hidden.match(/role="tab"/g)??[]).length,3);
  const enabled=renderToStaticMarkup(<HomeTabs id="test-actions" active="cobrar" collectEnabled onChange={()=>undefined}/>);
  assert.equal((enabled.match(/role="tab"/g)??[]).length,4);
  assert.match(enabled,/aria-controls="test-actions-panel-cobrar"/);
  assert.ok(enabled.includes("Cobrar"));
});
