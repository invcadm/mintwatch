import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { sha256 } from "./hash";
import { MEMO_PROGRAM_ID } from "./notifier";
import type { IncidentClaim, Evidence } from "./types";
import type { IncidentRow } from "./db/queries";

const MEMO_PROGRAM = new PublicKey(MEMO_PROGRAM_ID);

function rpcUrl(): string {
  return process.env.HELIUS_RPC_URL || process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

export function incidentDigest(incident: Pick<IncidentRow, "id" | "fingerprint" | "claims" | "evidence">): string {
  const claims = (incident.claims as IncidentClaim[] | null) ?? [];
  const evidence = (incident.evidence as Evidence[] | null) ?? [];
  return sha256({
    id: incident.id,
    fingerprint: incident.fingerprint,
    claims: claims.map((c) => c.text),
    evidence: evidence.map((e) => e.hash),
  }).slice(0, 24);
}

export function memoFor(incident: Pick<IncidentRow, "id" | "fingerprint" | "claims" | "evidence">): { memo: string; digest: string } {
  const digest = incidentDigest(incident);
  return { memo: `mintwatch:v1:${incident.id}:${digest}`, digest };
}

export async function buildAttestationTransaction(
  incident: Pick<IncidentRow, "id" | "fingerprint" | "claims" | "evidence">,
  wallet: string,
): Promise<{ transaction: string; memo: string; digest: string; cluster: string; blockhash: string }> {
  let payer: PublicKey;
  try {
    payer = new PublicKey(wallet);
  } catch {
    throw new Error("Invalid wallet address");
  }
  const connection = new Connection(rpcUrl(), "confirmed");
  const { memo, digest } = memoFor(incident);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction();
  tx.feePayer = payer;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
      programId: MEMO_PROGRAM,
      data: Buffer.from(memo, "utf8"),
    }),
  );
  const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const cluster = /devnet/i.test(rpcUrl()) ? "devnet" : "mainnet-beta";
  return { transaction: serialized.toString("base64"), memo, digest, cluster, blockhash };
}

export type AttestationCheck = {
  ok: boolean;
  memo: string | null;
  expected: string;
  error?: string;
};

/** Read the transaction back and require the exact incident memo and signer. */
export async function verifyAttestation(
  signature: string,
  incidentId: string,
  expectedMemo?: string,
  expectedSigner?: string,
): Promise<AttestationCheck> {
  const expectedPrefix = expectedMemo ?? `mintwatch:v1:${incidentId}:`;
  const connection = new Connection(rpcUrl(), "confirmed");
  try {
    const tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    if (!tx) return { ok: false, memo: null, expected: expectedPrefix, error: "Transaction not found on RPC." };
    if (expectedSigner) {
      const signers = tx.transaction.message.accountKeys
        .map((key) => {
          if (key && typeof key === "object" && "pubkey" in key) {
            return "signer" in key && key.signer ? String(key.pubkey) : null;
          }
          return null;
        })
        .filter((key): key is string => Boolean(key));
      if (!signers.includes(expectedSigner)) {
        return { ok: false, memo: null, expected: expectedPrefix, error: "Memo transaction was not signed by the prepared wallet." };
      }
    }
    let found: string | null = null;
    for (const ix of tx.transaction.message.instructions) {
      const parsed = ix as unknown as { program?: string; parsed?: unknown };
      if (parsed.program === "spl-memo" && typeof parsed.parsed === "string") {
        found = parsed.parsed;
        break;
      }
      if ("programId" in ix && String(ix.programId) === MEMO_PROGRAM_ID) {
        const data = (ix as unknown as { data?: string }).data;
        if (data) {
          try {
            found = Buffer.from(data, "base64").toString("utf8");
            break;
          } catch {
            // ignore malformed instruction
          }
        }
      }
    }
    if (!found) return { ok: false, memo: null, expected: expectedPrefix, error: "No memo instruction found in transaction." };
    const ok = expectedMemo ? found === expectedMemo : found.startsWith(expectedPrefix);
    return { ok, memo: found, expected: expectedPrefix, error: ok ? undefined : "Memo does not match this incident." };
  } catch (err) {
    return { ok: false, memo: null, expected: expectedPrefix, error: err instanceof Error ? err.message : String(err) };
  }
}
