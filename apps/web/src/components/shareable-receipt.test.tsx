import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ShareableReceipt, type StellarReceiptData } from "./shareable-receipt";

const receipt: StellarReceiptData = {
  variant: "stellar-transfer",
  amount: "0.1234567",
  completedAt: "2026-11-25T18:00:00.000Z",
  network: "testnet",
  senderAddress: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  recipientAddress: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  recipientAlias: "Ana",
  memo: "Demo",
  txHash: "c081f56eefbd7851dd115ae5a1b00af277aabd32e66858585ada59b215c17ba0",
};

test("Stellar receipts preserve all seven amount decimals and identify test funds", () => {
  const html = renderToStaticMarkup(<ShareableReceipt data={receipt} />);
  assert.match(html, /0,1234567/);
  assert.match(html, /USDC/);
  assert.match(html, /Stellar Testnet/);
  assert.match(html, /Fondos de prueba/);
  assert.doesNotMatch(html, /pesos|COPm/);
});

test("Stellar receipts retain full verification details and distinguish mainnet", () => {
  const html = renderToStaticMarkup(
    <ShareableReceipt data={{ ...receipt, amount: "1", network: "mainnet" }} />
  );
  assert.match(html, /Stellar Mainnet/);
  assert.doesNotMatch(html, /Fondos de prueba/);
  assert.ok(html.includes(receipt.senderAddress));
  assert.ok(html.includes(receipt.recipientAddress));
  assert.ok(html.includes(receipt.txHash));
  assert.match(html, /Ana/);
  assert.match(html, /Demo/);
});

test("existing COPm receipts retain their peso amount", () => {
  const html = renderToStaticMarkup(
    <ShareableReceipt data={{
      variant: "transfer",
      amountLabel: "Enviaste",
      title: "Envío completado",
      receivedCopm: "1234.5",
      txHash: "0x1234567890abcdef",
    }} />
  );
  assert.match(html, /1,234\.5/);
  assert.match(html, /pesos/);
  assert.doesNotMatch(html, /Stellar/);
});

test("large Stellar amounts retain seven decimals without floating point rounding", () => {
  const html = renderToStaticMarkup(<ShareableReceipt data={{ ...receipt, amount: "922337203685.4775807" }} />);
  assert.match(html, /922\.337\.203\.685,4775807/);
});

test("claimable receipts describe a reservation instead of asserting receipt of funds", () => {
  const html = renderToStaticMarkup(<ShareableReceipt data={{ ...receipt, direction: "received", delivery: "claimable" }} />);
  assert.match(html, /Saldo reclamable creado/);
  assert.match(html, /Monto reservado/);
  assert.doesNotMatch(html, /USDC recibido|Recibiste|Envío completado/);
});


import { formatUsdcAmountLabel } from "../lib/format-usdc";
test("USDC balance labels show exactly two decimals without rounding the transfer value", () => {
  const format = formatUsdcAmountLabel;
  assert.equal(format("15.0000000"), "15.00");
  assert.equal(format("0.1234567"), "0.12");
  assert.equal(format("1.0050000"), "1.01");
  assert.equal(format("922337203685.4775807"), "922337203685.48");
});

import { formatUsdcInputAmount } from "../lib/format-usdc";
test("USDC inputs remove zero padding while preserving spendable precision", () => {
  const format = formatUsdcInputAmount;
  assert.equal(format("15.0000000"), "15.00");
  assert.equal(format("15"), "15.00");
  assert.equal(format("15.2300000"), "15.23");
  assert.equal(format("0.1234567"), "0.1234567");
  assert.equal(format("0.0000001"), "0.0000001");
});

import { normalizeUsdcInput } from "../lib/format-usdc";
test("USDC inputs read a decimal comma instead of dropping it", () => {
  assert.equal(normalizeUsdcInput("1,5"), "1.5");
  assert.equal(normalizeUsdcInput("0,25"), "0.25");
  assert.equal(normalizeUsdcInput("12.34"), "12.34");
  assert.equal(normalizeUsdcInput(" 7 USDC"), "7");
  assert.equal(normalizeUsdcInput("1.234,5"), "1.234.5");
});


test("a bank receipt gives the fiat payout priority and retains an exact secondary commission",()=>{
 const bank={state:"paid",currency:"COP",fiatAmount:"4000",commission:"0.012",total:"1.212",recipientName:"María Pérez",keyMasked:"***1234"};
 const html=renderToStaticMarkup(<ShareableReceipt data={{...receipt,amount:"1.20",bankPayment:bank} as any}/>);
 assert.match(html,/Pago completado/);assert.match(html,/4\.000/);assert.match(html,/COP/);assert.match(html,/Comisión COP By/);assert.match(html,/0,012/);assert.match(html,/1,212/);assert.match(html,/María Pérez/);
 const pending=renderToStaticMarkup(<ShareableReceipt data={{...receipt,amount:"1.20",bankPayment:{...bank,state:"processing"}} as any}/>);
 assert.doesNotMatch(pending,/Pago completado|Recibió/);assert.match(pending,/proceso/);
 const failed=renderToStaticMarkup(<ShareableReceipt data={{...receipt,bankPayment:{...bank,state:"failed"}} as any}/>);assert.match(failed,/Pago no completado/);
});


test("SPEI receipts show MXN payout with separate exact USDC commission",()=>{
 const html=renderToStaticMarkup(<ShareableReceipt data={{...receipt,amount:"3",bankPayment:{state:"paid",currency:"MXN",fiatAmount:"50",commission:"0.03",total:"3.03",recipientName:"Nombre Apellido",keyMasked:"***9719"}}}/>);
 assert.match(html,/50,00/);assert.match(html,/MXN/);assert.match(html,/Comisión COP By/);assert.match(html,/0,03/);assert.match(html,/3,03/);assert.match(html,/Nombre Apellido/);assert.match(html,/Pago completado/);
});
