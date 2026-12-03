import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, UserRound } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../../components/DataState";
import { listAdminPointsHistory } from "../../lib/supabaseServices";

const emptyFilters = { member_name: "", local_church_name: "", actor_name: "", from: "", to: "" };
const pageSize = 5;
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});
const textFilters = [
  ["member_name", "Member"],
  ["local_church_name", "Local church"],
  ["actor_name", "Recorded by"],
];

function OneCardPointsHistory({ refreshKey }) {
  const [draft, setDraft] = useState(emptyFilters);
  const [request, setRequest] = useState({ filters: emptyFilters, page: 1 });
  const [result, setResult] = useState(null);
  const updateFilter = (field, value) => setDraft((previous) => ({ ...previous, [field]: value }));

  useEffect(() => {
    const controller = new AbortController();
    listAdminPointsHistory(request.filters, request.page, pageSize, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ request, ...data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ request, error: error.message || "Unable to load points history." });
      });
    return () => controller.abort();
  }, [request, refreshKey]);

  const loading = result?.request !== request;
  const rows = loading ? [] : result.rows || [];
  const count = loading ? 0 : result.count || 0;
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const first = (request.page - 1) * pageSize + 1;
  const movePage = (offset) => setRequest((previous) => ({ ...previous, page: previous.page + offset }));

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <h2 className="p-5 pb-3 font-black text-slate-950">Points History</h2>
      <form className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 pb-5 sm:grid-cols-3 lg:grid-cols-5"
        onSubmit={(event) => { event.preventDefault(); setRequest({ filters: draft, page: 1 }); }}>
        {textFilters.map(([field, label]) => (
          <label key={field} className="grid min-w-0 gap-1 text-xs font-bold text-slate-700">
            {label}
            <input type="search" maxLength={100} value={draft[field]} onChange={(event) => updateFilter(field, event.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm font-normal" />
          </label>
        ))}
        <label className="grid min-w-0 gap-1 text-xs font-bold text-slate-700">
          From date
          <input type="date" max={draft.to || undefined} value={draft.from} onChange={(event) => updateFilter("from", event.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm font-normal" />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-bold text-slate-700">
          To date
          <input type="date" min={draft.from || undefined} value={draft.to} onChange={(event) => updateFilter("to", event.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm font-normal" />
        </label>
        <div className="col-span-full flex flex-wrap items-center gap-3">
          <button className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">Apply filters</button>
          <button type="button" className="px-2 py-2 text-sm font-bold text-slate-600" onClick={() => {
            setDraft(emptyFilters);
            setRequest({ filters: emptyFilters, page: 1 });
          }}>Clear filters</button>
          <span className="text-xs text-slate-500">Dates use Philippine time.</span>
        </div>
      </form>
      {loading && <LoadingState label="Loading points history..." />}
      {!loading && result.error && <div className="p-5"><ErrorState message={result.error} /></div>}
      {!loading && !result.error && rows.length === 0 && <div className="p-5"><EmptyState label="No points entries match these filters." /></div>}
      <div className="divide-y divide-slate-100">
        {rows.map((entry) => (
          <article key={entry.id} className="grid grid-cols-[1fr_auto] items-start gap-3 p-4 sm:grid-cols-[minmax(180px,0.8fr)_minmax(200px,1.4fr)_auto] sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><UserRound size={17} /></span>
              <div className="min-w-0">
                <p className="break-words text-sm font-black text-slate-900">{entry.member_name || "Unknown member"}</p>
                <p className="text-xs text-slate-600">{entry.local_church_name || "No local church"}</p>
                <p className="text-xs text-slate-500">{dateFormat.format(new Date(entry.created_at))}</p>
              </div>
            </div>
            <div className="col-span-full row-start-2 min-w-0 sm:col-span-1 sm:row-start-1 sm:border-l sm:border-slate-100 sm:pl-5">
              <p className="break-words text-sm font-semibold text-slate-700">{entry.description}</p>
              {entry.event_title && <p className="text-xs text-slate-500">{entry.event_title}</p>}
              {entry.actor_name && <p className="break-words text-xs text-slate-500">Recorded by {entry.actor_name}</p>}
            </div>
            <strong className={`w-fit whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${entry.points > 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
              {entry.points > 0 ? "+" : ""}{Number(entry.points).toLocaleString()} pts
            </strong>
          </article>
        ))}
      </div>
      {(rows.length > 0 || request.page > 1) && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <p className="text-xs text-slate-500">{rows.length > 0 && `Showing ${first}–${first + rows.length - 1} of ${count.toLocaleString()}`}</p>
          <div className="flex gap-2">
            <button type="button" aria-label="Previous ledger page" disabled={loading || request.page <= 1} onClick={() => movePage(-1)}
              className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Next ledger page" disabled={loading || request.page >= totalPages} onClick={() => movePage(1)}
              className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
          </div>
        </footer>
      )}
    </section>
  );
}

export { OneCardPointsHistory };
