// Comprehensive Ethereum mainnet transaction classifier:
// Decodes 4-byte ABI selectors, ERC-20 transfers/approvals, CEX deposit/withdrawal flows,
// address poisoning / dust spoofing, EIP-4844 L2 blobs, verified DEXes/aggregators/intent routers,
// DeFi protocols, bridges, NFTs, and MEV — producing both crisp micro-tags (actionLabel)
// and natural-language summaries (actionSummary).

export const TX_KINDS = [
  'swap',
  'token',
  'exchange',
  'approval',
  'poison',
  'blob',
  'mev',
  'whale',
  'defi',
  'bridge',
  'nft',
  'deploy',
  'transfer',
];

// Verified Ethereum Mainnet Centralized Exchange (CEX) hot/operational wallets
const CEX_MAP = new Map([
  // Binance
  ['0x28c6c06298d514db089934071355e5743bf21d60', 'Binance'], // Binance 14
  ['0x21a31ee1afc51d94c2efccaa2092ad1028285549', 'Binance'], // Binance 15
  ['0xdfd5293d8e347dfe59e90efd55b2956a1343963d', 'Binance'], // Binance 16
  ['0x56eddb7aa87536c09ccc2793473599fd21a8b17f', 'Binance'], // Binance 17
  ['0x9696f59e4d72e237be84ffd425dcad154bf96976', 'Binance'], // Binance 18
  ['0xf977814e90da44bfa03b6295a0616a897441acec', 'Binance'], // Binance 8
  ['0x5a52e96bacdabb82fd05763e25335261b270efcb', 'Binance'], // Binance 28
  ['0xbe0eb53f46cd790cd13851d5eff43d12404d33e8', 'Binance'], // Binance 7
  ['0x3f5ce5fbfe3e9af3971dd833d26ba9b5c936f0be', 'Binance'],
  ['0xd551234ae421e3bcba99a0da6d736074f22192ff', 'Binance'],
  ['0x4976a4a02f38326660d17bf34b431dc6e2eb2327', 'Binance'], // Binance 20
  ['0x8894e0a0c962cb723c1976a4421c95949be2d4e3', 'Binance'],

  // Coinbase
  ['0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43', 'Coinbase'], // Coinbase 10
  ['0x71660c4005ba85c37ccec55d0c4493e66fe775d3', 'Coinbase'],
  ['0x503828976d22510aad0201ac7ec88293211d23da', 'Coinbase'],
  ['0xddfabcdc4d8ffc6d5beaf154f18b778f892a0740', 'Coinbase'],
  ['0x3cd751e6b0078be393132286c442345e5dc49699', 'Coinbase'],
  ['0xb5d85cbf7cb3ee0d56b3bb207d5fc4b82f43f511', 'Coinbase'],
  ['0xeb2629a2734e272bcc07bda959863f316f4bd4cf', 'Coinbase'],
  ['0xd688aea8f7d450909ade10c47faa95707b0682d9', 'Coinbase Prime'],
  ['0xcd531ae9efcce479654c4926dec5f6209531ca7b', 'Coinbase Commerce'],
  ['0x1f717ce8ff07597ee7c408b5623df40aaeac17b3', 'Coinbase'],

  // Kraken
  ['0x2910543af39aba0cd09dbb2d50200b3e800a63d2', 'Kraken'],
  ['0x267be1c1d684f78cb4f6a176c4911b741e4ffdc0', 'Kraken'], // Kraken 4
  ['0xfa52274dd61e1643d2205169732f29114bc240b3', 'Kraken'],
  ['0xae2d4617c862309a3d75a0ffb358c7a5009c673f', 'Kraken'],
  ['0x53d284357ec70ce289d6d64134dfac8e511c8a3d', 'Kraken'],
  ['0x89e51fa8ca5d66cd220baed62ed01e8951aa7c40', 'Kraken'], // Kraken 13
  ['0xda9dfa130df4de4673b89022ee50ff26f6ea73cf', 'Kraken'],

  // OKX
  ['0x6cc5f688a315f3dc28a7781717a9a798a59fda7b', 'OKX'],
  ['0x98ec059dc3adfbdd63429454aeb0c990fba4a128', 'OKX'], // OKX 7
  ['0x236f9f97e0e62388479bf9e5ba4889e46b0273c3', 'OKX'], // OKX 22
  ['0x5041ed759dd4afc3a72b8192c143f72f4724081a', 'OKX'],
  ['0xa7efae728d2936e78bda97dc267687568dd593f3', 'OKX'],

  // Bybit
  ['0xf89d7b9c864f589bbf53a82105107622b35eaa40', 'Bybit'],
  ['0x1db92e2eebc8e0c075a02bea49a2935bcd2dfcf4', 'Bybit'],
  ['0xee5b5b923ffce93a870b3104b7ca09c3db80047a', 'Bybit'],

  // Bitget
  ['0x97b9d2102a9a65a26e1ee82d59e42d1b73b68689', 'Bitget'], // Bitget 3
  ['0x1ab4973a48dc892cd9971ece8e01dcc7688f8f23', 'Bitget'], // Bitget 6

  // MEXC
  ['0x75e89d5979e4f6fba9f97c104c2f0afb3f1dcb88', 'MEXC'],

  // Bitstamp
  ['0x964771f6df31eea2d927fa71d7bd78e81bcdce05', 'Bitstamp'],

  // BingX
  ['0x480fb612d001f7a7759bade904c1bdcdd4d22996', 'BingX'],
  ['0x2b3bf74b29f59fb8dda41cf3d6a8da28cf8e7921', 'BingX'],

  // Deribit
  ['0x904cc2b2694ffa78f04708d6f7de205108213126', 'Deribit'],

  // Nexo
  ['0xffec0067f5a79cff07527f63d83dd5462ccf8ba4', 'Nexo'],

  // WhiteBIT
  ['0x39f6a6c85d39d5abad8a398310c52e7c374f2ba3', 'WhiteBIT'],

  // Bitfinex
  ['0x876eabf441b2ee5b5b0554fd502a8e0600950cfa', 'Bitfinex'],
  ['0x77134cbc06cb00b66f4c7e623d5fdbf6777635ec', 'Bitfinex'],
  ['0x742d35cc6634c0532925a3b844bc454e4438f44e', 'Bitfinex'],
  ['0x1151314c646ce4e0efd76d1af4760ae66a9fe30f', 'Bitfinex'],

  // KuCoin
  ['0xf16e9b0d03470827a95cdfd0cb8a8a3b46969b91', 'KuCoin'],
  ['0x58edf78281334335effa23101bbe3371b6a36a51', 'KuCoin'],
  ['0xd6216fc19db775df9774a6e33526131da7d19a2c', 'KuCoin'],
  ['0x1692e170361cefd1eb7240ec13d048fd9af6d667', 'KuCoin'],

  // Gemini
  ['0xd24400ae8bfebb18ca49be86258a3c749cf46853', 'Gemini'],
  ['0x6fc82a5fe25a5cdb58bc74600a40a69c065263f8', 'Gemini'],
  ['0x61edcdf5bb737adffe5043706e7c5bb1f1a56eea', 'Gemini'],
  ['0x5f65f7b609678448494de4c87521cdf6cef1e932', 'Gemini'],

  // Gate.io
  ['0x0d0707963952f2fba59dd06f2b425ace40b492fe', 'Gate.io'],
  ['0x1c4b70a3968436b9a0a9cf5205c787eb81bb558c', 'Gate.io'],
  ['0x7793cd85c11a924478d358d49b05b37e91b5810f', 'Gate.io'],

  // Robinhood
  ['0x40b38765696e3d5d8d9d834d8aad4bb6e418e489', 'Robinhood'],
  ['0x73af3bcf944a6559933396c1577b257e2054d935', 'Robinhood'],

  // Crypto.com
  ['0x6262998ced04146fa42253a5c0af90ca02dfd2a3', 'Crypto.com'],
  ['0x46340b20830761efd32832a74d7169b29feb9758', 'Crypto.com'],
  ['0x72a53cdbbcc1b9efa39c834a540550e23463aacb', 'Crypto.com'],

  // Upbit
  ['0x2b5634c42055806a89e91847ee60e753e9216322', 'Upbit'],
  ['0xba826fec90cefdf6706858e5fbafcb27a290fbe0', 'Upbit'],
  ['0x4e9ce36e442e55ecd9025b9a6e0d88485d628a67', 'Upbit'],

  // HTX
  ['0xab5c66752a9e8167967685f1450532fb96d5d24f', 'HTX'],
  ['0x6748f50f686bfbca6fe8ad62b22228b87f31ff2b', 'HTX'],
  ['0x5c985e89dde482efe97ea9f1950ad149eb73829b', 'HTX'],
  ['0xdc76cd25977e0a5ae17155770273ad58648900d3', 'HTX'],
]);

