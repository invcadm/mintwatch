import fs from "node:fs";
import path from "node:path";
import type { PublicKey as PublicKeyType, TransactionInstruction as InstructionType } from "@solana/web3.js";
import { loadEnv } from "../src/lib/env";

loadEnv();

/**
 * Real devnet authority-rotation demo, using only @solana/web3.js.
 *
 *   npm run demo:rotate-authority          # create if needed, then rotate A → B
 *   npm run demo:rotate-authority -- init  # create + baseline scan only
 *
 * No token supply is minted. The point is a real SPL mint whose mint authority
 * changes, which the watchdog can read over RPC.
 */
const RPC = process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
const DIR = path.join(process.cwd(), ".demo");
const PAYER_FILE = path.join(DIR, "payer.json");
const MINT_FILE = path.join(DIR, "mint.json");
const AUTHORITY_FILE = path.join(DIR, "authority.json");
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

const { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction, sendAndConfirmTransaction } =
  await import("@solana/web3.js");
const { upsertToken, getTokenRow } = await import("../src/lib/db/queries");
const { scanToken } = await import("../src/lib/scanner");

function readKeypair(file: string): InstanceType<typeof Keypair> | null {
  if (!fs.existsSync(file)) return null;
  try {
    const secret = JSON.parse(fs.readFileSync(file, "utf8")) as number[];
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  } catch {
    return null;
  }
}

function saveKeypair(file: string, kp: InstanceType<typeof Keypair>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)));
}

async function ensurePayer(connection: InstanceType<typeof Connection>): Promise<InstanceType<typeof Keypair>> {
  let payer = readKeypair(PAYER_FILE);
  if (!payer) {
    payer = Keypair.generate();
    saveKeypair(PAYER_FILE, payer);
    console.log(`[devnet] generated payer ${payer.publicKey.toBase58()}`);
  }
  const balance = await connection.getBalance(payer.publicKey);
  if (balance >= 0.2 * LAMPORTS_PER_SOL) return payer;
  console.log(`[devnet] balance ${balance / LAMPORTS_PER_SOL} SOL — requesting airdrop…`);
  try {
    const sig = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
    console.log(`[devnet] airdrop confirmed ${sig}`);
  } catch (err) {
    console.error(
      `[devnet] airdrop failed: ${err instanceof Error ? err.message : String(err)}\n` +
        `Fund ${payer.publicKey.toBase58()} with devnet SOL and rerun. File: ${PAYER_FILE}`,
    );
    process.exit(1);
  }
  return payer;
}

function initializeMintInstruction(mint: PublicKeyType, authority: PublicKeyType, decimals: number): InstructionType {
  const data = Buffer.alloc(67);
  data.writeUInt8(0, 0); // InitializeMint
  data.writeUInt8(decimals, 1);
  authority.toBuffer().copy(data, 2);
  data.writeUInt8(0, 34); // freeze authority: none
  return new TransactionInstruction({
    programId: new PublicKey(TOKEN_PROGRAM_ID),
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function setMintAuthorityInstruction(mint: PublicKeyType, current: PublicKeyType, next: PublicKeyType): InstructionType {
  const data = Buffer.alloc(35);
  data.writeUInt8(6, 0); // SetAuthority
  data.writeUInt8(0, 1); // AuthorityType.MintTokens
  data.writeUInt8(1, 2); // Some(new authority)
  next.toBuffer().copy(data, 3);
  return new TransactionInstruction({
    programId: new PublicKey(TOKEN_PROGRAM_ID),
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: current, isSigner: true, isWritable: false },
    ],
    data,
  });
}

async function init(connection: InstanceType<typeof Connection>, payer: InstanceType<typeof Keypair>): Promise<string> {
  if (fs.existsSync(MINT_FILE)) {
    const existing = JSON.parse(fs.readFileSync(MINT_FILE, "utf8")) as { mint: string };
    console.log(`[devnet] mint already exists ${existing.mint}`);
    await upsertToken({
      mint: existing.mint,
      symbol: "MWDEV",
      name: "MintWatch Devnet Token",
      decimals: 6,
      sourceMode: "rpc",
      isDemo: true,
    });
    const scan = await scanToken(existing.mint, { reason: "devnet-init" });
    console.log(`[devnet] baseline scan ok=${scan.ok} risk=${scan.riskScore}`);
    return existing.mint;
  }

  const mintKeypair = Keypair.generate();
  const mint = mintKeypair.publicKey;
  const rent = await connection.getMinimumBalanceForRentExemption(82);
  console.log("[devnet] creating a 6-decimal SPL mint with payer as mint authority…");
  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: mint,
      lamports: rent,
      space: 82,
      programId: new PublicKey(TOKEN_PROGRAM_ID),
    }),
    initializeMintInstruction(mint, payer.publicKey, 6),
  );
  const signature = await sendAndConfirmTransaction(connection, tx, [payer, mintKeypair], { commitment: "confirmed" });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(MINT_FILE, JSON.stringify({ mint: mint.toBase58(), signature, createdAt: Date.now() }, null, 2));

  await upsertToken({
    mint: mint.toBase58(),
    symbol: "MWDEV",
    name: "MintWatch Devnet Token",
    decimals: 6,
    sourceMode: "rpc",
    isDemo: true,
  });
  console.log(`[devnet] mint ${mint.toBase58()} initialized`);
  console.log(`[devnet] explorer https://explorer.solana.com/address/${mint.toBase58()}?cluster=devnet`);
  const scan = await scanToken(mint.toBase58(), { reason: "devnet-init" });
  console.log(`[devnet] baseline scan ok=${scan.ok} risk=${scan.riskScore} incidents=${scan.incidents.length}`);
  return mint.toBase58();
}

async function rotate(connection: InstanceType<typeof Connection>, payer: InstanceType<typeof Keypair>, mintAddress: string): Promise<void> {
  const mint = new PublicKey(mintAddress);
  const next = Keypair.generate();
  saveKeypair(AUTHORITY_FILE, next);
  console.log(`[devnet] rotating mint authority ${payer.publicKey.toBase58()} → ${next.publicKey.toBase58()}`);
  const tx = new Transaction().add(setMintAuthorityInstruction(mint, payer.publicKey, next.publicKey));
  tx.feePayer = payer.publicKey;
  const sig = await sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" });
  console.log(`[devnet] rotation tx ${sig}`);
  console.log(`[devnet] explorer https://explorer.solana.com/tx/${sig}?cluster=devnet`);

  const scan = await scanToken(mintAddress, { reason: "devnet-rotate" });
  console.log(`[devnet] scan ok=${scan.ok} risk=${scan.riskScore} incidents=${scan.incidents.length}`);
  for (const incident of scan.incidents) {
    console.log(`[devnet] incident ${incident.severity} ${incident.title} → /incidents/${incident.id}`);
  }
  const row = await getTokenRow(mintAddress);
  if (row) console.log(`[devnet] watching ${row.symbol} (${row.mint}) — the worker will re-scan every minute`);
}

const arg = process.argv[2] ?? "rotate";
const connection = new Connection(RPC, "confirmed");
console.log(`[devnet] rpc ${new URL(RPC).host}`);
const payer = await ensurePayer(connection);
const mintAddress = await init(connection, payer);
if (arg !== "init") {
  await rotate(connection, payer, mintAddress);
} else {
  console.log("[devnet] baseline stored. Run `npm run demo:rotate-authority` to rotate the authority.");
}
process.exit(0);
