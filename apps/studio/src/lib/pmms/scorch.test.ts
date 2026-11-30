import { PublicKey } from '@solana/web3.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPmmFairValueScenario, type PmmMarketOption } from '../pmm-fair-value';
import { serializeScenarioJson } from '../scenarios-api';
import { readScorchMarket, SCORCH_FAIR_VALUE, SCORCH_FEATURED_PAIRS, scorchPlainPrice } from './scorch';

const CORE = 'ojh19ojaKduoJZuaJADhcVGp4xt1TcdAvZmpVsCorch';
const ORACLE = 'HLixVmXdBqzP1sXT9au4BHcvUjDgx5ev16cEJdd9tUSM';
const [solUsdc] = SCORCH_FEATURED_PAIRS;

// SOL (9 decimals, row scale 10000) priced in a quote whose row is worth exactly $1:
// plain 1000000 at scale 100 and 6 decimals is 1000000 × 10^6 / (100 × 10^10) = 1 USD per whole token.
const SOL_IN_DOLLARS: PmmMarketOption = {
  label: 'SOL / USDT',
  value: 'pair',
  metadata: {
    pair: 'SOL/USDT',
    base_asset: 'sol-asset',
    base_index: 2,
    base_decimals: 9,
    base_scale: BigInt(10000),
    quote_decimals: 6,
    quote_scale: BigInt(100),
    quote_price: BigInt(1000000),
  },
};

describe('scorchPlainPrice', () => {
  it("reproduces the template's worked example: SOL at $140 is plain 14000000, value 1835008000000", () => {
    const market = SOL_IN_DOLLARS;
    expect(scorchPlainPrice('140', market)).toBe(BigInt(14000000));
    expect(SCORCH_FAIR_VALUE.buildOverrides(market, '140')).toEqual([
      {
        templateId: 'scorch-oracle-price',
        label: 'Scorch oracle price',
        account: { pubkey: ORACLE },
        values: { 'prices.2.price': BigInt('1835008000000') },
      },
      // $140 per SOL × 2^80
      {
        templateId: 'scorch-price-band',
        label: 'Scorch reference price',
        account: { pubkey: 'sol-asset' },
        values: { reference_price: '169249614746048084458864640' },
      },
    ]);
    expect((BigInt(140) * BigInt(2) ** BigInt(80)).toString()).toBe('169249614746048084458864640');
  });

  it('prices cbBTC in a USDC row worth $1.00109, with other decimals and scales', () => {
    const market: PmmMarketOption = {
      label: 'cbBTC / USDC',
      value: 'pair',
      metadata: {
        base_asset: 'cbbtc-asset',
        base_index: 5,
        base_decimals: 8,
        base_scale: BigInt(1),
        quote_decimals: 6,
        quote_scale: BigInt(100),
        quote_price: BigInt(1001090),
      },
    };
    // By hand: 60000.5 × 1001090 × 10^6 × 1 / (100 × 10^8) = 600005 × 1001090 / 10^5
    //   = 600659005450 / 100000 = 6006590.0545, which rounds to 6006590.
    // Check: 6006590 × 10^8 / 10^10 = $60065.90 per cbBTC, and 60000.5 × $1.00109 = $60065.9045.
    expect(scorchPlainPrice('60000.5', market)).toBe(BigInt(6006590));
    // 6006590 × 131072 = 786432000000 + 863764480 = 787295764480
    const [price, reference] = SCORCH_FAIR_VALUE.buildOverrides(market, '60000.5');
    expect(price.values).toEqual({ 'prices.5.price': BigInt('787295764480') });
    // The reference follows the rounded price: 6006590 × 10^8 / 10^10 = $60065.90 = 600659/10 × 2^80.
    expect(reference).toMatchObject({ account: { pubkey: 'cbbtc-asset' } });
    expect(reference.values).toEqual({
      reference_price: ((BigInt(600659) * BigInt(2) ** BigInt(80)) / BigInt(10)).toString(),
    });
  });

  it('rounds half up and rejects a price that rounds to zero', () => {
    expect(scorchPlainPrice('0.000005', SOL_IN_DOLLARS)).toBe(BigInt(1));
    expect(() => scorchPlainPrice('0.000004', SOL_IN_DOLLARS)).toThrow('Price is too small for Scorch');
  });

  it('accepts a plain price just below 2^47 and rejects 2^47', () => {
    expect(scorchPlainPrice('1407374883.55327', SOL_IN_DOLLARS)).toBe(BigInt(2) ** BigInt(47) - BigInt(1));
    expect(() => scorchPlainPrice('1407374883.55328', SOL_IN_DOLLARS)).toThrow('Price is too large for Scorch');
  });

  it('keeps a value past 2^53 exact through the scenario and its JSON', () => {
    const scenario = buildPmmFairValueScenario(SCORCH_FAIR_VALUE, SOL_IN_DOLLARS, '1407374883.55327');

    expect(scenario.name).toBe('Scorch SOL / USDT fair value 1407374883.55327');
    expect(scenario.overrides).toHaveLength(2);
    expect(scenario.overrides[0]).toMatchObject({ templateId: 'scorch-oracle-price', account: { pubkey: ORACLE } });
    // (2^47 - 1) × 2^17 = 2^64 - 2^17
    expect(serializeScenarioJson(scenario)).toContain('"prices.2.price":18446744073709420544');
  });

  it('refuses a market without the live values', () => {
    expect(() => scorchPlainPrice('1', { label: 'SOL / USDC', value: solUsdc.pair })).toThrow(
      'Market SOL / USDC has no quote_price in its metadata'
    );
  });
});

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const account = (owner: string, data: Uint8Array) => ({ owner, data: [base64(data), 'base64'] });

