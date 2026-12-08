/**
 * Offline fixtures. Used only when USE_FIXTURES=1 or no CoinGecko key is set,
 * and every evidence row is labelled as a replay. Shapes mirror the live API.
 */

export type FixtureToken = {
  mint: string;
  name: string;
  symbol: string;
  decimals: number;
  price: number;
  liquidity: number;
  fdv: number;
  volume24h: number;
  top10: number;
  top1: number;
  holders: number;
  gtScore: number;
  devHolding: number;
  change1h: number;
  change24h: number;
  pool: string;
  poolName: string;
};

export const FIXTURE_TOKENS: FixtureToken[] = [
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    name: "Bonk",
    symbol: "BONK",
    decimals: 5,
    price: 0.0000019447,
    liquidity: 1_299_274,
    fdv: 171_119_876,
    volume24h: 850_815,
    top10: 41.04,
    top1: 10.4,
    holders: 1_015_291,
    gtScore: 56.9,
    devHolding: 0,
    change1h: 0.36,
    change24h: -3.67,
    pool: "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9",
    poolName: "BONK / SOL",
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    name: "dogwifhat",
    symbol: "WIF",
    decimals: 6,
    price: 0.412,
    liquidity: 8_540_000,
    fdv: 412_000_000,
    volume24h: 22_400_000,
    top10: 38.2,
    top1: 9.1,
    holders: 248_910,
    gtScore: 62.4,
    devHolding: 2.1,
    change1h: -1.2,
    change24h: 4.8,
    pool: "EP2ib6dYdEeqD8MfE2ezHCxeRTBxrJhE8p9p1w7b2F1e",
    poolName: "WIF / USDC",
  },
  {
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    name: "Jupiter",
    symbol: "JUP",
    decimals: 6,
    price: 0.281,
    liquidity: 12_900_000,
    fdv: 2_110_000_000,
    volume24h: 48_200_000,
    top10: 51.6,
    top1: 18.4,
    holders: 802_341,
    gtScore: 71.2,
    devHolding: 4.6,
    change1h: 0.7,
    change24h: 2.1,
    pool: "Hr9x5Y2e4kA7uQxW1vU8zYbE3nR6pC2mT4sK9fL8dG1",
    poolName: "JUP / USDC",
  },
];

export function fixtureToken(mint: string): FixtureToken | undefined {
  return FIXTURE_TOKENS.find((t) => t.mint === mint);
}

function isoAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

export function fixtureInfo(t: FixtureToken): unknown {
  return {
    data: {
      id: `solana_${t.mint}`,
      type: "token",
      attributes: {
        address: t.mint,
        name: t.name,
        symbol: t.symbol,
        decimals: t.decimals,
        image_url: null,
        gt_score: t.gtScore,
        gt_verified: t.gtScore > 50,
        holders: {
          count: t.holders,
          distribution_percentage: {
            top_10: t.top10.toFixed(4),
            "11_20": (t.top10 * 0.24).toFixed(4),
            "21_40": (t.top10 * 0.27).toFixed(4),
            rest: (100 - t.top10 * 1.51).toFixed(4),
          },
          last_updated: isoAgo(0.1),
        },
        mint_authority: "no",
        freeze_authority: "no",
        is_honeypot: "unknown",
        developer_address: "ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG",
        developer_holding_percentage: String(t.devHolding),
      },
    },
    _fixture: true,
  };
}

export function fixtureData(t: FixtureToken): unknown {
  return {
    data: {
      id: `solana_${t.mint}`,
      type: "token",
      attributes: {
        address: t.mint,
        name: t.name,
        symbol: t.symbol,
        decimals: t.decimals,
        image_url: null,
        price_usd: String(t.price),
        fdv_usd: String(t.fdv),
        market_cap_usd: String(t.fdv * 0.92),
        total_reserve_in_usd: String(t.liquidity),
        total_supply: String(1_000_000_000),
        volume_usd: { h24: String(t.volume24h) },
      },
    },
    _fixture: true,
  };
}

