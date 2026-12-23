export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "");

  // "9198765432" (10 digits) is a valid number that merely starts with 91.
  let rest = digits;
  if (digits.startsWith("+91") && digits.length === 13) rest = digits.slice(3);
  else if (digits.startsWith("91") && digits.length === 12)
    rest = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11)
    rest = digits.slice(1);

  if (!/^[6-9]\d{9}$/.test(rest)) return null;
  return `+91${rest}`;
}
