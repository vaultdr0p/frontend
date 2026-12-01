import { useId, useState } from "react";

import { Button, Card, Input } from "@stellar/design-system";

import { unitsToStroopsWithDecimals, validateAmount } from "@/helpers/vault";

/**
 * Moves tokens from the admin's account into the vault.
 *
 * The amount is handled as a decimal **string** all the way to the signing
 * step, where it becomes stroops as a `bigint`. It is never parsed into a
 * JavaScript number: `parseFloat("0.1234567")` cannot represent a 7-decimal
 * stroop value exactly, and an amount that is wrong in its last digit is still
 * the wrong amount.
 *
 * Validation runs on submit rather than on every keystroke, so the field does
 * not shout at someone who is still typing. The message is rendered through
 * `Input`'s `error` prop, which wires it to the input with `aria-describedby`
 * so a screen reader announces it.
 */
export const FundVaultForm = ({
  onSubmit,
  isBusy,
  isDisabled,
  disabledReason,
  tokenDecimals,
}: {
  /** Receives the validated amount in base units for the token's own decimals. */
  onSubmit: (amountStroops: bigint) => void;
  isBusy: boolean;
  isDisabled: boolean;
  disabledReason?: string;
  /**
   * The vault's own token decimals, from the overview response — never
   * refetched or hardcoded here. Null when the backend has not read it yet
   * (VAULT_DESIGN.md §11): funding is disabled in that case, rather than
   * guessing 7 and risking an amount that is off by a power of ten.
   */
  tokenDecimals: number | null;
}) => {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const decimalsUnknown = tokenDecimals === null;
  const disabled = isDisabled || isBusy || decimalsUnknown;
  const reason = decimalsUnknown
    ? "The token's decimal places aren't known yet, so amounts can't be converted safely. Funding is disabled until the backend reports them."
    : disabledReason;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (tokenDecimals === null) {
      // Unreachable in practice: the field and button are disabled whenever
      // decimals are unknown. Kept as a guard rather than asserting, so a
      // future caller that forgets to check `disabled` fails safe.
      return;
    }

    const validation = validateAmount(amount, tokenDecimals);

    if (!validation.isValid) {
      setError(validation.message);
      return;
    }
    setError(null);
    onSubmit(unitsToStroopsWithDecimals(amount, tokenDecimals));
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate aria-labelledby={`${inputId}-legend`}>
        <h3 id={`${inputId}-legend`}>Add funds</h3>

        <Input
          id={inputId}
          fieldSize="md"
          label="Amount"
          // `inputMode` gives mobile keyboards a decimal pad without making
          // this a number input, which would let the browser reformat the
          // value and lose trailing precision.
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            if (error) {
              setError(null);
            }
          }}
          error={error ?? undefined}
          isError={Boolean(error)}
          note={decimalsUnknown ? undefined : `Up to ${tokenDecimals} decimal places.`}
          disabled={disabled}
        />

        <Button type="submit" variant="primary" size="md" isLoading={isBusy} disabled={disabled}>
          Review funding
        </Button>

        {disabled && reason ? <p role="note">{reason}</p> : null}
      </form>
    </Card>
  );
};