const pairBytes = (size = 658, tag = 2) => {
  const data = new Uint8Array(size);
  data[0] = tag;
  data.set(new PublicKey(SOL_MINT).toBytes(), 16);
  data.set(new PublicKey(USDC_MINT).toBytes(), 82);
  return data;
};

const assetBytes = (index: number, decimals: number, tag = 1) => {
  const data = new Uint8Array(624);
  data[0] = tag;
  new DataView(data.buffer).setUint16(14, index, true);
  data[615] = decimals;
  return data;
};

// Row words as stored on mainnet: USDC (index 1) decodes to plain 1001060 and SOL (index 2) to 7111339.
const oracleBytes = () => {
  const data = new Uint8Array(4144);
  const view = new DataView(data.buffer);
  view.setBigUint64(210 + 32, BigInt('0xbe4677412dc9ecc3'), true);
  view.setBigUint64(218 + 32, BigInt(100), true);
  view.setBigUint64(210 + 64, BigInt('0xbe467786a457ecc3'), true);
  view.setBigUint64(218 + 64, BigInt(10000), true);
  return data;
};

type RpcAccount = ReturnType<typeof account> | null;

const stubRpc = ({
  pair = account(CORE, pairBytes()),
  oracle = account(CORE, oracleBytes()),
  assets = true,
}: { pair?: RpcAccount; oracle?: RpcAccount; assets?: boolean } = {}) => {
  const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body);
    const mint = params[1].filters?.[1].memcmp.bytes;
    const result =
      method === 'getProgramAccounts'
        ? assets
          ? [{ pubkey: `asset-${mint}` }]
          : []
        : params[0] === ORACLE
          ? { value: oracle }
          : params[0].startsWith('asset-')
            ? { value: account(CORE, params[0] === `asset-${SOL_MINT}` ? assetBytes(2, 9) : assetBytes(1, 6)) }
            : { value: pair };
    return { ok: true, json: async () => ({ result }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('readScorchMarket', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the mints, asset indices, decimals and oracle rows at their documented offsets', async () => {
    const fetchMock = stubRpc();
    const market = await readScorchMarket('http://rpc', solUsdc.pair, SCORCH_FAIR_VALUE.markets);

    expect(market).toEqual({
      label: 'SOL / USDC',
      value: solUsdc.pair,
      metadata: {
        pair: 'SOL/USDC',
        base_mint: SOL_MINT,
        quote_mint: USDC_MINT,
        base_asset: `asset-${SOL_MINT}`,
        base_index: 2,
        base_decimals: 9,
        base_scale: BigInt(10000),
        quote_decimals: 6,
        quote_scale: BigInt(100),
        quote_price: BigInt(1001060),
      },
    });
    const requests = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(requests.filter((request) => request.method === 'getProgramAccounts').map(({ params }) => params)).toEqual(
      [SOL_MINT, USDC_MINT].map((mint) => [
        CORE,
        { encoding: 'base64', filters: [{ dataSize: 624 }, { memcmp: { offset: 16, bytes: mint } }] },
      ])
    );
    // 150 × 1001060 × 10^6 × 10000 / (100 × 10^9) = 15015900, and 15015900 × 131072 = 1968164044800
    expect(SCORCH_FAIR_VALUE.buildOverrides(market, '150')[0].values).toEqual({
      'prices.2.price': BigInt('1968164044800'),
    });
  });

  it.each([
    ['owner', account('11111111111111111111111111111111', pairBytes())],
    ['size', account(CORE, pairBytes(624))],
    ['tag', account(CORE, pairBytes(658, 1))],
    ['missing account', null],
  ])('refuses a pair with the wrong %s', async (_case, pair) => {
    stubRpc({ pair });
    await expect(readScorchMarket('http://rpc', 'typed', [])).rejects.toThrow('typed is not a Scorch pair account');
  });

  it('refuses a mint Scorch lists no asset for, and an oracle the core program does not own', async () => {
    stubRpc({ assets: false });
    await expect(readScorchMarket('http://rpc', solUsdc.pair, [])).rejects.toThrow(
      `Scorch lists no asset account for the mint ${SOL_MINT}`
    );
    stubRpc({ oracle: account('11111111111111111111111111111111', oracleBytes()) });
    await expect(readScorchMarket('http://rpc', solUsdc.pair, [])).rejects.toThrow(
      `${ORACLE} is not the Scorch oracle on this surfnet`
    );
  });
});
