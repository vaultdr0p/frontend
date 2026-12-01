import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FundVaultForm } from "@/components/Vault/FundVaultForm";

const renderForm = (overrides: Partial<React.ComponentProps<typeof FundVaultForm>> = {}) => {
  const onSubmit = vi.fn();

  render(
    <FundVaultForm
      onSubmit={onSubmit}
      isBusy={false}
      isDisabled={false}
      tokenDecimals={7}
      {...overrides}
    />,
  );
  return { onSubmit };
};

describe("FundVaultForm", () => {
  it("labels the amount field so it is reachable by its accessible name", () => {
    renderForm();

    // getByLabelText only passes if the label is actually associated with the
    // input, which is the property a screen reader depends on.
    expect(screen.getByLabelText(/amount/i)).toBeInTheDocument();
  });

  it("submits the amount converted to stroops", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.type(screen.getByLabelText(/amount/i), "100.5");
    await user.click(screen.getByRole("button", { name: /review funding/i }));

    // 100.5 units = 1_005_000_000 stroops, as an exact bigint.
    expect(onSubmit).toHaveBeenCalledWith(BigInt("1005000000"));
  });

  // The precision case that motivates the string/bigint handling: this value
  // is not exactly representable as an IEEE-754 double.
  it("converts a 7-decimal amount without rounding", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.type(screen.getByLabelText(/amount/i), "0.1234567");
    await user.click(screen.getByRole("button", { name: /review funding/i }));

    expect(onSubmit).toHaveBeenCalledWith(BigInt("1234567"));
  });

  it("rejects more decimals than the asset supports, and does not submit", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.type(screen.getByLabelText(/amount/i), "1.12345678");
    await user.click(screen.getByRole("button", { name: /review funding/i }));

    expect(screen.getByText(/at most 7 decimal places/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ["an empty amount", "", /amount is required/i],
    ["text", "abc", /enter a number/i],
    ["zero", "0", /greater than zero/i],
    ["a negative amount", "-1", /enter a number/i],
  ])("rejects %s", async (_label, value, expected) => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    if (value) {
      await user.type(screen.getByLabelText(/amount/i), value);
    }
    await user.click(screen.getByRole("button", { name: /review funding/i }));

    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears the error once the field is edited again", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("button", { name: /review funding/i }));
    expect(screen.getByText(/amount is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/amount/i), "5");

    expect(screen.queryByText(/amount is required/i)).not.toBeInTheDocument();
  });

  it("can be submitted from the keyboard alone", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.tab();
    await user.keyboard("25");
    await user.keyboard("{Enter}");

    expect(onSubmit).toHaveBeenCalledWith(BigInt("250000000"));
  });

  it("explains itself when funding is unavailable", () => {
    renderForm({ isDisabled: true, disabledReason: "Only the admin can add funds." });

    expect(screen.getByLabelText(/amount/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /review funding/i })).toBeDisabled();
    expect(screen.getByText(/only the admin can add funds/i)).toBeInTheDocument();
  });

  describe("token decimals from the API", () => {
    it("shows the token's own decimals count in the helper text", () => {
      renderForm({ tokenDecimals: 6 });

      expect(screen.getByText("Up to 6 decimal places.")).toBeInTheDocument();
    });

    it("converts and validates against a 6-decimal token", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({ tokenDecimals: 6 });

      await user.type(screen.getByLabelText(/amount/i), "1.234567");
      await user.click(screen.getByRole("button", { name: /review funding/i }));

      expect(onSubmit).toHaveBeenCalledWith(BigInt("1234567"));
    });

    it("rejects more decimals than a 6-decimal token supports", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({ tokenDecimals: 6 });

      await user.type(screen.getByLabelText(/amount/i), "1.2345678");
      await user.click(screen.getByRole("button", { name: /review funding/i }));

      expect(screen.getByText(/at most 6 decimal places/i)).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("converts and validates against a 0-decimal token", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({ tokenDecimals: 0 });

      await user.type(screen.getByLabelText(/amount/i), "42");
      await user.click(screen.getByRole("button", { name: /review funding/i }));

      expect(onSubmit).toHaveBeenCalledWith(BigInt("42"));
    });

    it("rejects any fractional amount for a 0-decimal token", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({ tokenDecimals: 0 });

      await user.type(screen.getByLabelText(/amount/i), "1.5");
      await user.click(screen.getByRole("button", { name: /review funding/i }));

      expect(screen.getByText(/at most 0 decimal places/i)).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    // The one case this whole feature exists to prevent: guessing 7 decimals
    // for a token whose actual decimals are unknown would silently misstate
    // the amount sent to the chain by a power of ten.
    it("disables the field and button, and explains why, when decimals are unknown", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({ tokenDecimals: null });

      expect(screen.getByLabelText(/amount/i)).toBeDisabled();
      expect(screen.getByRole("button", { name: /review funding/i })).toBeDisabled();
      expect(screen.getByText(/decimal places aren't known yet/i)).toBeInTheDocument();
      expect(screen.queryByText(/up to .* decimal places\./i)).not.toBeInTheDocument();

      // Even a forced submit (e.g. Enter in a disabled field never fires, but
      // guard the handler itself) must never fall back to a guessed decimals
      // count.
      await user.tab();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
