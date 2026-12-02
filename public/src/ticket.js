// Marathon HUD × Boarding-Pass PBS Inspector Drawer
// Renders Sealed Block / PBS Slot Tickets, Builder Quarry Tickets, and Mempool Tx Penguin Tickets.

import { getBuilderColor, getActiveThemeName } from './themes.js';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtInt(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  return Math.round(num).toLocaleString('en-US');
}

function fmtEth(v, digits = 4) {
  const num = Number(v);
  if (!Number.isFinite(num)) return '—';
  if (num === 0) return '0.0000';
  if (num >= 10) return num.toFixed(2);
  if (num >= 1) return num.toFixed(3);
  return num.toFixed(digits);
}

function fmtUsd(eth, ethUsd) {
  const e = Number(eth);
  const p = Number(ethUsd);
  if (!Number.isFinite(e) || !Number.isFinite(p) || p <= 0) return '';
  const usd = e * p;
  if (usd >= 1000) return `$${usd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (usd >= 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(3)}`;
}

function shortHash(hash, head = 8, tail = 6) {
  const s = String(hash || '');
  if (!s) return '—';
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

// Deterministic single-path SVG barcode strip generated from any hash / seed string
function renderBarcodeSvg(seed, serialLeft, serialRight) {
  const str = String(seed || '0xmempoolfm');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const segs = [];
  let x = 0;
  const totalW = 340;
  while (x < totalW - 4) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const u = h >>> 0;
    const barW = 1 + (u % 4);
    const gapW = 1 + ((u >>> 3) % 3);
    const tall = (u & 7) !== 0 ? 18 : 13;
    if (x + barW <= totalW) {
      segs.push(`M${x},0h${barW}v${tall}h-${barW}Z`);
    }
    x += barW + gapW;
  }

  return `
    <div class="ticket-barcode">
      <svg class="barcode-svg" viewBox="0 0 ${totalW} 18" preserveAspectRatio="none" aria-hidden="true">
        <path d="${segs.join('')}" fill="currentColor" />
      </svg>
      <div class="barcode-serial">
        <span>${escapeHtml(serialLeft)}</span>
        <span>${escapeHtml(serialRight)}</span>
      </div>
    </div>
  `;
}

function renderGasSegments(gasUsed, gasLimit) {
  const used = Number(gasUsed) || 0;
  const limit = Number(gasLimit) || 30_000_000;
  const ratio = Math.max(0, Math.min(1, limit > 0 ? used / limit : 0));
  const totalSegs = 24;
  const exactFill = ratio * totalSegs;
  const fullCount = Math.floor(exactFill);
  const hasPartial = exactFill - fullCount >= 0.25 && fullCount < totalSegs;
  const isHigh = ratio >= 0.82;

  let html = '<div class="gas-segments" role="img" aria-label="Gas utilization">';
  for (let i = 0; i < totalSegs; i++) {
    if (i < fullCount) {
      html += `<span class="gas-seg is-filled${isHigh ? ' is-high' : ''}"></span>`;
    } else if (i === fullCount && hasPartial) {
      html += '<span class="gas-seg is-dither"></span>';
    } else {
      html += '<span class="gas-seg"></span>';
    }
  }
  html += '</div>';
  return {
    html,
    pct: (ratio * 100).toFixed(1),
    usedM: (used / 1e6).toFixed(2),
    limitM: (limit / 1e6).toFixed(1),
  };
}

function renderBlobPips(blobCount) {
  const count = Math.max(0, Number(blobCount) || 0);
  const capacity = Math.max(6, count > 6 ? 9 : 6);
  let html = '<div class="blob-pips">';
  for (let i = 0; i < capacity; i++) {
    const active = i < count;
    html += `<span class="blob-pip${active ? ' is-active' : ''}" title="${active ? 'EIP-4844 Blob' : 'Unused blob slot'}">${active ? '◆' : ''}</span>`;
  }
  html += '</div>';
  return html;
}

function copyText(text, btnEl) {
  if (!text || !navigator.clipboard) return;
  navigator.clipboard.writeText(text).then(() => {
    if (!btnEl) return;
    const prev = btnEl.textContent;
    btnEl.textContent = '✓';
    setTimeout(() => {
      btnEl.textContent = prev;
    }, 900);
  }).catch(() => {});
}

const TX_MIX_ORDER = [
  { key: 'swap', glyph: '⇄', label: 'SWAP', dot: 'tx-dot-swap' },
  { key: 'token', glyph: '◉', label: 'TOKEN', dot: 'tx-dot-token' },
  { key: 'exchange', glyph: '→', label: 'CEX', dot: 'tx-dot-exchange' },
  { key: 'approval', glyph: '✎', label: 'APPROVE', dot: 'tx-dot-approval' },
  { key: 'poison', glyph: '☠', label: 'POISON', dot: 'tx-dot-poison' },
  { key: 'blob', glyph: '◆', label: 'BLOB', dot: 'tx-dot-blob' },
  { key: 'whale', glyph: '★', label: 'WHALE', dot: 'tx-dot-whale' },
  { key: 'mev', glyph: '⚡', label: 'MEV', dot: 'tx-dot-mev' },
  { key: 'defi', glyph: '◩', label: 'DEFI', dot: '' },
  { key: 'bridge', glyph: '⇶', label: 'BRIDGE', dot: '' },
  { key: 'nft', glyph: '◈', label: 'NFT', dot: '' },
  { key: 'deploy', glyph: '⌘', label: 'DEPLOY', dot: '' },
  { key: 'transfer', glyph: 'Ξ', label: 'XFER', dot: '' },
];

