export const BANK_EVIDENCE_MAX_BYTES = 512 * 1024;

export type BankEvidence = {
  kind: "png" | "jpg" | "pdf";
  data: string;
};