// Verified Ethereum Mainnet ERC-20 Token Registry (lowercase address -> { symbol, decimals, isStable })
const TOKEN_MAP = new Map([
  // Major Stablecoins
  ['0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', { symbol: 'USDC', decimals: 6, isStable: true }],
  ['0xdac17f958d2ee523a2206206994597c13d831ec7', { symbol: 'USDT', decimals: 6, isStable: true }],
  ['0x6b175474e89094c44da98b954eedeac495271d0f', { symbol: 'DAI', decimals: 18, isStable: true }],
  ['0x4c9edd5852cd905f086c759e8383e09bff1e68b3', { symbol: 'USDe', decimals: 18, isStable: true }],
  ['0x9d39a5de30e57443bff2a8307a4256c8797a3497', { symbol: 'sUSDe', decimals: 18, isStable: true }],
  ['0xdc035d45d973e3ec169d2276ddab16f1e407384f', { symbol: 'USDS', decimals: 18, isStable: true }],
  ['0x0650caf159c5a49f711e8169d4336ecb9b950275', { symbol: 'USDS', decimals: 18, isStable: true }],
  ['0xa3931d71877c0e7a3148cb7eb4463524fec27fbd', { symbol: 'sUSDS', decimals: 18, isStable: true }],
  ['0x6c3ea9036406852006290770bedfcaba0e23a0e8', { symbol: 'PYUSD', decimals: 6, isStable: true }],
  ['0xc5f0f7b66764f6ec8c8dff7ba683102295e16409', { symbol: 'FDUSD', decimals: 18, isStable: true }],
  ['0x8292bb45bf1ee4d140127049757c2e0ff06317ed', { symbol: 'RLUSD', decimals: 18, isStable: true }],
  ['0x1abaea1f7c830bd89acc67ec4af516284b1bc33c', { symbol: 'EURC', decimals: 6, isStable: true }],
  ['0xf939e0a03fb07f59a73314e73794be0e57ac1b4e', { symbol: 'crvUSD', decimals: 18, isStable: true }],
  ['0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f', { symbol: 'GHO', decimals: 18, isStable: true }],
  ['0x853d955acef822db058eb8505911ed77f175b99e', { symbol: 'FRAX', decimals: 18, isStable: true }],

  // Wrapped ETH / BTC & LSTs / LRTs
  ['0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', { symbol: 'WETH', decimals: 18, isStable: false }],
  ['0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', { symbol: 'WBTC', decimals: 8, isStable: false }],
  ['0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf', { symbol: 'cbBTC', decimals: 8, isStable: false }],
  ['0xbe9895146f7af43049ca1c1ae358b0541ea49704', { symbol: 'cbETH', decimals: 18, isStable: false }],
  ['0xae7ab96520de3a18e5e111b5eaab095312d7fe84', { symbol: 'stETH', decimals: 18, isStable: false }],
  ['0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0', { symbol: 'wstETH', decimals: 18, isStable: false }],
  ['0xcd5fe23c85820f7b72d0926fc9b05b43e359b7ee', { symbol: 'weETH', decimals: 18, isStable: false }],
  ['0xae78736cd615f374d3085123a210448e74fc6393', { symbol: 'rETH', decimals: 18, isStable: false }],
  ['0xbf5495efe5db9ce00f80364c8b423567e58d2110', { symbol: 'ezETH', decimals: 18, isStable: false }],
  ['0xa1290d69c65a6fe4df752f95823fae25cb99e5a7', { symbol: 'rsETH', decimals: 18, isStable: false }],

  // Blue-chip DeFi, L2, Governance & High-Volume ERC-20s
  ['0x514910771af9ca656af840dff83e8264ecf986ca', { symbol: 'LINK', decimals: 18, isStable: false }],
  ['0x1f9840a85d5af5bf1d1762f925bdaddc4201f984', { symbol: 'UNI', decimals: 18, isStable: false }],
  ['0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9', { symbol: 'AAVE', decimals: 18, isStable: false }],
  ['0x57e114b691db790c35207b2e685d4a43181e6061', { symbol: 'ENA', decimals: 18, isStable: false }],
  ['0x5a98fcbea516cf06857215779fd812ca3bef1b32', { symbol: 'LDO', decimals: 18, isStable: false }],
  ['0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2', { symbol: 'MKR', decimals: 18, isStable: false }],
  ['0xc18360217d8f7ab5e7c516566761ea12ce7f9d72', { symbol: 'ENS', decimals: 18, isStable: false }],
  ['0xfaba6f8e4a5e8ab82f62fe7c39859fa577269be3', { symbol: 'ONDO', decimals: 18, isStable: false }],
  ['0x808507121b80c02388fad14726482e061b8da827', { symbol: 'PENDLE', decimals: 18, isStable: false }],
  ['0xb50721bcf8d664c30412cfbc6cf7a15145234ad1', { symbol: 'ARB', decimals: 18, isStable: false }],
  ['0x455e53cbb86168acbb84c6fffa553acae04ffc3f', { symbol: 'POL', decimals: 18, isStable: false }],
  ['0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0', { symbol: 'MATIC', decimals: 18, isStable: false }],
  ['0x163f8c2467924be0ae7b5347228cabf260318753', { symbol: 'WLD', decimals: 18, isStable: false }],
  ['0xec53bf9167f50cdeb3ae105f56099aaab9061f83', { symbol: 'EIGEN', decimals: 18, isStable: false }],
  ['0xfe0c3006363b93410a50833a84e23116e7f9cc0e', { symbol: 'ETHFI', decimals: 18, isStable: false }],
  ['0x58d97b57bb95320f9a05dc918aef65434969c2b2', { symbol: 'MORPHO', decimals: 18, isStable: false }],
  ['0xd533a949740bb3306d119cc777fa900ba034cd52', { symbol: 'CRV', decimals: 18, isStable: false }],
  ['0x4e3fbd56cd56c3e72c1400e133400675585b721f', { symbol: 'CVX', decimals: 18, isStable: false }],
  ['0xc00e94cb662c3520282e6f5717214004a7f26888', { symbol: 'COMP', decimals: 18, isStable: false }],
  ['0xdef1ca1f736c78f2b57620c3b832fac42015f497', { symbol: 'COW', decimals: 18, isStable: false }],
  ['0x5afe3855358e112b5647b952709e6165e1c1eeee', { symbol: 'SAFE', decimals: 18, isStable: false }],
  ['0xc944e90c64b2c07662a292be6244bdf05cda44a7', { symbol: 'GRT', decimals: 18, isStable: false }],
  ['0x75231f58b43240c9718dd58b4967c5114342a86c', { symbol: 'OKB', decimals: 18, isStable: false }],
  ['0x549ab7cfb3d300eb416acd3964f53b3c14abc5ea', { symbol: 'BGB', decimals: 18, isStable: false }],
  ['0xa0b73e1ff0b80914ab6fe0444e65848c4c34450b', { symbol: 'CRO', decimals: 8, isStable: false }],
  ['0x6982508145454ce325ddbe47a25d4ec3d2311933', { symbol: 'PEPE', decimals: 18, isStable: false }],
  ['0x95ad61b0a150d79219dcf64e1e6cc01f0b64c4ce', { symbol: 'SHIB', decimals: 18, isStable: false }],
  ['0xcf0c122c6b73ff809c693db761e7baebe62b6a2e', { symbol: 'FLOKI', decimals: 9, isStable: false }],
  ['0xaaee1a9723a10af1e3193b2162c82b4213c21c7a', { symbol: 'MOG', decimals: 18, isStable: false }],
  ['0xd8a271974e8edae9d7b58e3370dc1669427503f4', { symbol: 'BLEND', decimals: 18, isStable: false }],
]);

