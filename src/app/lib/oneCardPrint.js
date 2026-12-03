import { createOneCardQr, formatOneCardSerial } from "./oneCardQr";

const width = 1011;
const height = 638;
const dpi = 300;
const navy = "#091a39";
const gold = "#fde68a";

function printText(context, value, x, y, size, maxWidth, color, weight = 600) {
  context.font = `${weight} ${size}px Arial, sans-serif`;
  let text = value;
  const measured = context.measureText(text).width;
  if (measured > maxWidth) {
    const fontSize = Math.max(Math.round(size * 0.65), Math.floor(size * maxWidth / measured));
    context.font = `${weight} ${fontSize}px Arial, sans-serif`;
    if (context.measureText(text).width > maxWidth) {
      const letters = Array.from(text);
      while (letters.length && context.measureText(`${letters.join("")}…`).width > maxWidth) {
        letters.pop();
      }
      text = letters.join("") + "…";
    }
  }
  context.fillStyle = color;
  context.fillText(text, x, y);
}

function panel(context, x, y, panelWidth, panelHeight, radius, fill) {
  context.beginPath();
  context.roundRect(x, y, panelWidth, panelHeight, radius);
  context.fillStyle = fill;
  context.fill();
}

function createCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the print template.");
  return { canvas, context };
}

function drawFront(context, card, photo) {
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, navy);
  background.addColorStop(0.63, "#173e83");
  background.addColorStop(1, "#126153");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  printText(context, "NELPAC ONE CARD", 56, 104, 45, 590, "#fff", 800);
  panel(context, 710, 56, 245, 60, 16, gold);
  context.textAlign = "center";
  printText(context, "FIRST EDITION", 832, 95, 24, 215, navy, 800);
  context.textAlign = "left";

  const photoSize = 232;
  panel(context, 56, 165, photoSize, photoSize, 24, "#dbeafe");
  if (photo) {
    const crop = Math.min(photo.width, photo.height);
    context.save();
    context.clip();
    context.drawImage(photo, (photo.width - crop) / 2, (photo.height - crop) / 2, crop, crop, 56, 165, photoSize, photoSize);
    context.restore();
  } else {
    const initials = card.full_name.split(/\s+/u).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase();
    context.textAlign = "center";
    printText(context, initials, 172, 307, 70, 190, navy, 800);
    context.textAlign = "left";
  }

  context.font = "800 49px Arial, sans-serif";
  const midpoint = Math.floor(card.full_name.length / 2);
  const lineBreak = card.full_name.indexOf(" ", midpoint);
  if (lineBreak !== -1 && context.measureText(card.full_name).width > 635) {
    printText(context, card.full_name.slice(0, lineBreak), 320, 197, 42, 635, "#fff", 800);
    printText(context, card.full_name.slice(lineBreak + 1), 320, 244, 42, 635, "#fff", 800);
  } else {
    printText(context, card.full_name, 320, 220, 49, 635, "#fff", 800);
  }
  printText(context, "LOCAL CHURCH", 320, 280, 21, 635, gold, 800);
  printText(context, card.local_church_name || "No local church assigned", 320, 323, 33, 635, "#eaf4ff");
  printText(context, "DISTRICT", 320, 381, 21, 635, gold, 800);
  printText(context, card.district || "No district assigned", 320, 423, 33, 635, "#eaf4ff");

  context.fillStyle = "#ffffff44";
  context.fillRect(56, 494, 899, 2);
  printText(context, formatOneCardSerial(card.print_serial), 56, 566, 44, 450, gold, 800);
}

function drawBack(context, card, qr) {
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = navy;
  context.fillRect(0, 0, width, 124);
  context.textAlign = "center";
  printText(context, "NELPAC ONE CARD", width / 2, 80, 42, width - 100, "#fff", 800);

  const scale = Math.floor(360 / qr.size);
  context.save();
  context.translate(Math.floor((width - qr.size * scale) / 2), 145);
  context.scale(scale, scale);
  context.fillStyle = "#000";
  context.fill(new Path2D(qr.path));
  context.restore();

  printText(context, `First Edition · ${formatOneCardSerial(card.print_serial)}`, width / 2, 547, 30, width - 100, navy, 800);
  printText(context, "Show this card to a NELPAC administrator.", width / 2, 588, 23, width - 100, navy);
}

async function exportJpeg(canvas) {
  const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.98));
  if (jpeg?.type !== "image/jpeg") throw new Error("This browser could not export the print template as JPEG.");
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const jfif = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0];

  // Canvas encoders may assign their own resolution. Store the intended print size in JFIF.
  if (bytes[2] === 0xff && bytes[3] === 0xe0 && bytes.slice(6, 11).every((byte, index) => byte === jfif[index + 4])) {
    bytes.set(jfif.slice(11, 16), 13);
    return new Blob([bytes], { type: "image/jpeg" });
  }
  return new Blob([bytes.slice(0, 2), new Uint8Array(jfif), bytes.slice(2)], { type: "image/jpeg" });
}

async function createOneCardPrintFiles(card, signal) {
  const qr = createOneCardQr(card.card_id);
  if (!qr || !formatOneCardSerial(card.print_serial)) throw new Error("This card is missing a card ID or print number.");

  let photo = null;
  if (card.avatar_url) {
    try {
      const response = await fetch(card.avatar_url, { signal });
      if (response.ok) photo = await createImageBitmap(await response.blob());
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }

  const front = createCanvas();
  const back = createCanvas();
  try {
    drawFront(front.context, card, photo);
    drawBack(back.context, card, qr);
    const [frontFile, backFile] = await Promise.all([exportJpeg(front.canvas), exportJpeg(back.canvas)]);
    return { front: frontFile, back: backFile, hasPhoto: Boolean(photo) };
  } finally {
    photo?.close();
  }
}

export { createOneCardPrintFiles };
