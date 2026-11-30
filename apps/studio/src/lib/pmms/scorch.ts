import { PublicKey } from '@solana/web3.js';
import type { FeaturedAccounts, FeaturedProtocol } from '../featured-accounts';
import type { PmmFairValueAdapter, PmmMarketOption } from '../pmm-fair-value';
import { listedSymbol, parseDecimalPrice, readDecimals, readPubkey, rpcResult, TEN, ZERO } from '../pmm-price';

const SOL = {
  symbol: 'SOL',
  mint: 'So11111111111111111111111111111111111111112',
  asset: '85Etk23kFtyt265MQjyUgzJYZ7u5o2EVNdjDmuNySbGi',
  vault: '44GW6aFire4Fd72h4QqjenNKrQLjfnApHhWYXo3S1gvp',
} as const;
const USDC = {
  symbol: 'USDC',
  mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  asset: 'DmocjvFXp75asezCDKVNH2qaXbjrV7VeQk4aLZaPF88E',
  vault: '34WpFzQ1WE2nDLLEKJuvCXxapL7ak6CigJS8Ks5NDo5K',
} as const;
const USDT = {
  symbol: 'USDT',
  mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  asset: '9UmAmvtBZrS1Er85MC2DzTyHR522XJqA1EpHQNPLhX5F',
  vault: 'qZGfSMBqqCK7jFUdBDCVk7uHHgP67WDRD6kTt84gGK2',
} as const;
const CBBTC = {
  symbol: 'cbBTC',
  mint: 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij',
  asset: '3yxUv32cBvxeVD426HnhzSxGAwBi4FawC2ppr4D43bmZ',
  vault: 'PuvUCGw3n44ACzJeYBhJVhHDeKH3cqTRsWDoU9uFhBj',
} as const;
const PUMP = {
  symbol: 'PUMP',
  mint: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
  asset: '6YBK7CsGp2UjNm9hkYeFgCwbXcEBEnXoZUm5k7LQCU1F',
  vault: 'z75N5MpPZ2vFSFtSt13zwYtyB2R9QW99r3HiLaQdqNc',
} as const;

/** The Scorch pairs Studio offers as shortcuts; any other Scorch account can be typed instead. */
export const SCORCH_FEATURED_PAIRS = [
  { id: 'sol-usdc', label: 'SOL / USDC', pair: 'FnhxUP3dcQbypCUmGWw55ijxPBxifPT558UQSCYDfcCU', base: SOL, quote: USDC },
  { id: 'sol-usdt', label: 'SOL / USDT', pair: 'GUoa6mRgTyoE8NgXEyLnYXMWdS71KrcXG2nnx9u41Fmd', base: SOL, quote: USDT },
  {
    id: 'cbbtc-usdc',
    label: 'cbBTC / USDC',
    pair: 'HanL3P4AKBCoug2n9sQxq9j2uqPQPqfV3C5qAZHRzoMq',
    base: CBBTC,
    quote: USDC,
  },
  {
    id: 'pump-usdc',
    label: 'PUMP / USDC',
    pair: 'DHoHTziHqV78PYb72yoXD7r2acV4X8XNo3Fq9wYXYesb',
    base: PUMP,
    quote: USDC,
  },
] as const;

/** One asset account and one vault per token, shared by every Scorch pair of that token. */
export const SCORCH_FEATURED_TOKENS = [SOL, USDC, USDT, CBBTC, PUMP] as const;

const scorchPairs: FeaturedAccounts = {
  label: 'Scorch pair',
  description: 'Pick a featured pair or type any Scorch pair address.',
  options: SCORCH_FEATURED_PAIRS.map((pair) => ({
    id: pair.id,
    label: pair.label,
    value: pair.pair,
    description: 'Pair account',
  })),
};

const scorchAssets: FeaturedAccounts = {
  label: 'Scorch asset',
  description: 'Pick a featured token or type any Scorch asset account address. It applies to every pair of the token.',
  options: SCORCH_FEATURED_TOKENS.map((token) => ({
    id: token.symbol.toLowerCase(),
    label: token.symbol,
    value: token.asset,
    description: 'Asset account',
  })),
};

const scorchVaults: FeaturedAccounts = {
  label: 'Scorch vault',
  description: 'Pick a featured vault or type any Scorch vault address. It pays out on every pair of the token.',
  options: SCORCH_FEATURED_TOKENS.map((token) => ({
    id: token.symbol.toLowerCase(),
    label: `${token.symbol} vault`,
    value: token.vault,
    description: 'Vault token account',
  })),
};

