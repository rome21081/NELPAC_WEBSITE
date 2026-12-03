import assert from "node:assert/strict";
import test from "node:test";
import jsQR from "jsqr";
import { createOneCardQr, formatOneCardSerial, oneCardQrValue, parseOneCardQr } from "../src/app/lib/oneCardQr.js";

test("First Edition print numbers are padded and retain every digit", () => {
  assert.equal(formatOneCardSerial(42), "No. 0042");
  assert.equal(formatOneCardSerial(10042), "No. 10042");
  assert.equal(formatOneCardSerial(null), "");
});

function scanGeneratedCode(cardId) {
  const qr = createOneCardQr(cardId);
  const pixelsPerModule = 5;
  const size = qr.size * pixelsPerModule;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);

  for (const [, column, row] of qr.path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const top = Number(row) * pixelsPerModule;
    const left = Number(column) * pixelsPerModule;
    for (let y = top; y < top + pixelsPerModule; y++) {
      for (let x = left; x < left + pixelsPerModule; x++) {
        const index = (y * size + x) * 4;
        pixels.fill(0, index, index + 3);
      }
    }
  }
  return jsQR(pixels, size, size)?.data;
}

test("the scanner resolves the two generated QR codes to their respective unique card IDs", () => {
  const first = "ec6783a9-5629-44e4-aa55-8306cf8d963a";
  const second = "f9656c26-1395-4fa4-baf0-5e60678334b7";
  assert.notEqual(oneCardQrValue(first), oneCardQrValue(second));
  assert.equal(parseOneCardQr(scanGeneratedCode(first)), first);
  assert.equal(parseOneCardQr(scanGeneratedCode(second)), second);
});

test("the scanner ignores identifiers and QR codes outside the One Card format", () => {
  const id = "ec6783a9-5629-44e4-aa55-8306cf8d963a";
  assert.equal(parseOneCardQr(id), null);
  assert.equal(parseOneCardQr("https://example.test/" + id), null);
  assert.equal(parseOneCardQr(oneCardQrValue("invalid")), null);
  assert.equal(createOneCardQr("invalid"), null);
});
