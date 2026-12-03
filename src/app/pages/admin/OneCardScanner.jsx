import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ScanLine } from "lucide-react";
import { ErrorState } from "../../components/DataState";
import { OneCardAvatar } from "../../components/OneCardAvatar";
import { parseOneCardQr } from "../../lib/oneCardQr";
import { awardOneCardPoints, lookupOneCard } from "../../lib/supabaseServices";

function readQrFrame(source, width, height, context, decode) {
  const scale = Math.min(1, 960 / Math.max(width, height));
  context.canvas.width = Math.max(1, Math.round(width * scale));
  context.canvas.height = Math.max(1, Math.round(height * scale));
  context.drawImage(source, 0, 0, context.canvas.width, context.canvas.height);
  const frame = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  return decode(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" })?.data;
}

function OneCardCamera({ onRead, onError, onStop }) {
  const videoRef = useRef(null);

  useEffect(() => {
    let active = true;
    let stream;
    let frameTimer;
    const video = videoRef.current;
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera scanning requires HTTPS or localhost. You can read a saved QR image instead.");
        }
        const { default: decode } = await import("jsqr");
        if (!active) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } },
        });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();

        function scanFrame() {
          if (!active) return;
          if (video.readyState >= 2 && video.videoWidth && context) {
            const value = readQrFrame(video, video.videoWidth, video.videoHeight, context, decode);
            if (value) {
              onRead(value);
              return;
            }
          }
          frameTimer = window.setTimeout(scanFrame, 125);
        }
        scanFrame();
      } catch (error) {
        if (!active) return;
        onError(error.name === "NotAllowedError"
          ? "Camera access was denied. Allow camera access or read a saved QR image."
          : error.name === "NotFoundError"
            ? "No camera was found. Read a saved QR image instead."
            : error.message || "Unable to start the camera.");
        onStop(false);
      }
    }

    startCamera();
    return () => {
      active = false;
      window.clearTimeout(frameTimer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [onRead, onError, onStop]);

  return <video ref={videoRef} playsInline muted aria-label="One Card camera preview" className="aspect-video w-full max-w-xl rounded-2xl bg-slate-950 object-cover" />;
}

function OneCardScanner({ onAward }) {
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [points, setPoints] = useState("");
  const [attempt, setAttempt] = useState(null);
  const [awarding, setAwarding] = useState(false);
  const [award, setAward] = useState(null);
  const [updatedBalance, setUpdatedBalance] = useState(null);
  const [error, setError] = useState("");
  const busy = useRef(false);

  const identifyCard = useCallback(async (value) => {
    const cardId = parseOneCardQr(value);
    if (!cardId) throw new Error("This QR code is not a NELPAC One Card.");
    const cardholder = await lookupOneCard(cardId);
    setRecipient({ ...cardholder, cardId });
  }, []);

  const readCamera = useCallback(async (value) => {
    if (busy.current) return;
    busy.current = true;
    setScanning(false);
    setReading(true);
    try {
      await identifyCard(value);
    } catch (error) {
      setError(error.message || "Unable to read this One Card.");
    } finally {
      setReading(false);
      busy.current = false;
    }
  }, [identifyCard]);

  async function readImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy.current) return;
    busy.current = true;
    setReading(true);
    setScanning(false);
    setError("");
    let image;
    try {
      const { default: decode } = await import("jsqr");
      image = await createImageBitmap(file);
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const value = readQrFrame(image, image.width, image.height, context, decode);
      if (!value) throw new Error("No QR code was found in this image.");
      await identifyCard(value);
    } catch (error) {
      setError(error.message || "Unable to read this QR image.");
    } finally {
      image?.close();
      setReading(false);
      busy.current = false;
    }
  }

  async function addPoints(event) {
    event.preventDefault();
    if (!recipient || award || busy.current) return;
    const amount = Number(points);
    if (!Number.isInteger(amount) || amount < 1 || amount > 2147483647) {
      setError("Enter a positive whole number of points.");
      return;
    }
    busy.current = true;
    const request = attempt || { id: crypto.randomUUID(), amount };
    setAttempt(request);
    setError("");
    setAwarding(true);
    try {
      setAward(await awardOneCardPoints(recipient.cardId, request.amount, request.id));
      onAward();
      await refreshAwardBalance();
    } catch (error) {
      setError(error.message || "Unable to confirm the award. Retry to check the same transaction.");
    } finally {
      setAwarding(false);
      busy.current = false;
    }
  }

  async function refreshAwardBalance() {
    try {
      const { points_balance } = await lookupOneCard(recipient.cardId);
      setUpdatedBalance(Number(points_balance));
    } catch {
      setUpdatedBalance(null);
    }
  }

  function clearScan(startCamera) {
    setRecipient(null);
    setPoints("");
    setAttempt(null);
    setAward(null);
    setUpdatedBalance(null);
    setError("");
    setScanning(startCamera);
  }

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-black text-slate-950">Scan a NELPAC One Card</h2>
      <ErrorState message={error} />
      {recipient ? (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 p-4">
            <OneCardAvatar url={recipient.avatar_url} />
            <div>
              <p className="font-black text-slate-950">{recipient.full_name}</p>
              <p className="text-sm text-slate-600">{recipient.local_church_name || "No local church assigned"}</p>
              <p className="text-sm text-slate-600">{recipient.district || "No district assigned"}</p>
              {!award && <p className="mt-1 text-sm font-bold text-blue-800">Current balance: {Number(recipient.points_balance).toLocaleString()} pts</p>}
            </div>
          </div>
          {award ? (
            <div role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <p className="font-bold">+{Number(award.points).toLocaleString()} points added to {recipient.full_name}.</p>
              <p className="mt-1">
                {updatedBalance !== null
                  ? `New balance: ${updatedBalance.toLocaleString()} points`
                  : awarding ? "Updating balance..." : "Balance could not be refreshed."}
              </p>
            </div>
          ) : (
            <form onSubmit={addPoints} className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-sm font-bold text-slate-800">
                Points:
                <input required type="number" min="1" max="2147483647" step="1" value={points}
                  disabled={Boolean(attempt)} onChange={(event) => setPoints(event.target.value)}
                  className="w-40 rounded-xl border px-3 py-2 font-normal" />
              </label>
              <button disabled={awarding} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                {awarding ? "Adding points..." : attempt ? "Retry Add Points" : "Add Points"}
              </button>
            </form>
          )}
          <button type="button" onClick={() => clearScan(Boolean(award))} disabled={awarding}
            className={award ? "rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" : "text-sm font-bold text-blue-700 disabled:opacity-50"}>
            {award ? "Scan Next Card" : "Clear scanned card"}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">Ask the member to show the QR code on the back of their card.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={reading} onClick={() => { setError(""); setScanning(!scanning); }}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {scanning ? <ScanLine size={16} /> : <Camera size={16} />}
              {scanning ? "Stop camera" : "Start camera"}
            </button>
            <label className="inline-flex cursor-pointer items-center rounded-xl border px-4 py-2 text-sm font-bold text-slate-700 focus-within:ring-2 focus-within:ring-blue-600">
              Read QR image
              <input type="file" accept="image/*" disabled={reading} onChange={readImage} className="sr-only" />
            </label>
          </div>
          {scanning && <OneCardCamera onRead={readCamera} onError={setError} onStop={setScanning} />}
          {reading && <p role="status" className="text-sm text-slate-600">Looking up cardholder...</p>}
        </>
      )}
    </section>
  );
}

export { OneCardScanner };
