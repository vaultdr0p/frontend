import { Card, CopyText } from "@stellar/design-system";

import { formatVaultAmount, truncateAddress } from "@/helpers/vault";
import type { VaultAmountDisplay } from "@/helpers/vault";

import type { VaultOverview } from "@/types/vault";

import "./VaultOverviewPanel.scss";

/** Merges a figure's fixed descriptive note with the formatter's own, if any. */
const withTokenNote = (
  display: VaultAmountDisplay,
  baseNote: string,
): { value: string; note: string } => ({
  value: display.text,
  note: display.note ? `${baseNote} — ${display.note}` : baseNote,
});

/**
 * The vault's balances and configuration.
 *
 * `balance` is everything the contract holds; `total_allocated` is the part
 * already earmarked for recipients who have not claimed; `available` is what
 * the admin can still withdraw. Showing all three together is deliberate —
 * the invariant that matters (allocations are fully backed) is only legible
 * when they are side by side.
 */
export const VaultOverviewPanel = ({ overview }: { overview: VaultOverview }) => {
  const amount = (stroops: bigint) =>
    formatVaultAmount(stroops, overview.token.decimals, overview.token.symbol);

  const figures: { label: string; value: string; note: string; testId?: string }[] = [
    {
      label: "Balance",
      ...withTokenNote(amount(overview.balance), "Everything the vault holds"),
      // The end-to-end test asserts this figure changes after funding.
      testId: "vault-balance",
    },
    {
      label: "Allocated",
      ...withTokenNote(amount(overview.totalAllocated), "Reserved for unclaimed recipients"),
    },
    {
      label: "Claimed",
      ...withTokenNote(amount(overview.totalClaimed), "Collected by recipients so far"),
    },
    {
      label: "Available",
      // Null means the backend could not read it; an em dash is honest where
      // a zero would be a false statement about withdrawable funds.
      ...(overview.available === null
        ? { value: "—", note: "Withdrawable by the admin" }
        : withTokenNote(amount(overview.available), "Withdrawable by the admin")),
    },
  ];

  return (
    <Card>
      <h3>Vault</h3>

      {/* A <div>, not a <p>: the design system's theme sizes every <p> as body
          text with a more specific selector, which would override this
          deliberately quiet note. */}
      {overview.source === "snapshot" ? (
        <div className="VaultOverviewPanel__source">
          {overview.bootstrapLedger === null
            ? "Summary read from the contract."
            : `Summary read from the contract at ledger ${overview.bootstrapLedger.toLocaleString()}.`}
        </div>
      ) : null}

      <dl className="VaultFigures">
        {figures.map((figure) => (
          <div key={figure.label} className="VaultFigures__item">
            <dt>{figure.label}</dt>
            <dd>
              <strong className="VaultFigures__value" data-testid={figure.testId}>
                {figure.value}
              </strong>
              {/* Value and note are stacked by CSS; this space keeps them two
                  words for screen readers, which read the text, not the layout. */}{" "}
              <span className="VaultFigures__note">{figure.note}</span>
            </dd>
          </div>
        ))}
      </dl>

      <dl className="VaultMeta">
        <div className="VaultMeta__row">
          <dt>Contract</dt>
          <dd>
            <CopyText textToCopy={overview.contractId}>
              <span title={overview.contractId}>{truncateAddress(overview.contractId, 6)}</span>
            </CopyText>
          </dd>
        </div>
        <div className="VaultMeta__row">
          <dt>Admin</dt>
          <dd>
            <CopyText textToCopy={overview.admin}>
              <span title={overview.admin}>{truncateAddress(overview.admin, 6)}</span>
            </CopyText>
          </dd>
        </div>
        <div className="VaultMeta__row">
          <dt>Token</dt>
          <dd>
            <CopyText textToCopy={overview.token.address}>
              {/* The symbol is untrusted text from the token contract (§11):
                  rendered as a plain text child, never markup, and always
                  paired with the address so two tokens with the same symbol
                  are still distinguishable. */}
              <span title={overview.token.address}>
                {overview.token.symbol ? `${overview.token.symbol} · ` : ""}
                {truncateAddress(overview.token.address, 6)}
              </span>
            </CopyText>
          </dd>
        </div>
      </dl>
    </Card>
  );
};
