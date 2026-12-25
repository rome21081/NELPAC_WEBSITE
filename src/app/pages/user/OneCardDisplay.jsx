import { useMemo, useState } from "react";
import { CreditCard, QrCode, UserRound } from "lucide-react";
import { createOneCardQr, formatOneCardSerial } from "../../lib/oneCardQr";
import { getProfileDisplayName } from "../../lib/profileNames";
import frontBackground from "../../assets/one-card-front-background.png";
import backBackground from "../../assets/one-card-back-background.png";

function getDistrictName(district) {
  if (district === "ISED") return "ISED [ISABELA SOUTHEAST DISTRICT]";
  if (district === "ISIED") return "ISIED [ISABELA SOUTH IFUGAO EAST DISTRICT]";
  return district || "No district assigned";
}

function OneCardDisplay({ cardId, printSerial, profile, church }) {
  const [showBack, setShowBack] = useState(false);
  const qr = useMemo(() => createOneCardQr(cardId), [cardId]);
  const serial = formatOneCardSerial(printSerial).replace(/^No\./, "NO.");
  const serialNumber = serial.replace(/^NO\.\s*/, "");
  const name = getProfileDisplayName(profile);

  return (
    <section className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!cardId}
          onClick={() => setShowBack((back) => !back)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-blue-900 shadow-sm disabled:opacity-60"
        >
          {showBack ? <CreditCard size={17} /> : <QrCode size={17} />}
          {showBack ? "Show Front" : "Show QR Code"}
        </button>
      </div>
      <div className="relative isolate mx-auto aspect-[1220/768] w-full max-w-[1011px] overflow-hidden rounded-[2rem] border border-slate-200 bg-[#fffdfa] shadow-xl [container-type:inline-size]">
        {showBack ? (
          <>
            <img
              src={backBackground}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute left-1/2 top-[30.86%] flex aspect-square w-[27.05%] -translate-x-1/2 items-center justify-center">
              {qr ? (
                <>
                  <svg
                    role="img"
                    aria-label="Your unique NELPAC One Card QR code"
                    viewBox={`0 0 ${qr.size} ${qr.size}`}
                    shapeRendering="crispEdges"
                    className="h-full w-full"
                  >
                    <defs>
                      <linearGradient
                        id="one-card-qr-gradient"
                        x1="0"
                        y1="1"
                        x2="1"
                        y2="0"
                      >
                        <stop offset="0" stopColor="#f2a51b" />
                        <stop offset=".32" stopColor="#ed3d51" />
                        <stop offset=".62" stopColor="#8753ad" />
                        <stop offset="1" stopColor="#20aee8" />
                      </linearGradient>
                    </defs>
                    <rect width={qr.size} height={qr.size} fill="#fff" />
                    <path
                      d={qr.path}
                      fill="url(#one-card-qr-gradient)"
                      stroke="#fff"
                      strokeWidth=".12"
                    />
                  </svg>
                </>
              ) : (
                <p role="status" className="text-sm">
                  Your One Card QR code is unavailable.
                </p>
              )}
            </div>
            {serialNumber && (
              <span
                className="absolute left-[54.4%] top-[77.3%] text-[clamp(.8rem,2.55cqw,2rem)] font-black leading-none text-[#17120f]"
                style={{
                  fontFamily: "Impact, 'Arial Narrow', sans-serif",
                  textShadow: "0 1px 2px rgba(255, 255, 255, .8)",
                  WebkitTextStroke: "1px #fffdfa",
                }}
              >
                {serialNumber}
              </span>
            )}
          </>
        ) : (
          <>
            <img
              src={frontBackground}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute left-[5.1%] top-[30.3%] aspect-square w-[23.1%] overflow-hidden rounded-[13%] bg-gradient-to-br from-[#192233] to-[#59667a] ring-[clamp(4px,.65cqw,9px)] ring-white">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-white/70">
                  <UserRound size="42%" strokeWidth={1.1} aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="absolute left-[30%] right-[3.5%] top-[29%] text-[#211c1b]">
              <h1
                className="break-words text-[clamp(1.2rem,4cqw,3.7rem)] font-black leading-[1.03]"
                style={{
                  fontFamily: "'Cooper Black', Georgia, serif",
                  textShadow: "0 1px 2px rgba(48, 30, 20, .28)",
                }}
              >
                {name}
              </h1>
              <p
                className="mt-[3.2%] text-[clamp(.55rem,2cqw,1.35rem)] font-medium text-[#5a2222]"
                style={{
                  textShadow: "0 1px 2px rgba(255, 255, 255, .8)",
                  WebkitTextStroke: ".35px rgba(255, 255, 255, .9)",
                }}
              >
                LOCAL CHURCH:
              </p>
              <p
                className="ml-[1.5cqw] mt-[.5%] inline-block w-max origin-left scale-x-[.72] whitespace-nowrap text-[clamp(.75rem,3.8cqw,2.8rem)] font-black uppercase leading-none text-[#ad3ca7]"
                style={{
                  fontFamily: "Impact, 'Arial Narrow', sans-serif",
                  textShadow: "0 1px 2px rgba(73, 39, 57, .48)",
                  WebkitTextStroke: ".8px rgba(255, 255, 255, .9)",
                  letterSpacing: ".01em",
                }}
              >
                {church?.name || "No local church assigned"}
              </p>
              <p
                className="mt-[2.7%] text-[clamp(.55rem,2cqw,1.35rem)] font-medium text-[#5a2222]"
                style={{
                  textShadow: "0 1px 2px rgba(255, 255, 255, .8)",
                  WebkitTextStroke: ".35px rgba(255, 255, 255, .9)",
                }}
              >
                DISTRICT:
              </p>
              <p
                className="ml-[1.5cqw] mt-[1%] inline-block w-max origin-left scale-x-[.64] whitespace-nowrap text-[clamp(.75rem,3.8cqw,2.8rem)] font-black uppercase leading-none text-[#efa91b]"
                style={{
                  fontFamily: "Impact, 'Arial Narrow', sans-serif",
                  textShadow: "0 1px 2px rgba(70, 43, 11, .55)",
                  WebkitTextStroke: ".85px rgba(91, 58, 15, .9)",
                  letterSpacing: ".01em",
                }}
              >
                {getDistrictName(church?.district)}
              </p>
            </div>
            {serialNumber && (
              <span
                className="absolute left-[11.8%] top-[89.1%] text-[clamp(.9rem,4.1cqw,3.1rem)] font-black leading-none text-[#7d1717]"
                style={{ textShadow: "0 1px 2px rgba(255, 255, 255, .6)" }}
              >
                {serialNumber}
              </span>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export { OneCardDisplay };
