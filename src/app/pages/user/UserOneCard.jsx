import { useState } from "react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/DataState";
import { useAuth } from "../../lib/authContext";
import { useSupabaseData } from "../../lib/useSupabaseData";
import {
  getMyOneCard,
  listLocalChurches,
  listOneCardRedeemCodes,
  listPointBalances,
  listPointLedger,
  listRedeemCodes,
  redeemOneCardCode,
} from "../../lib/supabaseServices";
import { OneCardDisplay } from "./OneCardDisplay";

function getRedeemCodeMessage(error) {
  const message = error?.message || "";
  if (message.includes("Redeem code not found"))
    return "Redeem code not found.";
  if (message.includes("inactive")) return "This redeem code is inactive.";
  if (message.includes("expired")) return "This redeem code has expired.";
  if (message.includes("already claimed"))
    return "You already claimed this redeem code.";
  if (message.includes("claim limit"))
    return "This redeem code has reached its claim limit.";
  return "Unable to redeem this code. Please check the code and try again.";
}

function UserOneCard() {
  const { user, profile } = useAuth();
  const { data, loading, error, reload } = useSupabaseData(async () => {
    const [card, churches, balances, ledger, rewardCodes, availableCodes] =
      await Promise.all([
        getMyOneCard(),
        listLocalChurches(),
        listPointBalances(),
        listPointLedger(user.id),
        listRedeemCodes(user.id),
        listOneCardRedeemCodes(),
      ]);
    return [{ card, churches, balances, ledger, rewardCodes, availableCodes }];
  }, [user?.id]);
  const [codeInput, setCodeInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMessage, setRedeemMessage] = useState("");
  const [redeemError, setRedeemError] = useState("");

  const submitRedeemCode = async (event) => {
    event.preventDefault();
    setRedeemMessage("");
    setRedeemError("");
    const code = codeInput.trim();
    if (!code) {
      setRedeemError("Enter a redeem code first.");
      return;
    }
    setRedeeming(true);
    try {
      await redeemOneCardCode(code);
      setCodeInput("");
      await reload();
      setRedeemMessage(
        "Redeem code claimed. Points have been added to your One Card.",
      );
    } catch (err) {
      setRedeemError(getRedeemCodeMessage(err));
    } finally {
      setRedeeming(false);
    }
  };

  if (loading) return <LoadingState label="Loading One Card..." />;
  const {
    card,
    churches = [],
    balances = [],
    ledger = [],
    rewardCodes = [],
    availableCodes = [],
  } = data[0] || {};
  const points =
    balances.find((balance) => balance.user_id === user.id)?.points_balance ||
    0;
  return (
    <div className="space-y-5">
      <ErrorState message={error} />
      <OneCardDisplay
        cardId={card?.card_id}
        printSerial={card?.print_serial}
        profile={profile}
        church={churches.find((church) => church.id === profile?.local_church_id)}
        points={points}
      />
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-1 text-lg font-black text-slate-950">
          Redeem One Card Code
        </h2>
        <p className="mb-4 text-sm text-slate-500">
          Enter a valid code to add points to your balance.
        </p>
        <form
          onSubmit={submitRedeemCode}
          className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3"
        >
          <input
            className="border rounded-xl px-3 py-2 text-sm uppercase"
            placeholder="Enter code"
            value={codeInput}
            onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
          />
          <button
            disabled={redeeming}
            className="rounded-xl bg-blue-700 px-5 py-2 text-sm text-white disabled:opacity-60"
          >
            {redeeming ? "Redeeming..." : "Redeem Code"}
          </button>
        </form>
        {redeemMessage && (
          <p className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">
            {redeemMessage}
          </p>
        )}
        {redeemError && (
          <p className="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
            {redeemError}
          </p>
        )}
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-black text-slate-950">
            Available One Card Codes
          </h2>
          {availableCodes.length === 0 ? (
            <EmptyState label="No active codes available." />
          ) : (
            availableCodes.map((code) => (
              <div
                key={code.id}
                className="flex justify-between gap-3 border-b border-slate-100 py-2.5 text-sm last:border-0"
              >
                <div>
                  <b className="tracking-wide text-slate-900">{code.code}</b>
                  <p className="text-xs font-bold text-amber-700">
                    {code.points} pts
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  Expires {code.expires_at?.slice(0, 10)}
                </span>
              </div>
            ))
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-black text-slate-950">Reward Claim Codes</h2>
          <p className="mb-3 text-xs leading-5 text-slate-500">
            Show this voucher code to a NELPAC officer when collecting an
            approved reward.
          </p>
          {rewardCodes.length === 0 ? (
            <EmptyState label="No reward claim codes yet." />
          ) : (
            rewardCodes.map((code) => (
              <div
                key={code.id}
                className="flex justify-between gap-4 border-b border-slate-100 py-2.5 text-sm last:border-0"
              >
                <b className="tracking-wide">{code.code}</b>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                  {code.is_used
                    ? "Used"
                    : code.expires_at
                      ? `Expires ${code.expires_at.slice(0, 10)}`
                      : "No expiration"}
                </span>
              </div>
            ))
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <h2 className="mb-3 font-black text-slate-950">Points Ledger</h2>
          {ledger.length === 0 ? (
            <EmptyState label="No points yet." />
          ) : (
            <div className="divide-y divide-slate-100">
              {ledger.map((entry) => (
                <div
                  key={entry.id}
                  className="flex justify-between gap-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 truncate text-slate-600">
                    {entry.description}
                  </span>
                  <strong
                    className={`shrink-0 ${entry.points > 0 ? "text-emerald-700" : "text-red-700"}`}
                  >
                    {entry.points > 0 ? "+" : ""}
                    {entry.points}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export { UserOneCard };