function renderBlockTxMixHtml(counts, txCount) {
  if (!counts || typeof counts !== 'object') return '';
  const items = [];
  let sum = 0;
  for (const meta of TX_MIX_ORDER) {
    const n = Number(counts[meta.key] || 0);
    if (n > 0) {
      sum += n;
      items.push(`
        <span class="tx-mix-pill${meta.key === 'poison' ? ' is-poison' : ''}">
          ${meta.dot ? `<span class="tx-pill-dot ${meta.dot}" aria-hidden="true"></span>` : ''}
          <span>${meta.glyph} ${n} ${meta.label}</span>
        </span>
      `);
    }
  }
  if (!items.length) return '';
  const total = Number(txCount) > 0 ? Number(txCount) : sum;
  return `
    <div class="ticket-section">
      <div class="ticket-sec-head">
        <span>BLOCK TX MIX</span>
        <span>${fmtInt(total)} TXS</span>
      </div>
      <div class="tx-mix-list">${items.join('')}</div>
    </div>
  `;
}

function renderNotableTxsHtml(topTxs) {
  if (!Array.isArray(topTxs) || topTxs.length === 0) return '';
  const rows = topTxs
    .slice(0, 6)
    .map((tx, idx) => {
      const kind = String(tx.kind || 'transfer').toLowerCase();
      const label = tx.actionLabel || tx.protocol || kind.toUpperCase();
      const summary = tx.actionSummary || tx.poisonReason || tx.protocol || '';
      return `
        <button type="button" class="notable-tx-row" data-block-tx-idx="${idx}">
          <span class="kind-badge kind-${escapeHtml(kind)}">${escapeHtml(kind.toUpperCase())}</span>
          <span class="notable-tx-text">
            <strong class="notable-tx-label">${escapeHtml(label)}</strong>
            ${summary && summary !== label ? `<span class="notable-tx-sum">${escapeHtml(summary)}</span>` : ''}
          </span>
          <span class="notable-tx-arrow" aria-hidden="true">▸</span>
        </button>
      `;
    })
    .join('');

  return `
    <div class="ticket-section">
      <div class="ticket-sec-head">
        <span>NOTABLE TXS IN BLOCK</span>
        <span>TAP TO INSPECT</span>
      </div>
      <div class="notable-tx-list">${rows}</div>
    </div>
  `;
}

