export const NOTICE_TYPES = ["warning", "termination"] as const;

export type NoticeType = (typeof NOTICE_TYPES)[number];

export function normalizeWhatsAppNumber(value: string) {
  const trimmed = value.trim();
  let digits = trimmed.replace(/\D/g, "");

  if (trimmed.startsWith("00")) {
    digits = digits.slice(2);
  } else if (!trimmed.startsWith("+") && !digits.startsWith("92")) {
    digits = digits.startsWith("0") ? `92${digits.slice(1)}` : `92${digits}`;
  }

  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}
