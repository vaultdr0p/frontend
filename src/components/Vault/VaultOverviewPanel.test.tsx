import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VaultOverviewPanel } from "@/components/Vault/VaultOverviewPanel";

import { mapIndexerStatus } from "@/helpers/vaultApi";

import type { VaultOverview } from "@/types/vault";

const overview = (overrides: Partial<VaultOverview> = {}): VaultOverview => ({
  contractId: "CB5HTYC4GZW67ET23SACDCWCCDQ3AKU4TYX7SAUQJSKS6LLQLYA4HG53",
  admin: "GAODBHVR63Z56MVQRBEJSYM2H5423LJ4WAPUUBOFG4JYY72S6ROKVZRX",
  token: {
    address: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    symbol: "XLM",
    decimals: 7,
  },
  deadline: new Date("2026-12-02T10:25:10Z"),
  isExpired: false,
  totalAllocated: BigInt(0),
  totalClaimed: BigInt(50_000_000),
  balance: BigInt(60_000_000),
  available: BigInt(60_000_000),
  source: "events",
  bootstrapLedger: null,
  indexer: mapIndexerStatus({
    status: "healthy",
    last_ledger: 1,
    latest_ledger: 1,
    lag_ledgers: 0,
    last_indexed_at: null,
    gap_from_ledger: null,
    gap_to_ledger: null,
    degraded_reason: null,
  }),
  ...overrides,
});

describe("VaultOverviewPanel", () => {
  describe("source note", () => {
    it("says a snapshot was read from the contract, and at which ledger", () => {
      render(
        <VaultOverviewPanel
          overview={overview({ source: "snapshot", bootstrapLedger: 5678743 })}
        />,
      );

      expect(
        screen.getByText(`Summary read from the contract at ledger ${(5678743).toLocaleString()}.`),
      ).toBeInTheDocument();
    });

    it("does not invent a ledger when the snapshot did not report one", () => {
      render(
        <VaultOverviewPanel overview={overview({ source: "snapshot", bootstrapLedger: null })} />,
      );

      expect(screen.getByText("Summary read from the contract.")).toBeInTheDocument();
      expect(screen.queryByText(/at ledger/)).not.toBeInTheDocument();
    });

    it.each(["events", "unknown"] as const)("is absent for source %s", (source) => {
      render(<VaultOverviewPanel overview={overview({ source, bootstrapLedger: 123 })} />);

      expect(screen.queryByText(/summary read from the contract/i)).not.toBeInTheDocument();
    });
  });

  describe("figures", () => {
    it("renders each value and its note as separate elements", () => {
      render(<VaultOverviewPanel overview={overview()} />);

      const balance = screen.getByTestId("vault-balance");
      expect(balance).toHaveTextContent(/^6 XLM$/);
      expect(balance).toHaveClass("VaultFigures__value");
      const note = screen.getByText("Everything the vault holds");
      expect(note).toHaveClass("VaultFigures__note");
      expect(note).not.toBe(balance);
    });

    // Found in the live check: the browser read "6Everything the vault holds"
    // as one word. Layout stacks the two visually; only a text separator keeps
    // them apart for screen readers.
    it("keeps value and note two words in the text a screen reader reads", () => {
      const { container } = render(<VaultOverviewPanel overview={overview()} />);

      const definitions = Array.from(container.querySelectorAll(".VaultFigures dd")).map(
        (dd) => dd.textContent,
      );
      expect(definitions).toEqual([
        "6 XLM Everything the vault holds",
        "0 XLM Reserved for unclaimed recipients",
        "5 XLM Collected by recipients so far",
        "6 XLM Withdrawable by the admin",
      ]);
    });

    it("shows the token symbol next to every figure", () => {
      const { container } = render(<VaultOverviewPanel overview={overview()} />);

      const values = Array.from(container.querySelectorAll(".VaultFigures__value")).map(
        (el) => el.textContent,
      );
      expect(values).toEqual(["6 XLM", "0 XLM", "5 XLM", "6 XLM"]);
    });

    it("shows an em dash, with no symbol, when available could not be read", () => {
      render(<VaultOverviewPanel overview={overview({ available: null })} />);

      const definitions = screen.getAllByText("—");
      expect(definitions).toHaveLength(1);
      expect(definitions[0]).not.toHaveTextContent("XLM");
    });

    it("shows the raw integer with no unit when the token's decimals are unknown", () => {
      const { container } = render(
        <VaultOverviewPanel
          overview={overview({ token: { address: "C...", symbol: null, decimals: null } })}
        />,
      );

      const balance = screen.getByTestId("vault-balance");
      expect(balance).toHaveTextContent("60000000");
      expect(balance).not.toHaveTextContent("XLM");
      const note = Array.from(container.querySelectorAll(".VaultFigures__note")).map(
        (el) => el.textContent,
      );
      expect(note[0]).toContain("Token details are unavailable");
    });

    it("shows the amount with no unit when only the symbol is unknown", () => {
      const { container } = render(
        <VaultOverviewPanel
          overview={overview({ token: { address: "C...", symbol: null, decimals: 7 } })}
        />,
      );

      const balance = screen.getByTestId("vault-balance");
      expect(balance).toHaveTextContent(/^6$/);
      const note = Array.from(container.querySelectorAll(".VaultFigures__note")).map(
        (el) => el.textContent,
      );
      expect(note[0]).toContain("Token symbol is unavailable");
    });
  });

  describe("token row", () => {
    it("shows the symbol as plain text next to the shortened address", () => {
      const { container } = render(<VaultOverviewPanel overview={overview()} />);

      const rows = Array.from(container.querySelectorAll(".VaultMeta__row")).map(
        (row) => row.textContent,
      );
      expect(rows.find((row) => row?.startsWith("Token"))).toContain("TokenXLM · CDLZFC…HGCYSC");
    });

    it("shows only the shortened address when the symbol is unknown", () => {
      const { container } = render(
        <VaultOverviewPanel
          overview={overview({
            token: {
              address: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
              symbol: null,
              decimals: 7,
            },
          })}
        />,
      );

      const rows = Array.from(container.querySelectorAll(".VaultMeta__row")).map(
        (row) => row.textContent,
      );
      expect(rows.find((row) => row?.startsWith("Token"))).toContain("TokenCDLZFC…HGCYSC");
    });
  });
});