export const SCORCH_FEATURED: FeaturedProtocol = {
  protocol: 'scorch',
  templates: {
    'scorch-asset-spread': scorchAssets,
    'scorch-asset-size-impact': scorchAssets,
    'scorch-price-band': scorchAssets,
    'scorch-asset-status': scorchAssets,
    'scorch-pair-spread': scorchPairs,
    'scorch-pair-size-impact': scorchPairs,
    'scorch-pair-status': scorchPairs,
    'scorch-vault-balance': scorchVaults,
  },
  aiContext: () =>
    [
      'Featured Scorch accounts available in Studio:',
      ...SCORCH_FEATURED_PAIRS.map((pair) => `- ${pair.label}: pair ${pair.pair}.`),
      ...SCORCH_FEATURED_TOKENS.map((token) => `- ${token.symbol}: asset ${token.asset}; vault ${token.vault}.`),
    ].join('\n'),
};

const SCORCH_CORE = 'ojh19ojaKduoJZuaJADhcVGp4xt1TcdAvZmpVsCorch';
const SCORCH_ORACLE = 'HLixVmXdBqzP1sXT9au4BHcvUjDgx5ev16cEJdd9tUSM';
const ASSET = { size: 624, tag: 1 };
const PAIR = { size: 658, tag: 2 };
const ORACLE_SIZE = 4144;
const ORACLE_ROWS = 96;
// The oracle stores rotl(plain XOR key, 17); the template takes plain × 2^17 and stays exact below 2^47.
const PRICE_KEY = BigInt('0xf661df233bafd080');
const U64_MAX = BigInt('0xffffffffffffffff');
const PRICE_SHIFT = BigInt(17);
const PLAIN_LIMIT = BigInt(2) ** BigInt(47);
const TWO_POW_80 = BigInt(2) ** BigInt(80);

type RpcAccount = { owner: string; data: [string, string] } | null;

const base64Bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const readU64 = (data: Uint8Array, offset: number) =>
  new DataView(data.buffer, data.byteOffset).getBigUint64(offset, true);
const readPlainPrice = (stored: bigint) =>
  (((stored >> PRICE_SHIFT) | (stored << (BigInt(64) - PRICE_SHIFT))) & U64_MAX) ^ PRICE_KEY;

const coreAccount = (account: RpcAccount, kind: { size: number; tag?: number }) => {
  const data = account?.owner === SCORCH_CORE ? base64Bytes(account.data[0]) : null;
  return data?.length === kind.size && (kind.tag === undefined || data[0] === kind.tag) ? data : null;
};

async function readAsset(rpcUrl: string, mint: string) {
  const accounts = await rpcResult<{ pubkey: string }[]>(rpcUrl, 'getProgramAccounts', [
    SCORCH_CORE,
    { encoding: 'base64', filters: [{ dataSize: ASSET.size }, { memcmp: { offset: 16, bytes: mint } }] },
  ]);
  const address = accounts.length === 1 ? accounts[0].pubkey : null;
  // A read of the account itself loads it into the local VM, where an override that does not fetch finds it.
  const read = address
    ? await rpcResult<{ value: RpcAccount }>(rpcUrl, 'getAccountInfo', [address, { encoding: 'base64' }])
    : null;
  const data = read ? coreAccount(read.value, ASSET) : null;
  if (!address || !data) throw new Error(`Scorch lists no asset account for the mint ${mint}`);
  const index = data[14] | (data[15] << 8);
  if (index >= ORACLE_ROWS) throw new Error(`The asset index ${index} of the mint ${mint} has no oracle row`);
  return { address, index, decimals: data[615] };
}

