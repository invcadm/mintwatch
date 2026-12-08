import { z } from "zod";

const RPC = (
  process.env.HELIUS_RPC_URL ||
  process.env.SOLANA_RPC_URL ||
  "https://api.mainnet-beta.solana.com"
).trim();

export type MintState = {
  mint: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supply: string;
  decimals: number;
  isInitialized: boolean;
  slot: number | null;
  owner: string | null;
};

export type LargestAccount = {
  address: string;
  uiAmount: number;
  amount: string;
  decimals: number;
};

const RpcResponse = z.object({
  jsonrpc: z.string().optional(),
  id: z.union([z.number(), z.string()]).optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Solana RPC ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const parsed = RpcResponse.parse(await res.json());
  if (parsed.error) throw new Error(`Solana RPC ${parsed.error.code}: ${parsed.error.message}`);
  if (parsed.result === undefined) throw new Error("Solana RPC returned no result");
  return parsed.result;
}

export function solanaRpcHost(): string {
  try {
    return new URL(RPC).host;
  } catch {
    return "invalid-rpc-url";
  }
}

export function isDemoRpc(): boolean {
  return /devnet|testnet/i.test(RPC);
}

export async function fetchMintState(mint: string): Promise<{ raw: unknown; state: MintState }> {
  const raw = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const record = raw as {
    context?: { slot?: number };
    value?: {
      owner?: string;
      data?: { parsed?: { info?: Record<string, unknown> }; program?: string };
    } | null;
  };
  const value = record.value;
  if (!value) throw new Error("Mint account not found on Solana RPC");
  const info = value.data?.parsed?.info;
  if (!info) throw new Error("Mint account is not a parsed SPL token mint");
  return {
    raw,
    state: {
      mint,
      mintAuthority: (info.mintAuthority as string | null | undefined) ?? null,
      freezeAuthority: (info.freezeAuthority as string | null | undefined) ?? null,
      supply: String(info.supply ?? "0"),
      decimals: Number(info.decimals ?? 0),
      isInitialized: Boolean(info.isInitialized),
      slot: record.context?.slot ?? null,
      owner: value.owner ?? null,
    },
  };
}

export async function fetchLargestAccounts(mint: string): Promise<{ raw: unknown; accounts: LargestAccount[] }> {
  const raw = await rpc("getTokenLargestAccounts", [mint]);
  const record = raw as {
    context?: { slot?: number };
    value?: Array<{ address: string; uiAmount?: number | null; amount: string; decimals: number }>;
  };
  const accounts = (record.value ?? []).map((a) => ({
    address: a.address,
    uiAmount: Number(a.uiAmount ?? 0),
    amount: a.amount,
    decimals: a.decimals,
  }));
  return { raw, accounts };
}
