import { createOneCardQr, formatOneCardSerial } from "./oneCardQr";
import frontBackgroundUrl from "../assets/one-card-front-background.png";
import backBackgroundUrl from "../assets/one-card-back-background.png";

const width = 1011;
const height = 638;
const designWidth = 1220;
const designHeight = 768;
const dpi = 300;

function printText(context, value, x, y, size, maxWidth, color, weight = 600, family = "Arial, sans-serif", outlineColor = null) {
  context.font = `${weight} ${size}px ${family}`;
  let text = value;
  const measured = context.measureText(text).width;
  if (measured > maxWidth) {
    const fontSize = Math.max(Math.round(size * 0.65), Math.floor(size * maxWidth / measured));
    context.font = `${weight} ${fontSize}px ${family}`;
    if (context.measureText(text).width > maxWidth) {
      const letters = Array.from(text);
      while (letters.length && context.measureText(`${letters.join("")}…`).width > maxWidth) {
        letters.pop();
      }
      text = letters.join("") + "…";
    }
  }
  context.fillStyle = color;
  context.save();
  if (outlineColor) {
    context.strokeStyle = outlineColor;
    context.lineWidth = Math.max(1, size * .025);
    context.lineJoin = "round";
    context.strokeText(text, x, y);
  }
  context.shadowColor = "rgba(63, 40, 29, .24)";
  context.shadowBlur = 2;
  context.shadowOffsetY = 1;
  context.fillText(text, x, y);
  context.restore();
}

function createCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the print template.");
  context.scale(width / designWidth, height / designHeight);
  return { canvas, context };
}

function drawFront(context, card, photo) {
  context.drawImage(photo.frontBackground, 0, 0, designWidth, designHeight);

  const photoSize = 281;
  context.fillStyle = "#18263b";
  context.beginPath();
  context.roundRect(62, 233, photoSize, photoSize, 42);
  context.fill();
  if (photo?.member) {
    const memberPhoto = photo.member;
    const crop = Math.min(memberPhoto.width, memberPhoto.height);
    context.save();
    context.beginPath();
    context.roundRect(62, 233, photoSize, photoSize, 42);
    context.clip();
    context.drawImage(memberPhoto, (memberPhoto.width - crop) / 2, (memberPhoto.height - crop) / 2, crop, crop, 62, 233, photoSize, photoSize);
    context.restore();
  } else {
    const initials = card.full_name.split(/\s+/u).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase();
    context.textAlign = "center";
    printText(context, initials || "NELPAC", 202, 397, 76, 230, "#dce5f3", 800);
    context.textAlign = "left";
  }

  printText(context, card.full_name, 366, 274, 56, 625, "#110f0e", 900, "'Cooper Black', Georgia, serif");
  printText(context, "LOCAL CHURCH:", 368, 327, 26, 620, "#641d22", 500, "Arial, sans-serif", "rgba(255, 255, 255, .9)");
  context.save();
  context.translate(385, 383);
  context.scale(.72, 1);
  printText(context, card.local_church_name || "No local church assigned", 0, 0, 44, 610, "#a63ba3", 900, "Impact, 'Arial Narrow', sans-serif", "rgba(255, 255, 255, .9)");
  context.restore();
  printText(context, "DISTRICT:", 368, 440, 26, 620, "#641d22", 500, "Arial, sans-serif", "rgba(255, 255, 255, .9)");
  const district =
    card.district === "ISED"
      ? "ISED [ISABELA SOUTHEAST DISTRICT]"
      : card.district === "ISIED"
        ? "ISIED [ISABELA SOUTH IFUGAO EAST DISTRICT]"
        : card.district || "No district assigned";
  context.save();
  context.translate(385, 502);
  context.scale(.64, 1);
  printText(context, district, 0, 0, 44, 610, "#efa91b", 900, "Impact, 'Arial Narrow', sans-serif", "rgba(91, 58, 15, .9)");
  context.restore();

  context.textAlign = "left";
  const serialNumber = formatOneCardSerial(card.print_serial).replace(/^No\.\s*/, "");
  printText(context, serialNumber, 145, 721, 51, 140, "#7a1717", 900, "Georgia, serif");
}

function drawBack(context, card, qr, photo) {
  context.drawImage(photo.backBackground, 0, 0, designWidth, designHeight);

  const panelSize = 330;
  const qrSize = 330;
  const qrX = (designWidth - qrSize) / 2;
  const qrY = 237;
  context.fillStyle = "#fff";
  context.fillRect((designWidth - panelSize) / 2, qrY, panelSize, panelSize);

  const scale = qrSize / qr.size;
  context.save();
  context.translate(qrX, qrY);
  context.scale(scale, scale);
  const qrGradient = context.createLinearGradient(0, qr.size, qr.size, 0);
  qrGradient.addColorStop(0, "#f2a51b");
  qrGradient.addColorStop(.28, "#ed3d51");
  qrGradient.addColorStop(.58, "#8753ad");
  qrGradient.addColorStop(.78, "#4e83d8");
  qrGradient.addColorStop(1, "#20aee8");
  context.fillStyle = qrGradient;
  const qrPath = new Path2D(qr.path);
  context.fill(qrPath);
  context.strokeStyle = "#fff";
  context.lineWidth = .12;
  context.stroke(qrPath);
  context.restore();

  const serialNumber = formatOneCardSerial(card.print_serial).replace(/^No\.\s*/, "");
  context.textAlign = "left";
  context.font = "900 31px Impact, 'Arial Narrow', sans-serif";
  context.strokeStyle = "#fffdfa";
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.strokeText(serialNumber, 665, 628);
  context.fillStyle = "#17120f";
  context.shadowColor = "rgba(63, 40, 29, .24)";
  context.shadowBlur = 2;
  context.shadowOffsetY = 1;
  context.fillText(serialNumber, 665, 628);
  context.shadowColor = "transparent";
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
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

async function loadAssetBitmap(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("This browser could not load the One Card artwork.");
  return createImageBitmap(await response.blob());
}

async function createOneCardPrintFiles(card, signal) {
  const qr = createOneCardQr(card.card_id);
  if (!qr || !formatOneCardSerial(card.print_serial)) throw new Error("This card is missing a card ID or print number.");

  const [backBackground, frontBackground] = await Promise.all([
    loadAssetBitmap(backBackgroundUrl, signal),
    loadAssetBitmap(frontBackgroundUrl, signal),
  ]);
  const photo = { backBackground, frontBackground };
  try {
    if (card.avatar_url) {
      try {
        const response = await fetch(card.avatar_url, { signal });
        if (response.ok) photo.member = await createImageBitmap(await response.blob());
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }

    const front = createCanvas();
    const back = createCanvas();
    drawFront(front.context, card, photo);
    drawBack(back.context, card, qr, photo);
    const [frontFile, backFile] = await Promise.all([exportJpeg(front.canvas), exportJpeg(back.canvas)]);
    return { front: frontFile, back: backFile, hasPhoto: Boolean(photo.member) };
  } finally {
    photo.backBackground.close();
    photo.frontBackground.close();
    photo.member?.close();
  }
}

export { createOneCardPrintFiles };
