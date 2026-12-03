import QRCode from "qrcode";

const cardPrefix = "NELPAC-ONE-CARD:";
const cardIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quietZone = 4;

function formatOneCardSerial(serial) {
  return serial == null ? "" : `No. ${String(serial).padStart(4, "0")}`;
}

function oneCardQrValue(cardId) {
  return cardPrefix + cardId;
}

function parseOneCardQr(value) {
  if (!value?.startsWith(cardPrefix)) return null;
  const cardId = value.slice(cardPrefix.length);
  return cardIdPattern.test(cardId) ? cardId.toLowerCase() : null;
}

function createOneCardQr(cardId) {
  if (!cardId || !cardIdPattern.test(cardId)) return null;

  const { modules } = QRCode.create(oneCardQrValue(cardId), { errorCorrectionLevel: "M" });
  const segments = [];
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) {
        segments.push(`M${column + quietZone} ${row + quietZone}h1v1h-1z`);
      }
    }
  }
  return { size: modules.size + quietZone * 2, path: segments.join("") };
}

export { createOneCardQr, formatOneCardSerial, oneCardQrValue, parseOneCardQr };