// Reads a pair's two mints, each token's asset index and decimals from its asset account, and the
// oracle rows the conversion needs: the base token's scale and the quote token's price and scale.
export async function readScorchMarket(
  rpcUrl: string,
  address: string,
  listed: PmmMarketOption[]
): Promise<PmmMarketOption> {
  const { value } = await rpcResult<{ value: RpcAccount }>(rpcUrl, 'getAccountInfo', [address, { encoding: 'base64' }]);
  const pair = coreAccount(value, PAIR);
  if (!pair) throw new Error(`${address} is not a Scorch pair account`);
  const [base, quote] = [16, 82].map((offset) => new PublicKey(pair.slice(offset, offset + 32)).toBase58());

  const [baseAsset, quoteAsset, oracleAccount] = await Promise.all([
    readAsset(rpcUrl, base),
    readAsset(rpcUrl, quote),
    rpcResult<{ value: RpcAccount }>(rpcUrl, 'getAccountInfo', [SCORCH_ORACLE, { encoding: 'base64' }]),
  ]);
  const oracle = coreAccount(oracleAccount.value, { size: ORACLE_SIZE });
  if (!oracle) throw new Error(`${SCORCH_ORACLE} is not the Scorch oracle on this surfnet`);
  const row = (index: number) => 210 + 32 * index;
  const baseScale = readU64(oracle, row(baseAsset.index) + 8);
  const quoteScale = readU64(oracle, row(quoteAsset.index) + 8);
  const quotePrice = readPlainPrice(readU64(oracle, row(quoteAsset.index)));
  if (baseScale === ZERO || quoteScale === ZERO || quotePrice === ZERO) {
    throw new Error(`The Scorch oracle has no live price for the tokens of ${address}`);
  }

  const [baseSymbol, quoteSymbol] = [base, quote].map((mint) => listedSymbol(mint, listed));
  return {
    label: `${baseSymbol} / ${quoteSymbol}`,
    value: address,
    metadata: {
      pair: `${baseSymbol}/${quoteSymbol}`,
      base_mint: base,
      quote_mint: quote,
      base_asset: baseAsset.address,
      base_index: baseAsset.index,
      base_decimals: baseAsset.decimals,
      base_scale: baseScale,
      quote_decimals: quoteAsset.decimals,
      quote_scale: quoteScale,
      quote_price: quotePrice,
    },
  };
}

const readPositive = (market: PmmMarketOption, key: string): bigint => {
  const value = market.metadata?.[key];
  if (typeof value !== 'bigint' || value <= ZERO) {
    throw new Error(`Market ${market.label} has no ${key} in its metadata`);
  }
  return value;
};

// A token's USD per whole token is plain × 10^decimals / (scale × 10^10). Pricing the base at `price`
// quote tokens gives plain_b = price × plain_q × 10^dec_q × scale_b / (scale_q × 10^dec_b), rounded.
export function scorchPlainPrice(price: string, market: PmmMarketOption): bigint {
  const { digits, scale } = parseDecimalPrice(price);
  const numerator =
    digits *
    readPositive(market, 'quote_price') *
    TEN ** BigInt(readDecimals(market, 'quote_decimals')) *
    readPositive(market, 'base_scale');
  const denominator =
    TEN ** BigInt(scale) * readPositive(market, 'quote_scale') * TEN ** BigInt(readDecimals(market, 'base_decimals'));
  const plain = (BigInt(2) * numerator + denominator) / (BigInt(2) * denominator);
  if (plain === ZERO) throw new Error('Price is too small for Scorch');
  if (plain >= PLAIN_LIMIT) throw new Error('Price is too large for Scorch');
  return plain;
}

// Scorch refuses fills more than a band away from the tokens' reference prices, so the reference
// moves with the price: USD per whole token × 2^80.
export function scorchReferencePrice(plain: bigint, market: PmmMarketOption): bigint {
  const numerator = plain * TEN ** BigInt(readDecimals(market, 'base_decimals')) * TWO_POW_80;
  const denominator = readPositive(market, 'base_scale') * TEN ** BigInt(10);
  return (BigInt(2) * numerator + denominator) / (BigInt(2) * denominator);
}

export const SCORCH_FAIR_VALUE: PmmFairValueAdapter = {
  protocol: 'scorch',
  label: 'Scorch',
  marketTemplateId: 'scorch-oracle-price',
  note: 'Scorch keeps one price per token, so this moves every Scorch pair of the first token, and its reference price with it.',
  readsMarketWhenBuilt: true,
  markets: SCORCH_FEATURED_PAIRS.map((pair) => ({
    label: pair.label,
    value: pair.pair,
    metadata: {
      pair: `${pair.base.symbol}/${pair.quote.symbol}`,
      base_mint: pair.base.mint,
      quote_mint: pair.quote.mint,
    },
  })),
  buildOverrides: (market, price) => {
    const plain = scorchPlainPrice(price, market);
    return [
      {
        templateId: 'scorch-oracle-price',
        label: 'Scorch oracle price',
        account: { pubkey: SCORCH_ORACLE },
        values: { [`prices.${readDecimals(market, 'base_index')}.price`]: plain << PRICE_SHIFT },
      },
      // A u128 past u64 is read only from a decimal string.
      {
        templateId: 'scorch-price-band',
        label: 'Scorch reference price',
        account: { pubkey: readPubkey(market, 'base_asset') },
        values: { reference_price: scorchReferencePrice(plain, market).toString() },
      },
    ];
  },
  readMarket: readScorchMarket,
};