export function fixtureHolders(t: FixtureToken): unknown {
  const holders = Array.from({ length: 10 }, (_, i) => ({
    rank: i + 1,
    address: `FixtureHolder${String(i + 1).padStart(9, "0")}xxxxxxxxxxxxxxxx`,
    label: null,
    amount: String((t.top10 / 100) * 1_000_000_000 * (0.42 / (i + 1))),
    percentage: (t.top10 * (0.42 / (i + 1))).toFixed(4),
    value: String(t.price * 1_000_000_000 * 0.42 * (t.top10 / 100 / (i + 1))),
  }));
  return { data: { id: `solana_${t.mint}`, type: "top_holder", attributes: { last_updated_at: isoAgo(0.1), holders } }, _fixture: true };
}

export function fixturePools(t: FixtureToken): unknown {
  const attributes = (reserve: number, name: string, address: string, change1h: number, change24h: number) => ({
    base_token_price_usd: String(t.price),
    address,
    name,
    pool_created_at: isoAgo(24 * 90),
    reserve_in_usd: String(reserve),
    price_change_percentage: { h1: String(change1h), h24: String(change24h) },
    volume_usd: { h24: String(t.volume24h * (reserve / t.liquidity)) },
    transactions: { h24: { buys: 4200, sells: 3800 } },
  });
  return {
    data: [
      {
        id: `solana_${t.pool}`,
        type: "pool",
        attributes: attributes(t.liquidity * 0.62, t.poolName, t.pool, t.change1h, t.change24h),
        relationships: { dex: { data: { id: "orca", type: "dex" } } },
      },
      {
        id: `solana_fixture_secondary`,
        type: "pool",
        attributes: attributes(t.liquidity * 0.38, `${t.symbol} / SOL`, `${t.pool.slice(0, 20)}secondary`, t.change1h - 0.1, t.change24h),
        relationships: { dex: { data: { id: "raydium", type: "dex" } } },
      },
    ],
    _fixture: true,
  };
}

export function fixtureOhlcv(t: FixtureToken): unknown {
  const list: number[][] = [];
  for (let i = 23; i >= 0; i--) {
    const drift = t.change1h * (23 - i) * 0.0008;
    const close = t.price * (1 + drift / 100 + Math.sin(i / 3) * 0.0012);
    list.push([Math.floor((Date.now() - i * 3_600_000) / 1000), close * 0.998, close * 1.003, close * 0.997, close, 4200 + i * 37]);
  }
  return { data: { id: "fixture_ohlcv", type: "ohlcv_request_response", attributes: { ohlcv_list: list } }, _fixture: true };
}

export function fixtureHoldersChart(t: FixtureToken): unknown {
  const list: [string, number][] = [];
  for (let i = 7; i >= 0; i--) {
    list.push([isoAgo(i * 24), Math.round(t.holders * (1 - i * 0.0004))]);
  }
  return { data: { id: "fixture_chart", type: "token_holders_snapshot", attributes: { token_holders_list: list } }, _fixture: true };
}

export function fixtureSimplePrice(t: FixtureToken): unknown {
  return { [t.mint]: { usd: t.price * 1.001, last_updated_at: Math.floor(Date.now() / 1000) }, _fixture: true };
}

export function fixtureMintState(t: FixtureToken, authority: string | null = null): unknown {
  return {
    context: { slot: 480_000_000 },
    value: {
      owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      data: {
        program: "spl-token",
        parsed: {
          type: "mint",
          info: {
            decimals: t.decimals,
            freezeAuthority: null,
            isInitialized: true,
            mintAuthority: authority,
            supply: "1000000000000000",
          },
        },
        space: 82,
      },
    },
  };
}

export function fixtureLargestAccounts(t: FixtureToken): unknown {
  const accounts = Array.from({ length: 10 }, (_, i) => ({
    address: `FixtureLargest${String(i).padStart(10, "0")}xxxxxxxxxxxxxxxx`,
    uiAmount: (t.top10 / 100) * 1_000_000_000 * (0.42 / (i + 1)),
    decimals: t.decimals,
    amount: String(Math.round((t.top10 / 100) * 1_000_000_000 * (0.42 / (i + 1)) * 10 ** t.decimals)),
  }));
  return { context: { slot: 480_000_001 }, value: accounts };
}