// Verified Ethereum Mainnet DEXes, Aggregators, Intent Routers, DeFi, Bridges, NFTs & MEV
// Fields:
// - protocol: full human-readable name (used in Inspector & actionSummary)
// - shortTag: crisp <=11-char micro-tag for floating penguin pills (no redundant "SWAP" since UI prepends ⇄)
// - approveTag: optional ultra-short spender tag for `∞ APPROVE <tag>`
// - kind: 'swap' | 'defi' | 'bridge' | 'nft' | 'mev'
// - prep: 'on' | 'via' (for natural-language actionSummary: "Swapping on Uniswap" vs "Swapping via 1inch V6")
const PROTOCOL_MAP = new Map([
  // --- Uniswap (V2, V3, Universal Routers, V4 PoolManager, UniswapX Reactors) ---
  ['0xef1c6e67703c7bd7107eed8303fbe6ec2554bf6b', { protocol: 'Uniswap', shortTag: 'UNISWAP', approveTag: 'UNI', kind: 'swap', prep: 'on' }],
  ['0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad', { protocol: 'Uniswap', shortTag: 'UNISWAP', approveTag: 'UNI', kind: 'swap', prep: 'on' }],
  ['0x66a9893cc07d91d95644aedd05d03f95e1dba8af', { protocol: 'Uniswap V4', shortTag: 'UNI V4', approveTag: 'UNI V4', kind: 'swap', prep: 'on' }],
  ['0x23617e59a5925b2a4bf75d73ff6711cd0b29de85', { protocol: 'Uniswap V4', shortTag: 'UNI V4', approveTag: 'UNI V4', kind: 'swap', prep: 'on' }],
  ['0x000000000004444c5dc75cb358380d2e3de08a90', { protocol: 'Uniswap V4', shortTag: 'UNI V4', approveTag: 'UNI V4', kind: 'swap', prep: 'on' }],
  ['0x7a250d5630b4cf539739df2c5dacb4c659f2488d', { protocol: 'Uniswap V2', shortTag: 'UNISWAP', approveTag: 'UNI', kind: 'swap', prep: 'on' }],
  ['0xe592427a0aece92de3edee1f18e0157c05861564', { protocol: 'Uniswap V3', shortTag: 'UNISWAP', approveTag: 'UNI', kind: 'swap', prep: 'on' }],
  ['0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45', { protocol: 'Uniswap V3', shortTag: 'UNISWAP', approveTag: 'UNI', kind: 'swap', prep: 'on' }],
  ['0x6000da47483062a0d734ba3dc7576ce6a0b645c4', { protocol: 'UniswapX', shortTag: 'UNISWAP X', approveTag: 'UNI X', kind: 'swap', prep: 'on' }],
  ['0x00000011f84b9aa48e5f8aa8b9897600006289be', { protocol: 'UniswapX', shortTag: 'UNISWAP X', approveTag: 'UNI X', kind: 'swap', prep: 'on' }],
  ['0xc36442b4a4522e871399cd717abdd847ab11fe88', { protocol: 'Uniswap V3 LP', shortTag: 'UNI LP', approveTag: 'UNI LP', kind: 'defi', prep: 'on' }],
  ['0x000000000022d473030f116ddee9f6b43ac78ba3', { protocol: 'Permit2', shortTag: 'PERMIT2', approveTag: 'PERMIT2', kind: 'defi', prep: 'via' }],

  // --- CoW Swap (GPv2Settlement, EthFlow, VaultRelayer) ---
  ['0x9008d19f58aabd9ed0d60971565aa8510560ab41', { protocol: 'CoW Swap', shortTag: 'COWSWAP', approveTag: 'COW', kind: 'swap', prep: 'on' }],
  ['0xba3cb44943fe0dcd740a997379769390800eadec', { protocol: 'CoW Swap', shortTag: 'COWSWAP', approveTag: 'COW', kind: 'swap', prep: 'on' }],
  ['0xc92e8bdf79f0507f65a392b0ab4667716bfe0110', { protocol: 'CoW Swap', shortTag: 'COWSWAP', approveTag: 'COW', kind: 'swap', prep: 'on' }],

  // --- 1inch (V4, V5, V6, Fusion) ---
  ['0x1111111254fb6c44bac0bed2854e76f90643097d', { protocol: '1inch V4', shortTag: '1INCH', approveTag: '1INCH', kind: 'swap', prep: 'via' }],
  ['0x1111111254eeb25477b68fb85ed929f73a960582', { protocol: '1inch V5', shortTag: '1INCH', approveTag: '1INCH', kind: 'swap', prep: 'via' }],
  ['0x111111125421ca6dc452d289314280a0f8842a65', { protocol: '1inch V6', shortTag: '1INCH', approveTag: '1INCH', kind: 'swap', prep: 'via' }],
  ['0x2ad5004c60e16e54d5007c80ce329adde5b51ef5', { protocol: '1inch Fusion', shortTag: '1INCH', approveTag: '1INCH', kind: 'swap', prep: 'via' }],

  // --- 0x / Matcha ---
  ['0xdef1c0ded9bec7f1a1670819833240f027b25eff', { protocol: '0x Exchange', shortTag: '0X SWAP', approveTag: '0X', kind: 'swap', prep: 'via' }],
  ['0x0000000000001ff3684f28c67538d4d072c22734', { protocol: '0x Settler', shortTag: '0X SWAP', approveTag: '0X', kind: 'swap', prep: 'via' }],

  // --- OKX DEX, LI.FI, Socket/Bungee, Relay.link ---
  ['0x8feab81d36e7576107d5de0758c1b839be31b4f6', { protocol: 'OKX DEX', shortTag: 'OKX DEX', approveTag: 'OKX', kind: 'swap', prep: 'on' }],
  ['0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae', { protocol: 'LI.FI', shortTag: 'LI.FI', approveTag: 'LI.FI', kind: 'swap', prep: 'via' }],
  ['0x3a23f943181408eac424116af7b7790c94cb97a5', { protocol: 'Socket / Bungee', shortTag: 'SOCKET', approveTag: 'SOCKET', kind: 'swap', prep: 'via' }],
  ['0xf70da97812cb96acdf810712aa562db8dfa3dbef', { protocol: 'Relay', shortTag: 'RELAY', approveTag: 'RELAY', kind: 'swap', prep: 'via' }],
  ['0xa5f565650890fba1824ee0f21ebbbf660a179934', { protocol: 'Relay', shortTag: 'RELAY', approveTag: 'RELAY', kind: 'swap', prep: 'via' }],

  // --- ParaSwap / Velora, Odos, KyberSwap, Bebop ---
  ['0xdef171fe48cf0115b1d80b88dc8eab59176fee57', { protocol: 'ParaSwap', shortTag: 'PARASWAP', approveTag: 'PARA', kind: 'swap', prep: 'via' }],
  ['0x6a000f20005980200259b80c5102003040001068', { protocol: 'ParaSwap V6', shortTag: 'PARASWAP', approveTag: 'PARA', kind: 'swap', prep: 'via' }],
  ['0xcf5540fffcdc3d510b18bfca6d2b9987b0772559', { protocol: 'Odos V2', shortTag: 'ODOS', approveTag: 'ODOS', kind: 'swap', prep: 'via' }],
  ['0x0d05a7d3448512b78fa8a9e46c4872c88c4a0d05', { protocol: 'Odos V3', shortTag: 'ODOS', approveTag: 'ODOS', kind: 'swap', prep: 'via' }],
  ['0x6131b5fae19ea4f9d964eac0408e4408b66337b5', { protocol: 'KyberSwap', shortTag: 'KYBER', approveTag: 'KYBER', kind: 'swap', prep: 'via' }],
  ['0xbebebeb035351f58602e0c1c8b59ecbff5d5f47b', { protocol: 'Bebop', shortTag: 'BEBOP', approveTag: 'BEBOP', kind: 'swap', prep: 'on' }],
  ['0xbbbbbbb520d69a9775e85b458c58c648259fad5f', { protocol: 'Bebop', shortTag: 'BEBOP', approveTag: 'BEBOP', kind: 'swap', prep: 'on' }],

  // --- Wallet Swap Routers ---
  ['0x881d40237659c251811cec9c364ef91dc08d300c', { protocol: 'MetaMask Swap', shortTag: 'METAMASK', approveTag: 'MM', kind: 'swap', prep: 'via' }],
  ['0x00000000009726632680fb29d3f7a9734e3010e2', { protocol: 'Rainbow Swap', shortTag: 'RAINBOW', approveTag: 'RAINBOW', kind: 'swap', prep: 'via' }],

  // --- Curve (Router NG v1/v2, Legacy Routers, Core Pools) ---
  ['0x16c6521dff6bab339122a0fe25a9116693265353', { protocol: 'Curve Router NG', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],
  ['0x45312ea0eff7e09c83cbe249fa1d7598c4c8cd67', { protocol: 'Curve Router NG', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],
  ['0xf0d4c12a5768d806021f80a262b4d39d26c58b8d', { protocol: 'Curve', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],
  ['0x99a58482bd75cbab83b27ec03ca68ff49905744f', { protocol: 'Curve', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],
  ['0xbebc44782c7db0a1a60cb6fe97d0b483032ff1c7', { protocol: 'Curve 3pool', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],
  ['0xdc24316b9ae028f1497c275eb9192a3ea0f67022', { protocol: 'Curve stETH', shortTag: 'CURVE', approveTag: 'CURVE', kind: 'swap', prep: 'on' }],

  // --- Balancer (V2 Vault, V3 Vault & Router) ---
  ['0xba12222222228d8ba445958a75a0704d566bf2c8', { protocol: 'Balancer V2', shortTag: 'BALANCER', approveTag: 'BAL', kind: 'swap', prep: 'on' }],
  ['0xba1333333333a1ba1108e8412f11850a5c319ba9', { protocol: 'Balancer V3', shortTag: 'BALANCER', approveTag: 'BAL', kind: 'swap', prep: 'on' }],
  ['0xae563e3f8219521950555f5962419c8919758ea2', { protocol: 'Balancer V3', shortTag: 'BALANCER', approveTag: 'BAL', kind: 'swap', prep: 'on' }],

  // --- SushiSwap, PancakeSwap, Pendle ---
  ['0xd9e1ce17f2641f24ae83637ab66a2cca9c378b9f', { protocol: 'SushiSwap', shortTag: 'SUSHI', approveTag: 'SUSHI', kind: 'swap', prep: 'on' }],
  ['0x044b75f554b886a065b9567891e45c79542d7357', { protocol: 'SushiSwap', shortTag: 'SUSHI', approveTag: 'SUSHI', kind: 'swap', prep: 'on' }],
  ['0xf2614a233c7c3e7f08b1f887ba133a13f1eb2c55', { protocol: 'SushiSwap', shortTag: 'SUSHI', approveTag: 'SUSHI', kind: 'swap', prep: 'on' }],
  ['0x65b382653f7c31bc0af67f188122035461ec9c76', { protocol: 'PancakeSwap', shortTag: 'PANCAKE', approveTag: 'CAKE', kind: 'swap', prep: 'on' }],
  ['0x888888888889758f76e7103c6cbf23abbf58f946', { protocol: 'Pendle', shortTag: 'PENDLE', approveTag: 'PENDLE', kind: 'swap', prep: 'on' }],
  ['0x00000000005bbb0ef59571e58418f9a4357b68a0', { protocol: 'Pendle', shortTag: 'PENDLE', approveTag: 'PENDLE', kind: 'swap', prep: 'on' }],

  // --- OpenOcean, Hashflow, DODO, WOOFi, Maverick, Ambient, Fluid, ShibaSwap ---
  ['0x6352a56caadc4f1e25cd6c75970fa768a3304e64', { protocol: 'OpenOcean', shortTag: 'OPENOCEAN', approveTag: 'OCEAN', kind: 'swap', prep: 'via' }],
  ['0xde828fdc3f497f16416d1bb645261c7c6a62dab5', { protocol: 'Hashflow', shortTag: 'HASHFLOW', approveTag: 'HFT', kind: 'swap', prep: 'on' }],
  ['0xfe837a3530dd566401d35befcd55582af7c4dffc', { protocol: 'DODO', shortTag: 'DODO', approveTag: 'DODO', kind: 'swap', prep: 'on' }],
  ['0x5977f12664b4e634dfbaad0ad4a6a81057254da8', { protocol: 'DODO', shortTag: 'DODO', approveTag: 'DODO', kind: 'swap', prep: 'on' }],
  ['0x4c4af8dbc524681930a27b2f1af5bcc8062e6fb7', { protocol: 'WOOFi', shortTag: 'WOOFI', approveTag: 'WOOFI', kind: 'swap', prep: 'on' }],
  ['0xb84aefef2ddde628d5c7f1fba320de63e3f4757c', { protocol: 'WOOFi', shortTag: 'WOOFI', approveTag: 'WOOFI', kind: 'swap', prep: 'on' }],
  ['0xbbf1ee38152e9d8e3470dc47947eaa65dca94913', { protocol: 'Maverick', shortTag: 'MAVERICK', approveTag: 'MAV', kind: 'swap', prep: 'on' }],
  ['0x374bfcc264678c67a582d067ad91f1951bc6b20f', { protocol: 'Maverick V2', shortTag: 'MAVERICK', approveTag: 'MAV', kind: 'swap', prep: 'on' }],
  ['0xaaaaaaaaa24eeeb8d57d431224f73832bc34f688', { protocol: 'Ambient', shortTag: 'AMBIENT', approveTag: 'AMBIENT', kind: 'swap', prep: 'on' }],
  ['0xbbcb91440523216e2b87052a99f69c604a7b6e00', { protocol: 'Fluid DEX', shortTag: 'FLUID', approveTag: 'FLUID', kind: 'swap', prep: 'on' }],
  ['0x03f7724180aa6b939894b5ca4314783b0b36b329', { protocol: 'ShibaSwap', shortTag: 'SHIBASWAP', approveTag: 'SHIBA', kind: 'swap', prep: 'on' }],
  ['0xb2ecc25c0b3af0039d4d9dddfcec19e958618963', { protocol: 'ShibaSwap V2', shortTag: 'SHIBASWAP', approveTag: 'SHIBA', kind: 'swap', prep: 'on' }],

  // --- DEX Trading Bots ---
  ['0x80a64c6d7f12c47b7c66c5b4e20e72bc1fcd5d9e', { protocol: 'Maestro', shortTag: 'MAESTRO', approveTag: 'MAESTRO', kind: 'swap', prep: 'via' }],
  ['0x3328f7f4a1d1c57c35df56bbf0c9dcafca309c49', { protocol: 'Banana Gun', shortTag: 'BANANA', approveTag: 'BANANA', kind: 'swap', prep: 'via' }],

  // --- DeFi Lending, Staking & Restaking ---
  ['0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2', { protocol: 'Aave V3', shortTag: 'AAVE', approveTag: 'AAVE', kind: 'defi', prep: 'on' }],
  ['0x7d2768de32b0b80b7a3454c06bdac94a69ddc7a9', { protocol: 'Aave V2', shortTag: 'AAVE', approveTag: 'AAVE', kind: 'defi', prep: 'on' }],
  ['0xc3d688b66703497daa19211eedff47f25384cdc3', { protocol: 'Compound V3', shortTag: 'COMP', approveTag: 'COMP', kind: 'defi', prep: 'on' }],
  ['0xa17581a9e3356d9a858b789d68b4d866e593ae94', { protocol: 'Compound V3', shortTag: 'COMP', approveTag: 'COMP', kind: 'defi', prep: 'on' }],
  ['0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb', { protocol: 'Morpho Blue', shortTag: 'MORPHO', approveTag: 'MORPHO', kind: 'defi', prep: 'on' }],
  ['0x35d1b3f3d7966a1dfe207aa4514c12a259a0492b', { protocol: 'Maker / Sky', shortTag: 'SKY', approveTag: 'SKY', kind: 'defi', prep: 'on' }],
  ['0x197e90f9fad81970ba7976f33cbd77088e5d7cf7', { protocol: 'Maker / Sky', shortTag: 'SKY', approveTag: 'SKY', kind: 'defi', prep: 'on' }],
  ['0xc13e21b648a5ee794902342038ff3adab66be987', { protocol: 'Spark', shortTag: 'SPARK', approveTag: 'SPARK', kind: 'defi', prep: 'on' }],
  ['0xae7ab96520de3a18e5e111b5eaab095312d7fe84', { protocol: 'Lido', shortTag: 'LIDO', approveTag: 'LIDO', kind: 'defi', prep: 'on' }],
  ['0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0', { protocol: 'Lido wstETH', shortTag: 'LIDO', approveTag: 'LIDO', kind: 'defi', prep: 'on' }],
  ['0xdd3f50f8a6cafbe9b31a427582963f465e745af8', { protocol: 'Rocket Pool', shortTag: 'RPL', approveTag: 'RPL', kind: 'defi', prep: 'on' }],
  ['0xae78736cd615f374d3085123a210448e74fc6393', { protocol: 'Rocket Pool', shortTag: 'rETH', approveTag: 'RPL', kind: 'defi', prep: 'on' }],
  ['0x858646372cc42e1a627fce94aa7a7033e7cf075a', { protocol: 'EigenLayer', shortTag: 'EIGEN', approveTag: 'EIGEN', kind: 'defi', prep: 'on' }],
  ['0x39053d51b77dc0d36036fc1fcc8cb819df8ef37a', { protocol: 'EigenLayer', shortTag: 'EIGEN', approveTag: 'EIGEN', kind: 'defi', prep: 'on' }],
  ['0xe3490297a08d6fc8da46edb7b6142e4f461b62d3', { protocol: 'Ethena', shortTag: 'ETHENA', approveTag: 'ETHENA', kind: 'defi', prep: 'on' }],
  ['0x9d39a5de30e57443bff2a8307a4256c8797a3497', { protocol: 'Ethena sUSDe', shortTag: 'ETHENA', approveTag: 'ETHENA', kind: 'defi', prep: 'on' }],

  // --- NFT Marketplaces ---
  ['0x00000000000000adc04c56bf30ac9d3c0aaf14dc', { protocol: 'OpenSea Seaport', shortTag: 'OPENSEA', approveTag: 'OPENSEA', kind: 'nft', prep: 'on' }],
  ['0x0000000000000068f116a894984e2db1123eb395', { protocol: 'OpenSea Seaport', shortTag: 'OPENSEA', approveTag: 'OPENSEA', kind: 'nft', prep: 'on' }],
  ['0x1e0049783f008a0085193e00003d00cd54003c71', { protocol: 'OpenSea', shortTag: 'OPENSEA', approveTag: 'OPENSEA', kind: 'nft', prep: 'on' }],
  ['0x000000000000ad05ccc4f10045630fb830b95127', { protocol: 'Blur', shortTag: 'BLUR', approveTag: 'BLUR', kind: 'nft', prep: 'on' }],
  ['0x29469395eaf6f95920e59f858042f0e28d98a20b', { protocol: 'Blur Blend', shortTag: 'BLUR', approveTag: 'BLUR', kind: 'nft', prep: 'on' }],
  ['0x0000000000a39bb272e79075ade125fd351887ac', { protocol: 'Blur Pool', shortTag: 'BLUR', approveTag: 'BLUR', kind: 'nft', prep: 'on' }],
  ['0x0000000000e655fae4d56241588680f86e3b2377', { protocol: 'LooksRare', shortTag: 'LOOKS', approveTag: 'LOOKS', kind: 'nft', prep: 'on' }],
  ['0x04e2516a2c207e84a1839755675dfd8ef6302f0a', { protocol: 'Zora', shortTag: 'ZORA', approveTag: 'ZORA', kind: 'nft', prep: 'on' }],
  ['0x7777777f279eba3d3ad8f4e708545291a6fdba8b', { protocol: 'Zora', shortTag: 'ZORA', approveTag: 'ZORA', kind: 'nft', prep: 'on' }],

  // --- Bridges & L2 Rollup Blob Batchers ---
  ['0x49048044d57e1c92a77f79988d21fa8faf74e97e', { protocol: 'Base', shortTag: 'BASE', approveTag: 'BASE', kind: 'bridge', prep: 'to' }],
  ['0x3154cf16ccdb4c6d9226297441790c0ebdc6b420', { protocol: 'Base', shortTag: 'BASE', approveTag: 'BASE', kind: 'bridge', prep: 'to' }],
  ['0x5050f69a9786f081509234f1a7f4684b5e5b76c9', { protocol: 'Base', shortTag: 'BASE', approveTag: 'BASE', kind: 'bridge', prep: 'to' }],
  ['0xff00000000000000000000000000000000008453', { protocol: 'Base', shortTag: 'BASE', approveTag: 'BASE', kind: 'bridge', prep: 'to' }],

  ['0x4dbd4fc535ac27206064b68ffcf827b0a60bab3f', { protocol: 'Arbitrum', shortTag: 'ARB', approveTag: 'ARB', kind: 'bridge', prep: 'to' }],
  ['0x1c479675ad559dc151f6ec7ed3fbf8cee79582b6', { protocol: 'Arbitrum', shortTag: 'ARB', approveTag: 'ARB', kind: 'bridge', prep: 'to' }],
  ['0x72ce9c846789fdb6fc1f34ac4ad25dd9ef7031ef', { protocol: 'Arbitrum', shortTag: 'ARB', approveTag: 'ARB', kind: 'bridge', prep: 'to' }],
  ['0xc1b634853cb333d3ad8663715b08f41a3aec47cc', { protocol: 'Arbitrum', shortTag: 'ARB', approveTag: 'ARB', kind: 'bridge', prep: 'to' }],

  ['0xbeb5fc579115071764c7423a4f12edde41f106ed', { protocol: 'Optimism', shortTag: 'OP', approveTag: 'OP', kind: 'bridge', prep: 'to' }],
  ['0x99c9fc46f92e8a1c0dec1b1747d010903e884be1', { protocol: 'Optimism', shortTag: 'OP', approveTag: 'OP', kind: 'bridge', prep: 'to' }],
  ['0xff00000000000000000000000000000000000010', { protocol: 'Optimism', shortTag: 'OP', approveTag: 'OP', kind: 'bridge', prep: 'to' }],
  ['0x6887246668a3b87f54deb3b94ba47a6f63f32985', { protocol: 'Optimism', shortTag: 'OP', approveTag: 'OP', kind: 'bridge', prep: 'to' }],

  ['0x6774bcbd5cecef1336b5300fb5186a12ddd8b367', { protocol: 'Scroll', shortTag: 'SCROLL', approveTag: 'SCROLL', kind: 'bridge', prep: 'to' }],
  ['0xf8b1378579659d8f7ee5f3c929c2f3e332e41fd6', { protocol: 'Scroll', shortTag: 'SCROLL', approveTag: 'SCROLL', kind: 'bridge', prep: 'to' }],
  ['0xa13baf47339d63b743e7da8741db5456dac1e556', { protocol: 'Scroll', shortTag: 'SCROLL', approveTag: 'SCROLL', kind: 'bridge', prep: 'to' }],

  ['0xd19d4b5d358258f05d7b411e21a1460d11b0876f', { protocol: 'Linea', shortTag: 'LINEA', approveTag: 'LINEA', kind: 'bridge', prep: 'to' }],
  ['0x051f1d88f0af5763fb888ec4378b4d8b29ea3319', { protocol: 'Linea', shortTag: 'LINEA', approveTag: 'LINEA', kind: 'bridge', prep: 'to' }],
  ['0x508ca82df566dcd1b0de8296c70a96332cd644ec', { protocol: 'Linea', shortTag: 'LINEA', approveTag: 'LINEA', kind: 'bridge', prep: 'to' }],

  ['0x32400084c286cf3e17e7b677ea9583e60a000324', { protocol: 'zkSync', shortTag: 'ZKSYNC', approveTag: 'ZKSYNC', kind: 'bridge', prep: 'to' }],
  ['0x303a465b659cbb0ab36ec643da36dd173afac0eb', { protocol: 'zkSync', shortTag: 'ZKSYNC', approveTag: 'ZKSYNC', kind: 'bridge', prep: 'to' }],
  ['0x3527439923a63f8c13cf72b8fe80a77f6e572092', { protocol: 'zkSync', shortTag: 'ZKSYNC', approveTag: 'ZKSYNC', kind: 'bridge', prep: 'to' }],

  ['0xc662c410c0ecf747543f5ba90660f6abebd9c8c4', { protocol: 'Starknet', shortTag: 'STARK', approveTag: 'STARK', kind: 'bridge', prep: 'to' }],
  ['0x2c169dfe5fbba12957bdd0ba47d9cedbfe260ca7', { protocol: 'Starknet', shortTag: 'STARK', approveTag: 'STARK', kind: 'bridge', prep: 'to' }],

  ['0x06a9ab27c7e2255df1815e6cc0168d7755feb19a', { protocol: 'Taiko', shortTag: 'TAIKO', approveTag: 'TAIKO', kind: 'bridge', prep: 'to' }],
  ['0xd60247c6848b7ca29eddf63aa924e53db6ddd8ec', { protocol: 'Taiko', shortTag: 'TAIKO', approveTag: 'TAIKO', kind: 'bridge', prep: 'to' }],

  ['0x5c7bcd6e7de5423a257d81b442095a1a6ced35c5', { protocol: 'Across', shortTag: 'ACROSS', approveTag: 'ACROSS', kind: 'bridge', prep: 'via' }],
  ['0x8731d54e9d02c286767d56ac03e8037c07e01e98', { protocol: 'Stargate', shortTag: 'STARGATE', approveTag: 'STG', kind: 'bridge', prep: 'via' }],
  ['0x3ee18b2214aff97000d974cf647e7c347e8fa585', { protocol: 'Wormhole', shortTag: 'WORMHOLE', approveTag: 'WORM', kind: 'bridge', prep: 'via' }],
  ['0x00000000219ab540356cbb839cbe05303d7705fa', { protocol: 'Beacon Deposit', shortTag: 'BEACON', approveTag: 'BEACON', kind: 'bridge', prep: 'to' }],

  // --- Flashbots / Builders / MEV Searchers ---
  ['0xdafea492d9c6733ae3d56b7ed1adb60692c98bc5', { protocol: 'Flashbots', shortTag: 'FLASHBOTS', approveTag: 'FLASH', kind: 'mev', prep: 'via' }],
  ['0x95222290dd7278aa3ddd389cc1e1d165cc4bafe5', { protocol: 'Beaverbuild', shortTag: 'BEAVER', approveTag: 'BEAVER', kind: 'mev', prep: 'via' }],
  ['0x4838b106fce9647bdf1e7877bf73ce8b0bad5f97', { protocol: 'Titan Builder', shortTag: 'TITAN', approveTag: 'TITAN', kind: 'mev', prep: 'via' }],
  ['0x1f9090aae28b8a3dceadf281b0f12828e676c326', { protocol: 'Rsync Builder', shortTag: 'RSYNC', approveTag: 'RSYNC', kind: 'mev', prep: 'via' }],
  ['0x6b75d8af000000e20b7a7ddf000ba900b4009a80', { protocol: 'MEV Bot', shortTag: 'MEV BOT', approveTag: 'MEV', kind: 'mev', prep: 'via' }],
  ['0xae2fc483527b8ef99eb5d9b44875f005ba1fae13', { protocol: 'MEV Searcher', shortTag: 'MEV BOT', approveTag: 'MEV', kind: 'mev', prep: 'via' }],
  ['0x0000000000007f150bd6f54c40a34d7c3d5e9f56', { protocol: 'MEV Bot', shortTag: 'MEV BOT', approveTag: 'MEV', kind: 'mev', prep: 'via' }],
  ['0x00000000a991c429ee2ec6df19d40fe0c80088b8', { protocol: 'MEV Bot', shortTag: 'MEV BOT', approveTag: 'MEV', kind: 'mev', prep: 'via' }],
  ['0x51c72848c68a965f66fa7a88855f9f7784502a7f', { protocol: 'Wintermute MEV', shortTag: 'WINTERMUTE', approveTag: 'WM', kind: 'mev', prep: 'via' }],
]);

// Verified 4-byte ABI selector catalog
const SELECTOR_NAMES = new Map([
  // ERC-20 & Approvals
  ['0xa9059cbb', 'transfer'],
  ['0x23b872dd', 'transferFrom'],
  ['0x095ea7b3', 'approve'],
  ['0x39509351', 'increaseAllowance'],
  ['0xa22cb465', 'setApprovalForAll'],
  ['0x87517c45', 'permit2Approve'],
  ['0x2b67b570', 'permit2Permit'],
  ['0xd505accf', 'permit'],

  // DEX Swaps & Intent Routers
  ['0x3593564c', 'execute'], // Uniswap Universal Router
  ['0x414bf389', 'exactInputSingle'], // Uniswap V3
  ['0x04e45aaf', 'exactInputSingle'], // Uniswap SwapRouter02
  ['0xb858183f', 'exactInput'], // Uniswap V3
  ['0x38ed1739', 'swapExactTokensForTokens'],
  ['0x7ff36ab5', 'swapExactETHForTokens'],
  ['0x18cbafe5', 'swapExactTokensForETH'],
  ['0x12aa3caf', 'swap'], // 1inch
  ['0x0502b1c5', 'unoswap'], // 1inch
  ['0x83800a8e', 'unoswap'], // 1inch V5/V6
  ['0x0d5f0e3b', 'uniswapV3SwapTo'], // 1inch / V3 adapter
  ['0x3df02124', 'exchange'], // Curve
  ['0x394747c5', 'exchange'], // Curve ETH pool
  ['0x5ae401dc', 'multicall'],
  ['0xac9650d8', 'multicall'],
  ['0xd9627aa4', 'sellToUniswap'], // 0x
  ['0x415565b0', 'transformERC20'], // 0x
  ['0x13d79a0b', 'settle'], // CoW Protocol
  ['0x322bba21', 'createOrder'], // CoW EthFlow
  ['0x4630a0d8', 'swapTokensGeneric'], // LI.FI / Cross-chain router
  ['0xe3ead59e', 'swapExactAmountIn'], // DEX aggregator

  // Bridges
  ['0x7b939232', 'depositV3'], // Across SpokePool

  // NFTs
  ['0x42842e0e', 'safeTransferFrom'],
  ['0xb88d4fde', 'safeTransferFrom'],
  ['0xf242432a', 'safeTransferFrom'],
  ['0x40c10f19', 'mint'],
  ['0xa0712d68', 'mint'],
  ['0xfb0f3ee1', 'fulfillBasicOrder'],

  // WETH / DeFi Lending & Staking
  ['0xd0e30db0', 'deposit'],
  ['0x2e1a7d4d', 'withdraw'],
  ['0xe8eda9df', 'deposit'],
  ['0x617ba037', 'supply'],
  ['0x69328dec', 'withdraw'],
  ['0xa415bcad', 'borrow'],
  ['0x573ade81', 'repay'],
  ['0xa1903eab', 'submit'], // Lido ETH stake
  ['0xa694fc3a', 'stake'],
  ['0x2e17de78', 'unstake'],
  ['0x4e71d92d', 'claim'],
  ['0xba087652', 'redeem'], // ERC-4626 redeem
]);

const SWAP_SELECTORS = new Set([
  '0x3593564c', // Universal Router execute
  '0x414bf389', // V3 exactInputSingle
  '0x04e45aaf', // V3 SwapRouter02 exactInputSingle
  '0xb858183f', // V3 exactInput
  '0x38ed1739', // V2 swapExactTokensForTokens
  '0x7ff36ab5', // V2 swapExactETHForTokens
  '0x18cbafe5', // V2 swapExactTokensForETH
  '0x12aa3caf', // 1inch swap
  '0x0502b1c5', // 1inch unoswap
  '0x83800a8e', // 1inch V5/V6 unoswap
  '0x0d5f0e3b', // uniswapV3SwapTo
  '0x3df02124', // Curve exchange
  '0x394747c5', // Curve ETH exchange
  '0xd9627aa4', // 0x sellToUniswap
  '0x415565b0', // 0x transformERC20
  '0x13d79a0b', // CoW settle
  '0x322bba21', // CoW EthFlow createOrder
  '0x4630a0d8', // LI.FI swapTokensGeneric
  '0xe3ead59e', // swapExactAmountIn
]);

const DEX_MULTICALL_SELECTORS = new Set(['0x5ae401dc', '0xac9650d8']);

const APPROVAL_SELECTORS = new Set([
  '0x095ea7b3', // ERC-20 approve
  '0x39509351', // increaseAllowance
  '0xa22cb465', // setApprovalForAll
  '0x87517c45', // Permit2 approve
  '0x2b67b570', // Permit2 permit
  '0xd505accf', // EIP-2612 permit
]);

const BRIDGE_SELECTORS = new Set(['0x7b939232']); // Across depositV3

const DEFI_SELECTORS = new Set([
  '0x617ba037', // supply
  '0xa415bcad', // borrow
  '0x573ade81', // repay
  '0xa1903eab', // Lido submit
  '0xa694fc3a', // stake
  '0x2e17de78', // unstake
  '0x4e71d92d', // claim
  '0xba087652', // ERC-4626 redeem
]);

const NFT_SELECTORS = new Set([
  '0x42842e0e', // ERC-721 safeTransferFrom
  '0xb88d4fde', // ERC-721 safeTransferFrom(data)
  '0xf242432a', // ERC-1155 safeTransferFrom
  '0x40c10f19', // mint(address,uint256)
  '0xa0712d68', // mint(uint256)
  '0xfb0f3ee1', // Seaport fulfillBasicOrder
]);

const UNLIMITED_UINT256 = 1n << 200n;
const UNLIMITED_UINT160 = 1n << 150n;

export function parseBigIntSafe(val) {
  if (val == null || val === '') return 0n;
  if (typeof val === 'bigint') return val;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < 0) return 0n;
    return BigInt(Math.trunc(val));
  }
  const str = String(val).trim();
  if (!str || str === '0x') return 0n;
  try {
    return BigInt(str);
  } catch {
    return 0n;
  }
}

export function weiToEth(wei) {
  const bi = parseBigIntSafe(wei);
  if (bi === 0n) return 0;
  if (bi < 1_000_000_000_000_000_000_000_000n) {
    const num = Number(bi) / 1e18;
    return Number.isFinite(num) ? num : 0;
  }
  const scaled = Number(bi / 1_000_000_000_000n) / 1e6;
  return Number.isFinite(scaled) ? scaled : 0;
}

export function weiToGwei(wei) {
  const bi = parseBigIntSafe(wei);
  const scaled = Number(bi / 1_000_000n) / 1e3;
  return Number.isFinite(scaled) ? scaled : 0;
}

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || '';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function decodeWordHex(input, wordIdx) {
  const start = 10 + wordIdx * 64;
  const end = start + 64;
  if (!input || input.length < end) return null;
  const word = input.slice(start, end);
  if (!/^[0-9a-fA-F]{64}$/.test(word)) return null;
  return word;
}

function decodeWordAddress(input, wordIdx) {
  const word = decodeWordHex(input, wordIdx);
  if (!word) return null;
  return '0x' + word.slice(24).toLowerCase();
}

function decodeWordBigInt(input, wordIdx) {
  const word = decodeWordHex(input, wordIdx);
  if (!word) return null;
  try {
    return BigInt('0x' + word);
  } catch {
    return null;
  }
}

function tokenUnitsToNumber(amountBi, decimals) {
  if (amountBi == null || amountBi <= 0n) return 0;
  const dec = Number.isInteger(decimals) ? decimals : 18;
  const divisor = 10n ** BigInt(Math.max(0, dec - 4));
  const scaled = amountBi / (divisor > 0n ? divisor : 1n);
  const num = Number(scaled) / Math.pow(10, Math.min(dec, 4));
  return Number.isFinite(num) ? num : 0;
}

function formatCompactAmount(val) {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 10_000) return `${Math.round(val / 1_000)}k`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  if (val >= 100) return `${Math.round(val)}`;
  if (val >= 10) return `${val.toFixed(1)}`;
  if (val >= 0.01) return `${val.toFixed(2)}`;
  if (val >= 0.0001) return `${val.toFixed(4)}`;
  return '<0.0001';
}

function formatEthCompact(eth) {
  if (!Number.isFinite(eth) || eth <= 0) return '0';
  if (eth >= 1000) return `${(eth / 1000).toFixed(1)}k`;
  if (eth >= 10) return eth.toFixed(1);
  if (eth >= 1) return eth.toFixed(2);
  if (eth >= 0.01) return eth.toFixed(2);
  return eth.toFixed(3);
}

function isLookalikeAddress(a, b) {
  if (!a || !b || a === b) return false;
  if (!a.startsWith('0x') || !b.startsWith('0x') || a.length !== 42 || b.length !== 42) {
    return false;
  }
  const ah = a.slice(2).toLowerCase();
  const bh = b.slice(2).toLowerCase();
  let leadMatch = 0;
  for (let i = 0; i < 6; i++) {
    if (ah[i] === bh[i]) leadMatch++;
    else break;
  }
  let trailMatch = 0;
  for (let i = 0; i < 6; i++) {
    if (ah[39 - i] === bh[39 - i]) trailMatch++;
    else break;
  }
  return leadMatch >= 3 || trailMatch >= 3;
}

export function lookupProtocol(address) {
  if (!address || typeof address !== 'string') return null;
  return PROTOCOL_MAP.get(address.toLowerCase()) || null;
}

export function lookupCex(address) {
  if (!address || typeof address !== 'string') return null;
  return CEX_MAP.get(address.toLowerCase()) || null;
}

export function lookupToken(address) {
  if (!address || typeof address !== 'string') return null;
  return TOKEN_MAP.get(address.toLowerCase()) || null;
}

function resolveAddressInfo(address) {
  if (!address) return { label: null, approveTag: null };
  const lc = address.toLowerCase();
  const proto = PROTOCOL_MAP.get(lc);
  if (proto) {
    return { label: proto.protocol, approveTag: proto.approveTag || proto.shortTag };
  }
  const cex = CEX_MAP.get(lc);
  if (cex) {
    return { label: cex, approveTag: cexUpper(cex) };
  }
  const tok = TOKEN_MAP.get(lc);
  if (tok) {
    return { label: tok.symbol, approveTag: tok.symbol };
  }
  return { label: shortAddr(lc), approveTag: null };
}

function cexUpper(name) {
  return String(name || 'CEX').split(' ')[0].toUpperCase();
}

function defiVerbForSelector(selector) {
  switch (selector) {
    case '0x617ba037':
    case '0xe8eda9df':
      return { tag: 'SUPPLY', verb: 'Supplying' };
    case '0xa415bcad':
      return { tag: 'BORROW', verb: 'Borrowing' };
    case '0x573ade81':
      return { tag: 'REPAY', verb: 'Repaying' };
    case '0x69328dec':
    case '0x2e1a7d4d':
      return { tag: 'WITHDRAW', verb: 'Withdrawing' };
    case '0xa1903eab':
    case '0xa694fc3a':
      return { tag: 'STAKE', verb: 'Staking' };
    case '0x2e17de78':
      return { tag: 'UNSTAKE', verb: 'Unstaking' };
    case '0x4e71d92d':
      return { tag: 'CLAIM', verb: 'Claiming' };
    case '0xba087652':
      return { tag: 'REDEEM', verb: 'Redeeming' };
    case '0xd0e30db0':
      return { tag: 'DEPOSIT', verb: 'Depositing' };
    default:
      return null;
  }
}

/**
 * Normalize and forensically classify a raw Ethereum JSON-RPC transaction object.
 * @param {object} tx Raw transaction from newPendingTransactions(true)
 * @param {number} [baseFeeGwei=0] Current block base fee in gwei (used for legacy tx priority fee estimate)
 */
export function classifyTx(tx, baseFeeGwei = 0) {
  const hash = tx.hash || '';
  const from = tx.from ? String(tx.from).toLowerCase() : '';
  const to = tx.to ? String(tx.to).toLowerCase() : null;
  const type = tx.type != null ? String(tx.type).toLowerCase() : '0x0';
  const input = typeof tx.input === 'string' ? tx.input.toLowerCase() : '0x';
  const hasCalldata = input.length >= 10;
  const selector = hasCalldata ? input.slice(0, 10) : null;
  const methodName = selector ? (SELECTOR_NAMES.get(selector) || null) : null;

  const valueWei = parseBigIntSafe(tx.value);
  const rawValueEth = weiToEth(valueWei);
  const valueEth = rawValueEth > 0 && rawValueEth < 0.000001
    ? Number(rawValueEth.toPrecision(4))
    : Number(rawValueEth.toFixed(6));
  const gas = Number(parseBigIntSafe(tx.gas));

  const gasPriceGwei = weiToGwei(tx.gasPrice);
  const maxFeeGwei = tx.maxFeePerGas != null
    ? Number(weiToGwei(tx.maxFeePerGas).toFixed(3))
    : Number(gasPriceGwei.toFixed(3));

  let priorityGwei;
  if (tx.maxPriorityFeePerGas != null) {
    priorityGwei = weiToGwei(tx.maxPriorityFeePerGas);
  } else if (baseFeeGwei > 0 && gasPriceGwei > 0) {
    priorityGwei = Math.max(0, gasPriceGwei - baseFeeGwei);
  } else {
    priorityGwei = gasPriceGwei;
  }
  priorityGwei = Number(priorityGwei.toFixed(3));

  const toProto = lookupProtocol(to);
  const fromProto = lookupProtocol(from);
  const protoMatch = toProto || fromProto;
  const toToken = lookupToken(to);
  const toCex = lookupCex(to);
  const fromCex = lookupCex(from);

  const isBlob =
    type === '0x3' ||
    type === '3' ||
    (Array.isArray(tx.blobVersionedHashes) && tx.blobVersionedHashes.length > 0);

  const isMev = priorityGwei >= 2.5 || protoMatch?.kind === 'mev';

  // Decode ERC-20 transfer / transferFrom if present
  const isErc20Transfer = selector === '0xa9059cbb';
  const isErc20TransferFrom = selector === '0x23b872dd';
  let erc20From = null;
  let erc20To = null;
  let erc20AmountBi = null;
  let erc20AmountNum = null;

  if (isErc20Transfer) {
    erc20From = from;
    erc20To = decodeWordAddress(input, 0);
    erc20AmountBi = decodeWordBigInt(input, 1);
  } else if (isErc20TransferFrom) {
    erc20From = decodeWordAddress(input, 0);
    erc20To = decodeWordAddress(input, 1);
    erc20AmountBi = decodeWordBigInt(input, 2);
  }

  let tokenSymbol = toToken ? toToken.symbol : null;
  let tokenAmountFormatted = null;

  if ((isErc20Transfer || isErc20TransferFrom) && erc20AmountBi != null) {
    const decimals = toToken ? toToken.decimals : 18;
    erc20AmountNum = tokenUnitsToNumber(erc20AmountBi, decimals);
    if (toToken) {
      tokenAmountFormatted = formatCompactAmount(erc20AmountNum);
    } else if (erc20AmountBi === 0n) {
      tokenAmountFormatted = '0';
    }
  }

  // Enriched forensic fields
  let kind = 'transfer';
  let protocol = protoMatch ? protoMatch.protocol : (toToken ? toToken.symbol : 'ETH Transfer');
  let actionLabel = 'ETH XFER';
  let actionSummary = 'ETH Transfer';
  let exchangeName = null;
  let exchangeDir = null;
  let approvalScope = null;
  let spenderLabel = null;
  let poisonReason = null;

  // ---------------------------------------------------------------------------
  // Priority 1: Address poisoning / dust spoofing
  // ---------------------------------------------------------------------------
  let isPoison = false;
  if (isErc20TransferFrom && erc20AmountBi != null) {
    if (erc20AmountBi === 0n) {
      isPoison = true;
      poisonReason = '0-value ERC-20 transferFrom spoof';
      actionLabel = '0-VAL SPOOF';
    } else if (erc20AmountBi <= 100n && erc20From && erc20From !== from) {
      isPoison = true;
      poisonReason = 'Dust ERC-20 transferFrom spoof';
      actionLabel = 'DUST SPOOF';
    }
  } else if (isErc20Transfer && erc20AmountBi != null) {
    const isSmallStableDust = toToken && toToken.decimals <= 6 && erc20AmountBi <= 10n;
    const isSmall18Dust = (!toToken || toToken.decimals > 6) && erc20AmountBi <= 1000n;
    if (erc20AmountBi === 0n) {
      isPoison = true;
      poisonReason = '0-value ERC-20 transfer spoof';
      actionLabel = '0-VAL SPOOF';
    } else if (isSmallStableDust || isSmall18Dust) {
      isPoison = true;
      poisonReason = 'Micro-dust token poisoning';
      actionLabel = 'DUST SPOOF';
    }
  } else if (!hasCalldata && to && valueWei > 0n) {
    const toIsKnown = Boolean(toProto || toToken || toCex);
    if (valueWei <= 10_000_000_000_000n && isLookalikeAddress(from, to)) {
      isPoison = true;
      poisonReason = 'Lookalike dust spoof';
      actionLabel = 'SPOOF DUST';
    } else if (valueWei <= 5_000_000_000_000n && !toIsKnown) {
      isPoison = true;
      poisonReason = 'Micro-dust ETH poisoning';
      actionLabel = 'DUST SPOOF';
    }
  }

  if (isPoison) {
    kind = 'poison';
    protocol = toToken ? `${toToken.symbol} Spoof` : 'Dust Poisoning';
    actionSummary = `Address Poisoning — ${poisonReason}`;
  }
  // ---------------------------------------------------------------------------
  // Priority 2: EIP-4844 Blob tx
  // ---------------------------------------------------------------------------
  else if (isBlob) {
    kind = 'blob';
    const tag = protoMatch?.shortTag || null;
    protocol = protoMatch ? `${protoMatch.protocol} Blob` : 'EIP-4844 Blob';
    actionLabel = tag ? `${tag} BLOB` : 'EIP-4844 BLOB';
    actionSummary = protoMatch
      ? `Posting ${protoMatch.protocol} EIP-4844 Blob`
      : 'Posting EIP-4844 Blob';
  }
  // ---------------------------------------------------------------------------
  // Priority 3: Contract deployment
  // ---------------------------------------------------------------------------
  else if (!to) {
    kind = 'deploy';
    protocol = 'Contract Deploy';
    actionLabel = 'DEPLOY';
    actionSummary = 'Deploying Smart Contract';
  }
  // ---------------------------------------------------------------------------
  // Priority 4: Token / NFT / Permit2 Approval
  // ---------------------------------------------------------------------------
  else if (selector && APPROVAL_SELECTORS.has(selector)) {
    kind = 'approval';
    let spenderAddr = null;
    let amtBi = null;
    let unlimitedCutoff = UNLIMITED_UINT256;

    if (selector === '0x095ea7b3' || selector === '0x39509351') {
      spenderAddr = decodeWordAddress(input, 0);
      amtBi = decodeWordBigInt(input, 1);
    } else if (selector === '0xa22cb465') {
      spenderAddr = decodeWordAddress(input, 0);
      const flag = decodeWordBigInt(input, 1);
      amtBi = flag === 0n ? 0n : UNLIMITED_UINT256;
    } else if (selector === '0x87517c45') {
      const permitTokenAddr = decodeWordAddress(input, 0);
      const permitTok = lookupToken(permitTokenAddr);
      if (permitTok) tokenSymbol = permitTok.symbol;
      spenderAddr = decodeWordAddress(input, 1);
      amtBi = decodeWordBigInt(input, 2);
      unlimitedCutoff = UNLIMITED_UINT160;
    } else if (selector === '0x2b67b570') {
      const permitTokenAddr = decodeWordAddress(input, 1);
      const permitTok = lookupToken(permitTokenAddr);
      if (permitTok) tokenSymbol = permitTok.symbol;
      amtBi = decodeWordBigInt(input, 2);
      spenderAddr = decodeWordAddress(input, 5);
      unlimitedCutoff = UNLIMITED_UINT160;
    } else if (selector === '0xd505accf') {
      spenderAddr = decodeWordAddress(input, 1);
      amtBi = decodeWordBigInt(input, 2);
    }

    const spenderInfo = resolveAddressInfo(spenderAddr);
    spenderLabel = spenderInfo.label;
    const shortSpender = spenderInfo.approveTag;
    const tokName = tokenSymbol || 'Token';

    if (amtBi === 0n) {
      approvalScope = 'revoke';
      actionLabel = tokenSymbol ? `REVOKE ${tokenSymbol}` : 'REVOKE';
      actionSummary = spenderLabel
        ? `Revoking ${tokName} Approval for ${spenderLabel}`
        : `Revoking ${tokName} Approval`;
    } else if (amtBi != null && amtBi >= unlimitedCutoff) {
      approvalScope = 'unlimited';
      if (shortSpender && `∞ APPROVE ${shortSpender}`.length <= 16) {
        actionLabel = `∞ APPROVE ${shortSpender}`;
      } else if (tokenSymbol && `∞ APPROVE ${tokenSymbol}`.length <= 16) {
        actionLabel = `∞ APPROVE ${tokenSymbol}`;
      } else {
        actionLabel = '∞ APPROVE';
      }
      actionSummary = spenderLabel
        ? `Unlimited ${tokName} Approval for ${spenderLabel}`
        : `Unlimited ${tokName} Approval`;
    } else {
      approvalScope = 'limited';
      if (tokenSymbol && `APPROVE ${tokenSymbol}`.length <= 15) {
        actionLabel = `APPROVE ${tokenSymbol}`;
      } else if (shortSpender && `APPROVE ${shortSpender}`.length <= 15) {
        actionLabel = `APPROVE ${shortSpender}`;
      } else {
        actionLabel = 'APPROVE';
      }
      actionSummary = spenderLabel
        ? `Approving ${tokName} for ${spenderLabel}`
        : `Approving ${tokName}`;
    }
    protocol = tokenSymbol ? `${tokenSymbol} Approval` : (protoMatch?.protocol || 'Token Approval');
  }
  // ---------------------------------------------------------------------------
  // Priority 5: CEX Deposit / Withdrawal (Direct ETH or ERC-20)
  // ---------------------------------------------------------------------------
  else if (
    toCex ||
    fromCex ||
    ((isErc20Transfer || isErc20TransferFrom) && (lookupCex(erc20To) || lookupCex(erc20From)))
  ) {
    kind = 'exchange';
    const erc20ToCex = (isErc20Transfer || isErc20TransferFrom) ? lookupCex(erc20To) : null;
    const erc20FromCex = (isErc20Transfer || isErc20TransferFrom) ? lookupCex(erc20From) : null;

    if (erc20ToCex) {
      exchangeName = erc20ToCex;
      exchangeDir = 'deposit';
      actionLabel = tokenSymbol
        ? `${tokenSymbol} → ${cexUpper(exchangeName)}`
        : `→ ${cexUpper(exchangeName)}`;
      const amtPart = tokenSymbol && tokenAmountFormatted
        ? `${tokenAmountFormatted} ${tokenSymbol}`
        : (tokenSymbol || 'Tokens');
      actionSummary = `Depositing ${amtPart} to ${exchangeName}`;
    } else if (erc20FromCex) {
      exchangeName = erc20FromCex;
      exchangeDir = 'withdrawal';
      actionLabel = tokenSymbol
        ? `${cexUpper(exchangeName)} → ${tokenSymbol}`
        : `${cexUpper(exchangeName)} →`;
      const amtPart = tokenSymbol && tokenAmountFormatted
        ? `${tokenAmountFormatted} ${tokenSymbol}`
        : (tokenSymbol || 'Tokens');
      actionSummary = `Withdrawing ${amtPart} from ${exchangeName}`;
    } else if (toCex) {
      exchangeName = toCex;
      exchangeDir = 'deposit';
      actionLabel = `→ ${cexUpper(exchangeName)}`;
      actionSummary = valueEth >= 0.001
        ? `Depositing ${formatEthCompact(valueEth)} Ξ to ${exchangeName}`
        : `Depositing to ${exchangeName}`;
    } else {
      exchangeName = fromCex;
      exchangeDir = 'withdrawal';
      actionLabel = `${cexUpper(exchangeName)} →`;
      actionSummary = valueEth >= 0.001
        ? `Withdrawing ${formatEthCompact(valueEth)} Ξ from ${exchangeName}`
        : `Withdrawing from ${exchangeName}`;
    }
    protocol = exchangeName;
  }
  // ---------------------------------------------------------------------------
  // Priority 6: DEX Swap / Aggregator / Intent Router
  // ---------------------------------------------------------------------------
  else if (
    protoMatch?.kind === 'swap' ||
    (selector && SWAP_SELECTORS.has(selector)) ||
    (selector && DEX_MULTICALL_SELECTORS.has(selector) && toProto?.kind === 'swap')
  ) {
    kind = 'swap';
    protocol = protoMatch ? protoMatch.protocol : 'DEX Router';
    // Penguin pill already prepends `⇄`, so keep venue label crisp without repeating "SWAP"
    actionLabel = protoMatch?.shortTag || 'DEX SWAP';
    const prep = protoMatch?.prep || 'on';
    actionSummary = protoMatch
      ? `Swapping ${prep} ${protoMatch.protocol}`
      : 'Swapping on DEX Router';
  }
  // ---------------------------------------------------------------------------
  // Priority 7: MEV / High Priority Fee
  // ---------------------------------------------------------------------------
  else if (isMev) {
    kind = 'mev';
    protocol = protoMatch ? protoMatch.protocol : (toToken ? toToken.symbol : 'MEV Priority');
    actionLabel = protoMatch?.shortTag
      ? `${protoMatch.shortTag} MEV`
      : `MEV ${priorityGwei.toFixed(1)}g`;
    actionSummary = protoMatch
      ? `Priority MEV via ${protoMatch.protocol} (${priorityGwei.toFixed(1)} gwei)`
      : `High-Priority MEV Tx (${priorityGwei.toFixed(1)} gwei tip)`;
  }
  // ---------------------------------------------------------------------------
  // Priority 8: Whale (ETH >= 5 or stablecoin transfer >= 50,000)
  // ---------------------------------------------------------------------------
  else if (
    valueEth >= 5 ||
    ((isErc20Transfer || isErc20TransferFrom) && toToken?.isStable && erc20AmountNum >= 50_000)
  ) {
    kind = 'whale';
    if (valueEth >= 5) {
      protocol = protoMatch ? protoMatch.protocol : 'ETH Whale';
      actionLabel = `${formatEthCompact(valueEth)} Ξ WHALE`;
      actionSummary = `Whale Transfer — ${formatEthCompact(valueEth)} Ξ`;
    } else {
      protocol = `${toToken.symbol} Whale`;
      actionLabel = `${tokenAmountFormatted} ${toToken.symbol}`;
      actionSummary = `Whale Transfer — ${tokenAmountFormatted} ${toToken.symbol}`;
    }
  }
  // ---------------------------------------------------------------------------
  // Priority 9: Non-poison ERC-20 Token Transfer
  // ---------------------------------------------------------------------------
  else if (isErc20Transfer || isErc20TransferFrom) {
    kind = 'token';
    protocol = toToken ? toToken.symbol : 'ERC-20 Token';
    actionLabel =
      tokenSymbol && tokenAmountFormatted
        ? `${tokenAmountFormatted} ${tokenSymbol}`
        : (tokenSymbol || 'ERC-20');
    actionSummary =
      tokenSymbol && tokenAmountFormatted
        ? `Sending ${tokenAmountFormatted} ${tokenSymbol}`
        : (tokenSymbol ? `Transferring ${tokenSymbol}` : 'Transferring ERC-20 Token');
  }
  // ---------------------------------------------------------------------------
  // Priority 10: Bridge
  // ---------------------------------------------------------------------------
  else if (protoMatch?.kind === 'bridge' || (selector && BRIDGE_SELECTORS.has(selector))) {
    kind = 'bridge';
    protocol = protoMatch ? protoMatch.protocol : 'Across Bridge';
    if (protoMatch?.prep === 'to') {
      actionLabel = `→ ${protoMatch.shortTag}`;
      actionSummary = `Bridging to ${protoMatch.protocol}`;
    } else {
      actionLabel = protoMatch?.shortTag || 'BRIDGE';
      actionSummary = `Bridging via ${protocol}`;
    }
  }
  // ---------------------------------------------------------------------------
  // Priority 11: DeFi Lending / Staking / WETH Wrap
  // ---------------------------------------------------------------------------
  else if (
    protoMatch?.kind === 'defi' ||
    (toToken?.symbol === 'WETH' && (selector === '0xd0e30db0' || selector === '0x2e1a7d4d')) ||
    (selector && DEFI_SELECTORS.has(selector))
  ) {
    kind = 'defi';
    if (toToken?.symbol === 'WETH' && (selector === '0xd0e30db0' || selector === '0x2e1a7d4d')) {
      protocol = 'WETH';
      if (selector === '0xd0e30db0') {
        actionLabel = 'WRAP ETH';
        actionSummary = valueEth >= 0.001
          ? `Wrapping ${formatEthCompact(valueEth)} Ξ to WETH`
          : 'Wrapping ETH to WETH';
      } else {
        actionLabel = 'UNWRAP ETH';
        actionSummary = 'Unwrapping WETH to ETH';
      }
    } else {
      const defiAction = defiVerbForSelector(selector);
      protocol = protoMatch ? protoMatch.protocol : 'DeFi Protocol';
      if (protoMatch && defiAction) {
        const combo = `${protoMatch.shortTag} ${defiAction.tag}`;
        actionLabel = combo.length <= 15 ? combo : protoMatch.shortTag;
        if (protoMatch.shortTag === 'LIDO' && defiAction.tag === 'STAKE') {
          actionSummary = 'Staking ETH on Lido';
        } else {
          actionSummary = `${defiAction.verb} on ${protoMatch.protocol}`;
        }
      } else if (protoMatch) {
        actionLabel = protoMatch.shortTag || 'DEFI';
        actionSummary = `Interacting with ${protoMatch.protocol}`;
      } else if (defiAction) {
        actionLabel = defiAction.tag;
        actionSummary = `${defiAction.verb} on DeFi`;
      } else {
        actionLabel = 'DEFI';
        actionSummary = 'DeFi Interaction';
      }
    }
  }
  // ---------------------------------------------------------------------------
  // Priority 12: NFT Marketplace / Mint / SafeTransfer
  // ---------------------------------------------------------------------------
  else if (protoMatch?.kind === 'nft' || (selector && NFT_SELECTORS.has(selector))) {
    kind = 'nft';
    protocol = protoMatch ? protoMatch.protocol : 'NFT';
    if (selector === '0x40c10f19' || selector === '0xa0712d68') {
      actionLabel = 'NFT MINT';
      actionSummary = protoMatch ? `Minting NFT on ${protoMatch.protocol}` : 'Minting NFT';
    } else if (protoMatch?.shortTag) {
      actionLabel = protoMatch.shortTag;
      actionSummary = `Trading NFT on ${protoMatch.protocol}`;
    } else {
      actionLabel = 'NFT XFER';
      actionSummary = 'Transferring NFT';
    }
  }
  // ---------------------------------------------------------------------------
  // Priority 13: Plain ETH Transfer / Generic Contract Call
  // ---------------------------------------------------------------------------
  else {
    kind = 'transfer';
    if (hasCalldata) {
      protocol = toToken ? toToken.symbol : 'Contract Call';
      actionLabel = methodName ? methodName.slice(0, 10).toUpperCase() : 'CALL';
      actionSummary = methodName
        ? `Calling ${methodName}() on ${protocol}`
        : `Contract Call to ${shortAddr(to)}`;
    } else {
      protocol = 'ETH Transfer';
      actionLabel = valueEth >= 0.001 ? `${formatEthCompact(valueEth)} Ξ` : 'ETH XFER';
      actionSummary = valueEth >= 0.001
        ? `Sending ${formatEthCompact(valueEth)} Ξ`
        : 'ETH Transfer';
    }
  }

  return {
    hash,
    from,
    to,
    valueEth,
    priorityGwei,
    maxFeeGwei,
    gas,
    type,
    kind,
    protocol,
    seenAt: Date.now(),
    actionLabel,
    actionSummary,
    methodName,
    tokenSymbol,
    tokenAmountFormatted,
    exchangeName,
    exchangeDir,
    approvalScope,
    spenderLabel,
    poisonReason,
    isMev,
  };
}

export { PROTOCOL_MAP, CEX_MAP, TOKEN_MAP };
