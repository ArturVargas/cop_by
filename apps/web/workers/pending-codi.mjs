export const pendingMxn = `
  SELECT p.id, o.mxn_cents
  FROM collection_payments p JOIN collection_orders o ON o.id=p.order_id
  WHERE p.liquidation_due=1 AND o.mode='MXN' AND o.state='settling' AND p.state='settling'
    AND p.accepted_hash IS NOT NULL AND p.contract_id IS NOT NULL
    AND p.contract_id=o.escrow_id AND o.owner_id=p.merchant_owner
    AND o.payer=p.payer
  ORDER BY p.updated_at, p.id`;

