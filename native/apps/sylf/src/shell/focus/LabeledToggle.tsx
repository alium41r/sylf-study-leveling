import { Row, Stack, Text, Toggle } from "@sylf/design-system";

/** Renders a Switch paired with a visible label and optional supporting hint. */
export function LabeledToggle({
  label,
  hint,
  value,
  onChange,
  disabled,
  testID,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Row gap="md" justify="space-between" align="center" testID={testID}>
      <Stack flex={1} gap="hair" style={{ minWidth: 0 }}>
        <Text variant="small">{label}</Text>
        {hint ? (
          <Text variant="caption" tone="soft">
            {hint}
          </Text>
        ) : null}
      </Stack>
      <Toggle label={label} hint={hint} value={value} onChange={onChange} disabled={disabled} />
    </Row>
  );
}
