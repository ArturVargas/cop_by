import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import type { RampDatabase } from "../ramp/repository";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";

// Shared with the workerd test: assertions exercise the same SQL/encryption on both engines.
export async function collectionPersistenceContract(db: RampDatabase) {
  const codec = new RampCodec(Buffer.alloc(32, 23).toString("base64"));
  const repository = new D1CollectionRepository(db, codec);
  const now = Date.parse("2026-12-08T12:00:00Z");
  const service = new CollectionService(repository, codec, () => now);
  const alice = { address: Keypair.random().publicKey(), network: "testnet" as const };
  const bob = { address: Keypair.random().publicKey(), network: "testnet" as const };
  const otherNetwork = { ...alice, network: "mainnet" as const };
  const merchant = await service.createMerchant(alice, { name: "Comercio privado", defaultMode: "USDC" });
  assert.equal((await service.createMerchant(alice, { name: "Comercio privado", defaultMode: "USDC" })).id, merchant.id);
  await assert.rejects(() => service.createMerchant(alice, { name: "Otro comercio", defaultMode: "MXN" }), { code: "MERCHANT_EXISTS" });
  assert.equal(await service.merchant(bob), null);
  assert.equal(await service.merchant(otherNetwork), null);
  await assert.rejects(() => service.updateMerchant(bob, merchant.id, 0, { name: "Robo", defaultMode: "MXN" }), { code: "MERCHANT_NOT_FOUND" });

  const input = { mxnAmount: "100.00", concept: "Compra privada", merchantVersion: 0, expiresInMinutes: 15 };
  const race = await Promise.all(Array.from({ length: 8 }, () => service.createOrder(alice, "collection-test-key", input)));
  assert.equal(new Set(race.map(order => order.id)).size, 1);
  const order = race[0];
  assert.equal(order.mxnCents, "10000");
  assert.equal(order.mode, "USDC");
  assert.equal(order.destination.kind, "stellar");
  assert.equal(order.destination.kind === "stellar" && order.destination.address, alice.address);
  assert.equal(order.state, "open"); // Collection exists; no funding API is enabled.
  await assert.rejects(() => service.order(bob, order.id), { code: "ORDER_NOT_FOUND" });
  assert.equal((await service.orders(bob)).length, 0);
  await assert.rejects(() => service.createOrder(alice, "collection-test-key", { ...input, mxnAmount: "101" }), { code: "IDEMPOTENCY_CONFLICT" });
  for (const invalid of ["0", "-1", "1.001", "1e3"]) {
    await assert.rejects(() => service.createOrder(alice, "invalid-amount-key", { ...input, mxnAmount: invalid }));
  }
  await assert.rejects(() => service.createOrder(alice, "invalid-expiry-key", { ...input, expiresInMinutes: 0 }));

  const settings = await service.updateMerchant(alice, merchant.id, 0, { name: "Nuevo nombre", defaultMode: "MXN" });
  assert.equal(settings.version, 1);
  assert.equal((await service.order(alice, order.id)).merchantName, "Comercio privado");
  assert.equal((await service.order(alice, order.id)).mode, "USDC");
  assert.equal((await service.createOrder(alice, "collection-test-key", input)).id, order.id);
  await assert.rejects(() => service.createOrder(alice, "stale-merchant-version", input), { code: "REVISION_CONFLICT" });
  await assert.rejects(() => service.createOrder(alice, "mxn-account-not-active", {...input,merchantVersion:1}), { code: "BANK_ACCOUNT_NOT_READY" });
  await assert.rejects(() => service.updateMerchant(alice, merchant.id, 0, { name: "Viejo", defaultMode: "USDC" }), { code: "REVISION_CONFLICT" });

  const reservation = await Promise.all([
    repository.reservePayer(order.id, 0, "payer-a", now),
    repository.reservePayer(order.id, 0, "payer-b", now),
  ]);
  assert.equal(reservation.filter(Boolean).length, 1);
  const reserved = await repository.order(order.id);
  assert.equal(reserved!.state, "reserved");
  assert.equal(reserved!.payer, "payer-a");
  assert.equal(await repository.reservePayer(order.id, 1, "payer-b", now), false);
  assert.equal(await repository.reservePayer(order.id, 1, "payer-a", order.expiresAt + 1), false);
  // A storage error during the audit trigger must roll back the actual state change too.
  await db.prepare("CREATE TRIGGER collection_test_abort BEFORE INSERT ON collection_audit WHEN NEW.entity_type='order' AND NEW.version=2 BEGIN SELECT RAISE(ABORT,'test audit failure'); END").run();
  await assert.rejects(() => repository.closeUnfunded(order.id, 1, "cancelled", now));
  assert.equal((await repository.order(order.id))!.version, 1);
  await db.prepare("DROP TRIGGER collection_test_abort").run();
  assert.equal(await repository.closeUnfunded(order.id, 1, "cancelled", now), true);
  assert.equal(await repository.reservePayer(order.id, 2, "payer-a", now), false);

  const encrypted = await db.prepare("SELECT encrypted_data FROM collection_orders WHERE id=?1").bind(order.id).first();
  assert.ok(!String(encrypted!.encrypted_data).includes(input.concept));
  const profile = await db.prepare("SELECT encrypted_data FROM collection_merchants WHERE id=?1").bind(merchant.id).first();
  assert.ok(!String(profile!.encrypted_data).includes("Nuevo nombre"));
  const audit = await db.prepare("SELECT COUNT(*) AS count FROM collection_audit WHERE entity_id=?1").bind(order.id).first();
  assert.equal(audit!.count, 3); // Create, winning reservation, successful close; no failed/raced writes.
  await assert.rejects(() => db.prepare("UPDATE collection_orders SET mxn_cents='1' WHERE id=?1").bind(order.id).run());
  await assert.rejects(() => db.prepare("UPDATE collection_audit SET actor='attacker'").run());
  await assert.rejects(() => db.prepare("DELETE FROM collection_audit").run());
  await db.prepare("UPDATE collection_orders SET encrypted_data='tampered' WHERE id=?1").bind(order.id).run();
  await assert.rejects(() => repository.order(order.id));
}
