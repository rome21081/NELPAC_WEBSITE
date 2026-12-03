import { useMemo, useState } from "react";
import { CreditCard, QrCode } from "lucide-react";
import { OneCardAvatar } from "../../components/OneCardAvatar";
import { createOneCardQr, formatOneCardSerial } from "../../lib/oneCardQr";
import { getProfileDisplayName } from "../../lib/profileNames";
import nelpacLogo from "../../../../NELPAC-LOGO.jpg";

function OneCardDisplay({ cardId, printSerial, profile, church, points }) {
  const [showBack, setShowBack] = useState(false);
  const qr = useMemo(() => createOneCardQr(cardId), [cardId]);
  const serial = formatOneCardSerial(printSerial);

  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#07142f] via-blue-700 to-teal-700 p-6 text-white shadow-xl sm:p-8">
      <img
        src={nelpacLogo}
        alt=""
        className="pointer-events-none absolute -right-8 -top-10 h-56 w-56 object-contain opacity-30 mix-blend-multiply contrast-110"
      />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold tracking-wide text-blue-100">NELPAC One Card</p>
          {serial && <p className="mt-1 text-xs font-bold text-amber-200">First Edition · {serial}</p>}
        </div>
        <button
          type="button"
          disabled={!cardId}
          onClick={() => setShowBack((back) => !back)}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-bold text-blue-900 disabled:opacity-60"
        >
          {showBack ? <CreditCard size={17} /> : <QrCode size={17} />}
          {showBack ? "Show Front" : "Show QR Code"}
        </button>
      </div>
      {showBack ? (
        <div className="relative mt-4 grid min-h-48 justify-items-center gap-2 text-center">
          {qr ? (
            <>
              <svg
                role="img"
                aria-label="Your unique NELPAC One Card QR code"
                width="224"
                height="224"
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                shapeRendering="crispEdges"
                className="h-auto max-w-full rounded-xl"
              >
                <rect width={qr.size} height={qr.size} fill="#fff" />
                <path d={qr.path} fill="#000" />
              </svg>
              <p className="text-sm text-blue-100">Show this QR code to a NELPAC administrator.</p>
            </>
          ) : (
            <p role="status">Your One Card QR code is unavailable.</p>
          )}
        </div>
      ) : (
        <div className="relative mt-5 flex flex-wrap items-center gap-4">
          <OneCardAvatar url={profile?.avatar_url} />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-black">{getProfileDisplayName(profile)}</h1>
            <p className="text-sm text-blue-100">{church?.name || "No local church assigned"}</p>
            <p className="text-sm text-blue-100">{church?.district || "No district assigned"}</p>
            <p className="mt-2 text-lg font-black">{points.toLocaleString()} pts</p>
          </div>
          {cardId && (
            <p className="basis-full rounded-xl border border-white/15 bg-black/15 px-3 py-2">
              <span className="block text-xs font-semibold text-blue-100">Card ID #</span>
              <span className="block break-all font-mono text-sm text-white">{cardId}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export { OneCardDisplay };
