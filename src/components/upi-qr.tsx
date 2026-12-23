import QRCode from "qrcode";

/**
 * A QR code for a upi:// link, drawn on the server as an SVG.
 * Safe to inline: the link's text becomes square patterns in the picture, never text in the SVG,
 * even when it carries a user's name (the seller payout QR).
 */
export async function UpiQr({ uri, label }: { uri: string; label: string }) {
  const svg = await QRCode.toString(uri, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
  });
  return (
    <div
      role="img"
      aria-label={label}
      className="size-48 overflow-hidden rounded-md [&>svg]:size-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