export function createTicketDrawer(
  containerEl,
  { onClose, onSelectSlot, onSoloBuilder, fetchSlotDetail } = {}
) {
  let current = null; // { kind: 'block' | 'builder' | 'tx', data, meta }
  let ethUsd = 0;
  let fetchSeq = 0;

  function close() {
    current = null;
    containerEl.hidden = true;
    containerEl.innerHTML = '';
    if (onClose) onClose();
  }

  function bindCommonHandlers() {
    const closeBtn = containerEl.querySelector('[data-action="close"]');
    if (closeBtn) closeBtn.addEventListener('click', close);

    containerEl.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.dataset.copy, btn));
    });

    containerEl.querySelectorAll('[data-slot-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.slotJump);
        if (Number.isFinite(slot) && onSelectSlot) {
          onSelectSlot(slot);
        }
      });
    });

    const soloBtn = containerEl.querySelector('[data-solo-builder]');
    if (soloBtn && onSoloBuilder) {
      soloBtn.addEventListener('click', () => {
        const name = soloBtn.dataset.soloBuilder;
        onSoloBuilder(name);
      });
    }
  }

  function renderBlockTicket(block, auction, loadingSlot, adjacentSlots) {
    const themeName = getActiveThemeName();
    const slot = block.slot ?? auction?.slot ?? null;
    const blockNum = block.blockNumber ?? block.number ?? auction?.delivered?.blockNumber ?? null;
    const blockHash = block.blockHash || block.hash || auction?.delivered?.blockHash || '';
    const builder =
      block.builder ||
      auction?.delivered?.builder ||
      block.extraDataLabel ||
      'Vanilla / Unknown';
    const rewardEth = Number(
      block.valueEth ??
        block.rewardEth ??
        auction?.delivered?.valueEth ??
        0
    );
    const builderCol = getBuilderColor(builder, themeName);
    const shortfall = block.shortfall || auction?.shortfall || null;
    const gas = renderGasSegments(
      block.gasUsed ?? auction?.delivered?.gasUsed,
      block.gasLimit ?? auction?.delivered?.gasLimit ?? 30_000_000
    );
    const baseFee = Number(block.baseFeeGwei);
    const blobCount = Number(block.blobCount ?? 0);
    const relays = Array.isArray(block.relays) && block.relays.length
      ? block.relays
      : Array.isArray(auction?.delivered?.relays)
        ? auction.delivered.relays
        : [];
    const proposer =
      block.proposerFeeRecipient ||
      block.feeRecipient ||
      auction?.delivered?.proposerFeeRecipient ||
      '';

    // Competing builders table
    const builders = Array.isArray(auction?.builders) ? auction.builders : [];
    let buildersHtml = '';
    if (loadingSlot) {
      buildersHtml = '<div class="loading-note">◷ FETCHING SLOT AUCTION TELEMETRY…</div>';
    } else if (builders.length > 0) {
      const rows = builders
        .slice(0, 8)
        .map((b, idx) => {
          const bName = b.name || b.builder || `Builder ${idx + 1}`;
          const maxBid = Number(b.maxBidEth ?? 0);
          const delta = rewardEth > 0 ? maxBid - rewardEth : 0;
          const isWinner =
            bName.toLowerCase() === String(builder).toLowerCase() ||
            (idx === 0 && Math.abs(delta) < 1e-6);
          const col = getBuilderColor(b.colorIdx ?? bName, themeName);
          const deltaStr = isWinner
            ? '★ WIN'
            : `${delta >= 0 ? '+' : ''}${fmtEth(delta, 4)}`;
          const deltaCls = isWinner ? '' : delta > 0.00005 ? 'delta-pos' : 'delta-neg';
          return `
            <tr class="${isWinner ? 'is-winner' : ''}">
              <td>${idx + 1}</td>
              <td>
                <span class="bid-table-builder" title="${escapeHtml(bName)}">
                  <span class="builder-swatch" style="background:${col}"></span>
                  <span>${escapeHtml(bName)}</span>
                </span>
              </td>
              <td class="num">${fmtEth(maxBid, 4)}</td>
              <td class="num ${deltaCls}">${deltaStr}</td>
              <td class="num">${b.bidCount ?? b.points?.length ?? '—'}</td>
            </tr>
          `;
        })
        .join('');

      buildersHtml = `
        <table class="bid-table">
          <thead>
            <tr>
              <th>#</th>
              <th>BUILDER</th>
              <th class="num">MAX Ξ</th>
              <th class="num">Δ WIN</th>
              <th class="num">BIDS</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    } else {
      buildersHtml = '<div class="loading-note">◇ NO BID TRACE ARCHIVED FOR THIS SLOT</div>';
    }

    const prevSlot = adjacentSlots?.prev ?? null;
    const nextSlot = adjacentSlots?.next ?? null;

    const blockTxCounts =
      block.txTypeCounts ||
      auction?.delivered?.txTypeCounts ||
      auction?.txTypeCounts ||
      null;
    const blockTxCount =
      block.txCount ?? block.numTx ?? auction?.delivered?.txCount ?? auction?.delivered?.numTx ?? null;
    const blockTopTxs =
      (Array.isArray(block.topTxs) && block.topTxs.length && block.topTxs) ||
      (Array.isArray(auction?.delivered?.topTxs) && auction.delivered.topTxs.length && auction.delivered.topTxs) ||
      (Array.isArray(auction?.topTxs) && auction.topTxs.length && auction.topTxs) ||
      (Array.isArray(block.curatedTxs) && block.curatedTxs.length && block.curatedTxs.slice(0, 6)) ||
      [];

    const etherscanHref = blockNum
      ? `https://etherscan.io/block/${encodeURIComponent(blockNum)}`
      : blockHash
        ? `https://etherscan.io/block/${encodeURIComponent(blockHash)}`
        : null;

    containerEl.innerHTML = `
      <div class="ticket-stub">
        <div class="ticket-top-row">
          <span class="ticket-kicker">◆ BOARDING PASS // PBS PAYLOAD</span>
          <div class="ticket-actions">
            <button type="button" class="ticket-icon-btn" data-slot-jump="${prevSlot ?? ''}" ${prevSlot ? '' : 'disabled'} title="Previous slot">◀</button>
            <button type="button" class="ticket-icon-btn" data-slot-jump="${nextSlot ?? ''}" ${nextSlot ? '' : 'disabled'} title="Next slot">▶</button>
            <button type="button" class="ticket-icon-btn" data-action="close" aria-label="Close inspector">×</button>
          </div>
        </div>
        <div class="ticket-title-row">
          <h2 class="ticket-title">${slot ? `SLOT #${fmtInt(slot)}` : 'SEALED BLOCK'}</h2>
          <span class="ticket-subtitle">${blockNum ? `BLK #${fmtInt(blockNum)}` : ''}</span>
        </div>
        ${renderBarcodeSvg(
          blockHash || `${slot}-${blockNum}`,
          blockHash ? shortHash(blockHash, 10, 6) : `SLOT-${slot ?? 'LIVE'}`,
          'MAINNET // POS'
        )}
      </div>

      <div class="ticket-body">
        <div class="ticket-hero-metric">
          <div class="hero-builder-wrap">
            <span class="hero-k">WINNING BUILDER</span>
            <span class="hero-builder">
              <span class="builder-swatch" style="background:${builderCol}"></span>
              <span>${escapeHtml(builder)}</span>
            </span>
          </div>
          <div class="hero-reward">
            <span class="hero-reward-eth">${rewardEth > 0 ? `${fmtEth(rewardEth, 4)} Ξ` : 'SELF-BUILT (VANILLA)'}</span>
            <span class="hero-reward-usd">${rewardEth > 0 ? fmtUsd(rewardEth, ethUsd) : 'No MEV-Boost relay bid'}</span>
          </div>
        </div>

        ${
          shortfall && Number(shortfall.deltaEth) > 0.00005
            ? `
          <div class="ticket-alert">
            <strong>⚡ BID SHORTFALL · +${fmtEth(shortfall.deltaEth, 4)} Ξ</strong><br />
            ${escapeHtml(shortfall.peakBuilder || 'Higher bid')} bid ${fmtEth(shortfall.peakEth, 4)} Ξ
            (${escapeHtml(String(shortfall.reason || 'arrived-later').toUpperCase())})
          </div>
        `
            : ''
        }

        ${renderBlockTxMixHtml(blockTxCounts, blockTxCount)}

        ${renderNotableTxsHtml(blockTopTxs)}

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>GAS UTILIZATION</span>
            <span>${Number.isFinite(baseFee) ? `BASE ${baseFee.toFixed(2)} gwei` : `${gas.pct}%`}</span>
          </div>
          ${gas.html}
          <div class="gas-caption">
            <span>${gas.usedM}M / ${gas.limitM}M GAS</span>
            <span>${gas.pct}% FULL</span>
          </div>
        </div>

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>EIP-4844 BLOBS</span>
            <span>${blobCount} BLOB${blobCount === 1 ? '' : 'S'}</span>
          </div>
          <div class="blob-row">
            ${renderBlobPips(blobCount)}
            <span class="ticket-subtitle">${(blobCount * 128).toLocaleString('en-US')} KB</span>
          </div>
        </div>

        ${
          relays.length > 0
            ? `
          <div class="ticket-section">
            <div class="ticket-sec-head">
              <span>DELIVERED RELAYS</span>
              <span>${relays.length}</span>
            </div>
            <div class="relay-list">
              ${relays.map((r) => `<span class="relay-pill">${escapeHtml(r)}</span>`).join('')}
            </div>
          </div>
        `
            : ''
        }

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>COMPETING BUILDERS</span>
            <span>${builders.length ? `${builders.length} ACTIVE` : ''}</span>
          </div>
          ${buildersHtml}
        </div>

        ${
          proposer
            ? `
          <div class="ticket-section">
            <div class="ticket-sec-head">
              <span>PROPOSER FEE RECIPIENT</span>
            </div>
            <div class="addr-row">
              <span class="addr-val" title="${escapeHtml(proposer)}">${escapeHtml(shortHash(proposer, 12, 8))}</span>
              <button type="button" class="ticket-icon-btn" data-copy="${escapeHtml(proposer)}" title="Copy address">COPY</button>
            </div>
          </div>
        `
            : ''
        }

        ${
          etherscanHref
            ? `<a class="ticket-link" href="${etherscanHref}" target="_blank" rel="noopener noreferrer">VIEW ON ETHERSCAN ↗</a>`
            : ''
        }
      </div>
    `;

    bindCommonHandlers();

    containerEl.querySelectorAll('[data-block-tx-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.blockTxIdx);
        const tx = blockTopTxs[idx];
        if (!tx) return;
        const backBlock = { block, auction, adjacentSlots };
        current = { kind: 'tx', data: tx, backBlock };
        renderTxTicket(tx, backBlock);
      });
    });
  }

  function renderBuilderTicket(entity, { currentAuction, recentBlocks = [], soloBuilder = null } = {}) {
    const themeName = getActiveThemeName();
    const bName =
      typeof entity.builder === 'string'
        ? entity.builder
        : entity.builder?.name || entity.name || 'Builder';
    const builderObj =
      currentAuction?.builders?.find((b) => (b.name || b.builder) === bName) ||
      (typeof entity.builder === 'object' ? entity.builder : null);
    const col = getBuilderColor(builderObj?.colorIdx ?? bName, themeName);
    const currentBid = Number(entity.currentBidEth ?? builderObj?.maxBidEth ?? 0);
    const bidCount = builderObj?.bidCount ?? builderObj?.points?.length ?? entity.bidCount ?? 0;
    const isLeader = Boolean(entity.isLeader);
    const isSolo = soloBuilder === bName;

    const wins = recentBlocks.filter(
      (blk) => blk.builder && blk.builder.toLowerCase() === bName.toLowerCase()
    );

    const winsHtml = wins.length
      ? `<div class="wins-list">
          ${wins
            .slice(0, 8)
            .map(
              (blk) => `
              <button type="button" class="win-row" data-slot-jump="${blk.slot ?? ''}">
                <span>SLOT #${fmtInt(blk.slot)} · BLK #${fmtInt(blk.blockNumber)}</span>
                <strong>${fmtEth(blk.valueEth ?? blk.rewardEth ?? 0, 4)} Ξ</strong>
              </button>
            `
            )
            .join('')}
        </div>`
      : '<div class="loading-note">◇ NO RECENT BLOCK WINS IN WINDOW</div>';

    containerEl.innerHTML = `
      <div class="ticket-stub">
        <div class="ticket-top-row">
          <span class="ticket-kicker">◆ BUILDER QUARRY // TELEMETRY</span>
          <div class="ticket-actions">
            <button type="button" class="ticket-icon-btn" data-action="close" aria-label="Close inspector">×</button>
          </div>
        </div>
        <div class="ticket-title-row">
          <h2 class="ticket-title">${escapeHtml(bName.toUpperCase())}</h2>
          <span class="kind-badge">${isLeader ? '◆ LEADING' : '◇ BIDDING'}</span>
        </div>
        ${renderBarcodeSvg(bName, `BUILDER // ${bName.toUpperCase()}`, currentAuction?.slot ? `SLOT #${fmtInt(currentAuction.slot)}` : 'LIVE')}
      </div>

      <div class="ticket-body">
        <div class="ticket-hero-metric">
          <div class="hero-builder-wrap">
            <span class="hero-k">CURRENT SLOT BID</span>
            <span class="hero-builder">
              <span class="builder-swatch" style="background:${col}"></span>
              <span>${isLeader ? 'FRONTIER LEADER' : 'CONTENDER'}</span>
            </span>
          </div>
          <div class="hero-reward">
            <span class="hero-reward-eth">${fmtEth(currentBid, 4)} Ξ</span>
            <span class="hero-reward-usd">${fmtUsd(currentBid, ethUsd)}</span>
          </div>
        </div>

        <div class="metric-grid">
          <div class="metric-box">
            <span class="k">NEW-HIGH BIDS</span>
            <span class="v">${fmtInt(bidCount)}</span>
          </div>
          <div class="metric-box">
            <span class="k">RECENT WINS</span>
            <span class="v">${wins.length} / ${recentBlocks.length}</span>
          </div>
        </div>

        <button type="button" class="ticket-link${isSolo ? ' is-active' : ''}" data-solo-builder="${escapeHtml(bName)}">
          ${isSolo ? '✓ SOLOED ON QUARRY & AUCTION (CLICK TO CLEAR)' : '▸ SOLO BUILDER ON QUARRY & AUCTION'}
        </button>

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>RECENT SEALED WINS</span>
            <span>${wins.length}</span>
          </div>
          ${winsHtml}
        </div>
      </div>
    `;

    bindCommonHandlers();
  }

  function formatAddressWithPoisonHighlight(addr, peerAddr) {
    const a = String(addr || '');
    const b = String(peerAddr || '');
    if (!a) return '—';
    if (!/^0x[0-9a-fA-F]{16,}$/.test(a) || !/^0x[0-9a-fA-F]{16,}$/.test(b)) {
      return escapeHtml(shortHash(a, 10, 8));
    }
    const ah = a.slice(2).toLowerCase();
    const bh = b.slice(2).toLowerCase();

    // Count matching leading nibbles (after 0x)
    let leadMatch = 0;
    while (leadMatch < Math.min(8, ah.length, bh.length) && ah[leadMatch] === bh[leadMatch]) {
      leadMatch++;
    }
    // Count matching trailing nibbles
    let trailMatch = 0;
    while (
      trailMatch < Math.min(8, ah.length - leadMatch, bh.length - leadMatch) &&
      ah[ah.length - 1 - trailMatch] === bh[bh.length - 1 - trailMatch]
    ) {
      trailMatch++;
    }

    const headRaw = a.slice(2, 10);
    const tailRaw = a.slice(-8);

    const headHtml =
      leadMatch >= 2
        ? `<span class="nibble-match">${escapeHtml(headRaw.slice(0, leadMatch))}</span>${escapeHtml(headRaw.slice(leadMatch))}`
        : escapeHtml(headRaw);
    const tailHtml =
      trailMatch >= 2
        ? `${escapeHtml(tailRaw.slice(0, tailRaw.length - trailMatch))}<span class="nibble-match">${escapeHtml(tailRaw.slice(tailRaw.length - trailMatch))}</span>`
        : escapeHtml(tailRaw);

    return `0x${headHtml}…${tailHtml}`;
  }

  function renderTxTicket(tx, backBlock = null) {
    const hash = tx.hash || '';
    const kind = String(tx.kind || 'transfer').toLowerCase();
    const protocol = tx.protocol || 'Ethereum';
    const actionLabel = tx.actionLabel || protocol || kind.toUpperCase();
    const actionSummary = tx.actionSummary || null;
    const methodName = tx.methodName || null;
    const tokenSymbol = tx.tokenSymbol || null;
    const tokenAmt = tx.tokenAmountFormatted || null;
    const exchangeName = tx.exchangeName || null;
    const exchangeDir = tx.exchangeDir || null;
    const approvalScope = tx.approvalScope || null;
    const spenderLabel = tx.spenderLabel || null;
    const poisonReason = tx.poisonReason || null;
    const isMev = Boolean(tx.isMev);

    const valEth = Number(tx.valueEth ?? 0);
    const prio = Number(tx.priorityGwei ?? 0);
    const maxFee = Number(tx.maxFeeGwei ?? 0);
    const gas = Number(tx.gas ?? 21000);

    // Forensic alert/callout block specific to the classified tx kind
    let forensicHtml = '';

    if (kind === 'poison') {
      forensicHtml = `
        <div class="forensic-alert is-danger">
          <span class="forensic-title">⚠ ADDRESS POISONING / DUST SPOOF</span>
          <span class="forensic-sub">${escapeHtml(poisonReason || 'Zero-value or micro-dust lookalike transfer targeting copy-paste history')}</span>
          ${tokenSymbol ? `<span class="forensic-sub">TOKEN: <strong>${escapeHtml(tokenSymbol)}</strong>${tokenAmt ? ` (${escapeHtml(tokenAmt)})` : ''}</span>` : ''}
        </div>
      `;
    } else if (kind === 'approval') {
      const scope = String(approvalScope || 'limited').toLowerCase();
      const cls = scope === 'unlimited' ? 'is-danger' : scope === 'revoke' ? 'is-safe' : 'is-warn';
      const title =
        scope === 'unlimited'
          ? '⚠ ∞ UNLIMITED ALLOWANCE'
          : scope === 'revoke'
            ? '✓ ALLOWANCE REVOKED (0)'
            : '✎ LIMITED TOKEN APPROVAL';
      forensicHtml = `
        <div class="forensic-alert ${cls}">
          <span class="forensic-title">${title}</span>
          <span class="forensic-sub">
            TOKEN: <strong>${escapeHtml(tokenSymbol || protocol)}</strong>
            ${spenderLabel ? ` · SPENDER: <strong>${escapeHtml(spenderLabel)}</strong>` : ''}
          </span>
        </div>
      `;
    } else if (kind === 'exchange') {
      const isDeposit = exchangeDir !== 'withdrawal';
      const dirLabel = isDeposit ? `→ DEPOSIT TO ${exchangeName || protocol}` : `← WITHDRAWAL FROM ${exchangeName || protocol}`;
      const amountLine = tokenAmt && tokenSymbol
        ? `${tokenAmt} ${tokenSymbol}`
        : `${fmtEth(valEth, 4)} Ξ${fmtUsd(valEth, ethUsd) ? ` (${fmtUsd(valEth, ethUsd)})` : ''}`;
      forensicHtml = `
        <div class="forensic-alert is-cex">
          <span class="forensic-title">◉ CEX FLOW · ${escapeHtml(dirLabel.toUpperCase())}</span>
          <span class="forensic-sub">AMOUNT: <strong>${escapeHtml(amountLine)}</strong></span>
        </div>
      `;
    } else if (kind === 'swap' || kind === 'token') {
      const headline =
        kind === 'swap'
          ? `⇄ DEX SWAP · ${protocol.toUpperCase()}`
          : `◉ ERC-20 TRANSFER · ${tokenSymbol || protocol}`;
      const details = [
        tokenAmt && tokenSymbol ? `${tokenAmt} ${tokenSymbol}` : tokenSymbol ? `Token: ${tokenSymbol}` : null,
        methodName ? `fn: ${methodName}()` : null,
        isMev ? '⚡ HIGH-PRIORITY MEV TIP' : null,
      ].filter(Boolean);
      if (details.length) {
        forensicHtml = `
          <div class="forensic-alert ${isMev ? 'is-warn' : ''}">
            <span class="forensic-title">${escapeHtml(headline)}</span>
            <span class="forensic-sub">${escapeHtml(details.join(' · '))}</span>
          </div>
        `;
      }
    } else if (kind === 'blob') {
      forensicHtml = `
        <div class="forensic-alert">
          <span class="forensic-title">◆ EIP-4844 BLOB CARRYING TX</span>
          <span class="forensic-sub">BATCHER / PROTOCOL: <strong>${escapeHtml(protocol)}</strong></span>
        </div>
      `;
    }

    const fromDisplay =
      kind === 'poison'
        ? formatAddressWithPoisonHighlight(tx.from, tx.to)
        : escapeHtml(shortHash(tx.from, 10, 8));
    const toDisplay = tx.to
      ? kind === 'poison'
        ? formatAddressWithPoisonHighlight(tx.to, tx.from)
        : escapeHtml(shortHash(tx.to, 10, 8))
      : 'CONTRACT CREATE';

    const backBlkNum = backBlock?.block?.blockNumber ?? backBlock?.block?.number ?? null;

    containerEl.innerHTML = `
      <div class="ticket-stub">
        <div class="ticket-top-row">
          <span class="ticket-kicker">◆ FORENSIC PASS // ${backBlock ? 'CONFIRMED TX' : 'BLOCK TX'}</span>
          <div class="ticket-actions">
            ${
              backBlock
                ? `<button type="button" class="ticket-icon-btn ticket-back-btn" data-action="back-block" title="Back to block ticket">← ${backBlkNum ? `#${fmtInt(backBlkNum)}` : 'BLOCK'}</button>`
                : ''
            }
            <button type="button" class="ticket-icon-btn" data-action="close" aria-label="Close inspector">×</button>
          </div>
        </div>
        <div class="ticket-title-row">
          <h2 class="ticket-title">${escapeHtml(actionLabel)}</h2>
          <span class="kind-badge kind-${escapeHtml(kind)}">${escapeHtml(kind.toUpperCase())}</span>
        </div>
        ${actionSummary ? `<p class="ticket-summary">${escapeHtml(actionSummary)}</p>` : ''}
        <div class="ticket-badges-row">
          ${methodName ? `<span class="method-pill">fn ${escapeHtml(methodName)}()</span>` : ''}
          ${protocol && protocol !== actionLabel ? `<span class="method-pill">${escapeHtml(protocol)}</span>` : ''}
          ${isMev && kind !== 'mev' ? `<span class="kind-badge kind-mev">⚡ MEV PRIORITY</span>` : ''}
        </div>
        ${renderBarcodeSvg(hash || actionLabel, shortHash(hash, 10, 6), `TYPE ${tx.type || '0x2'}`)}
      </div>

      <div class="ticket-body">
        ${forensicHtml}

        <div class="metric-grid">
          <div class="metric-box">
            <span class="k">${tokenAmt && tokenSymbol ? 'TOKEN AMT' : 'VALUE'}</span>
            <span class="v">${tokenAmt && tokenSymbol ? `${escapeHtml(tokenAmt)} ${escapeHtml(tokenSymbol)}` : `${fmtEth(valEth, 4)} Ξ`}</span>
          </div>
          <div class="metric-box">
            <span class="k">${tokenAmt && tokenSymbol ? 'ETH VALUE' : 'USD EST.'}</span>
            <span class="v">${tokenAmt && tokenSymbol ? `${fmtEth(valEth, 4)} Ξ` : fmtUsd(valEth, ethUsd) || '—'}</span>
          </div>
          <div class="metric-box">
            <span class="k">PRIORITY TIP</span>
            <span class="v">${Number.isFinite(prio) ? `${prio.toFixed(2)} gwei` : '—'}</span>
          </div>
          <div class="metric-box">
            <span class="k">MAX FEE</span>
            <span class="v">${Number.isFinite(maxFee) ? `${maxFee.toFixed(2)} gwei` : '—'}</span>
          </div>
        </div>

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>GAS LIMIT</span>
            <span>${fmtInt(gas)}</span>
          </div>
        </div>

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>TX HASH</span>
          </div>
          <div class="addr-row">
            <span class="addr-val" title="${escapeHtml(hash)}">${escapeHtml(shortHash(hash, 14, 10))}</span>
            ${hash ? `<button type="button" class="ticket-icon-btn" data-copy="${escapeHtml(hash)}">COPY</button>` : ''}
          </div>
        </div>

        <div class="ticket-section">
          <div class="ticket-sec-head">
            <span>ROUTING · FROM → TO${kind === 'poison' ? ' (MATCHED NIBBLES)' : ''}</span>
          </div>
          <div class="addr-row">
            <span class="addr-val" title="${escapeHtml(tx.from || '')}">FROM ${fromDisplay}</span>
            ${tx.from ? `<button type="button" class="ticket-icon-btn" data-copy="${escapeHtml(tx.from)}">COPY</button>` : ''}
          </div>
          <div class="addr-row">
            <span class="addr-val" title="${escapeHtml(tx.to || 'Contract Creation')}">TO &nbsp;&nbsp;${toDisplay}</span>
            ${tx.to ? `<button type="button" class="ticket-icon-btn" data-copy="${escapeHtml(tx.to)}">COPY</button>` : ''}
          </div>
        </div>

        ${
          hash
            ? `<a class="ticket-link" href="https://etherscan.io/tx/${encodeURIComponent(hash)}" target="_blank" rel="noopener noreferrer">VIEW TX ON ETHERSCAN ↗</a>`
            : ''
        }
      </div>
    `;

    bindCommonHandlers();

    if (backBlock) {
      const backBtn = containerEl.querySelector('[data-action="back-block"]');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          current = {
            kind: 'block',
            data: backBlock.block,
            auction: backBlock.auction,
            adjacentSlots: backBlock.adjacentSlots,
          };
          renderBlockTicket(backBlock.block, backBlock.auction, false, backBlock.adjacentSlots);
        });
      }
    }
  }

  return {
    showBlock(block, { ethUsd: price, cachedAuction = null, adjacentSlots = null, onLoadedSlot } = {}) {
      if (Number.isFinite(price) && price > 0) ethUsd = price;
      current = { kind: 'block', data: block, auction: cachedAuction, adjacentSlots };
      containerEl.hidden = false;

      const slot = block?.slot;
      const hasTxMix = Boolean(block?.txTypeCounts || cachedAuction?.delivered?.txTypeCounts);
      const needsFetch = Boolean(slot && (!cachedAuction || !cachedAuction.builders?.length || !hasTxMix));
      renderBlockTicket(block, cachedAuction, needsFetch, adjacentSlots);

      if (needsFetch) {
        const mySeq = ++fetchSeq;
        const blockNum = block?.blockNumber ?? block?.number ?? null;
        const loadPromise =
          typeof fetchSlotDetail === 'function'
            ? Promise.resolve(fetchSlotDetail(slot, blockNum))
            : fetch(`/api/slot/${encodeURIComponent(slot)}`).then((r) => (r.ok ? r.json() : null));

        loadPromise
          .then((payload) => {
            if (mySeq !== fetchSeq || !current || current.kind !== 'block') return;
            const fetchedAuction = payload?.auction || (payload && !payload.block ? payload : null);
            const fetchedBlock = payload?.block || null;

            if (fetchedBlock && typeof fetchedBlock === 'object') {
              if (fetchedBlock.txTypeCounts && !block.txTypeCounts) {
                block.txTypeCounts = fetchedBlock.txTypeCounts;
              }
              if (fetchedBlock.topTxs?.length && !block.topTxs?.length) {
                block.topTxs = fetchedBlock.topTxs;
              }
              if (fetchedBlock.curatedTxs?.length && !block.curatedTxs?.length) {
                block.curatedTxs = fetchedBlock.curatedTxs;
              }
              if (fetchedBlock.txCount != null && block.txCount == null) {
                block.txCount = fetchedBlock.txCount;
              }
              if (fetchedBlock.gasUsed && !block.gasUsed) block.gasUsed = fetchedBlock.gasUsed;
              if (fetchedBlock.gasLimit && !block.gasLimit) block.gasLimit = fetchedBlock.gasLimit;
              if (fetchedBlock.baseFeeGwei != null && block.baseFeeGwei == null) {
                block.baseFeeGwei = fetchedBlock.baseFeeGwei;
              }
              if (fetchedBlock.blobCount != null && block.blobCount == null) {
                block.blobCount = fetchedBlock.blobCount;
              }
            }

            if (fetchedAuction) {
              if (fetchedAuction.delivered?.txTypeCounts && !block.txTypeCounts) {
                block.txTypeCounts = fetchedAuction.delivered.txTypeCounts;
              }
              if (fetchedAuction.delivered?.topTxs?.length && !block.topTxs?.length) {
                block.topTxs = fetchedAuction.delivered.topTxs;
              }
              if (fetchedAuction.txTypeCounts && !block.txTypeCounts) {
                block.txTypeCounts = fetchedAuction.txTypeCounts;
              }
              if (fetchedAuction.topTxs?.length && !block.topTxs?.length) {
                block.topTxs = fetchedAuction.topTxs;
              }
              if (onLoadedSlot) onLoadedSlot(slot, fetchedAuction);
            }
            current.auction = fetchedAuction || cachedAuction;
            renderBlockTicket(block, current.auction, false, adjacentSlots);
          })
          .catch(() => {
            if (mySeq !== fetchSeq || !current || current.kind !== 'block') return;
            renderBlockTicket(block, cachedAuction, false, adjacentSlots);
          });
      }
    },

    showBuilder(entity, opts = {}) {
      if (Number.isFinite(opts.ethUsd) && opts.ethUsd > 0) ethUsd = opts.ethUsd;
      current = { kind: 'builder', data: entity, opts };
      containerEl.hidden = false;
      renderBuilderTicket(entity, opts);
    },

    showTx(tx, { ethUsd: price, backBlock = null } = {}) {
      if (Number.isFinite(price) && price > 0) ethUsd = price;
      current = { kind: 'tx', data: tx, backBlock };
      containerEl.hidden = false;
      renderTxTicket(tx, backBlock);
    },

    updateEthUsd(price) {
      if (!Number.isFinite(price) || price <= 0) return;
      ethUsd = price;
      if (!current || containerEl.hidden) return;
      if (current.kind === 'block') {
        renderBlockTicket(current.data, current.auction, false, current.adjacentSlots);
      } else if (current.kind === 'builder') {
        renderBuilderTicket(current.data, current.opts);
      } else if (current.kind === 'tx') {
        renderTxTicket(current.data, current.backBlock || null);
      }
    },

    refreshSoloState(soloBuilder) {
      if (!current || current.kind !== 'builder' || containerEl.hidden) return;
      current.opts = { ...(current.opts || {}), soloBuilder };
      renderBuilderTicket(current.data, current.opts);
    },

    refreshTheme() {
      if (!current || containerEl.hidden) return;
      if (current.kind === 'block') {
        renderBlockTicket(current.data, current.auction, false, current.adjacentSlots);
      } else if (current.kind === 'builder') {
        renderBuilderTicket(current.data, current.opts);
      }
    },

    close,
    isOpen() {
      return !containerEl.hidden && current !== null;
    },
    getCurrent() {
      return current;
    },
  };
}
