import { Font, Text } from "@react-pdf/renderer";
import { DIRHAM_SIGN, currencyMark, formatAmount } from "@/lib/money";

// PDFs use Helvetica, which has no Dirham sign, so the sign is drawn in the Dirham font.
// PDFs are built in the browser, so the font is served from this site.
let fontRegistered = false;
function registerDirhamFont() {
  if (fontRegistered || typeof window === "undefined") return;
  Font.register({ family: "Dirham", src: `${window.location.origin}/fonts/dirham-sans.ttf` });
  fontRegistered = true;
}

/** Money for react-pdf: "⃃ 6,000.00" for AED, "USD 6,000.00" otherwise. Use inside a <Text>. */
export function pdfMoney(amount: number | string | null | undefined, currency: string | null = "AED", decimals: "auto" | 0 | 2 = 2) {
  const value = Number(amount) || 0;
  const minus = value < 0 ? "-" : "";
  const mark = currencyMark(currency);
  if (mark !== DIRHAM_SIGN || typeof window === "undefined") {
    return `${minus}${mark === DIRHAM_SIGN ? "AED" : mark} ${formatAmount(value, decimals)}`;
  }
  registerDirhamFont();
  return (
    <>
      {minus}
      <Text style={{ fontFamily: "Dirham" }}>{DIRHAM_SIGN}</Text>
      {` ${formatAmount(value, decimals)}`}
    </>
  );
}
