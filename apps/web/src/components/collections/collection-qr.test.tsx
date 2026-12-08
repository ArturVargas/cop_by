import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { CollectionQrImage } from "./collection-qr";
import { formatCollectionMxn } from "./merchant-collection-flow";
test("collection QR binds the saved payload and exposes a labelled image with a white quiet zone",()=>{
  const first=renderToStaticMarkup(<CollectionQrImage payload="copby:collection:first" amount="100.00"/>);
  const second=renderToStaticMarkup(<CollectionQrImage payload="copby:collection:second" amount="100.00"/>);
  assert.notEqual(first.match(/<path d="([^"]+)"/)?.[1],second.match(/<path d="([^"]+)"/)?.[1]);
  assert.match(first,/QR del cobro de 100.00 MXN/);assert.match(first,/role="img"/);assert.match(first,/fill="#fff"/);
  assert.equal(formatCollectionMxn("9007199254740993.01"),"9,007,199,254,740,993.01");
});
test("oversized provider QR preserves the page and offers a copy fallback instead of throwing",()=>{
  const html=renderToStaticMarkup(<CollectionQrImage payload={"x".repeat(8192)} amount="100.00"/>);
  assert.ok(html.includes("copiar el código"));assert.ok(!html.includes("<svg"));
});
