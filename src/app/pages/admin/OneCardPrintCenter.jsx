import { useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../../components/DataState";
import { createOneCardPrintFiles } from "../../lib/oneCardPrint";
import { formatOneCardSerial } from "../../lib/oneCardQr";
import { searchOneCardPrints } from "../../lib/supabaseServices";

const pageSize = 20;

function PrintPreview({ card }) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let urls = [];
    createOneCardPrintFiles(card, controller.signal)
      .then((files) => {
        if (controller.signal.aborted) return;
        urls = [URL.createObjectURL(files.front), URL.createObjectURL(files.back)];
        setResult({ urls, hasPhoto: files.hasPhoto });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ error: error.message || "Unable to prepare this card." });
      });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [card]);

  if (!result) return <LoadingState label="Preparing front and back..." />;
  if (result.error) return <ErrorState message={result.error} />;

  const filename = `NELPAC-First-Edition-${String(card.print_serial).padStart(4, "0")}`;
  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h3 className="font-black text-slate-950">{card.full_name} · {formatOneCardSerial(card.print_serial)}</h3>
        <p className="mt-1 text-sm text-slate-600">85.6 × 54 mm · 300 DPI · Print at actual size</p>
        {!result.hasPhoto && <p className="mt-2 text-sm text-amber-800">The profile photo is unavailable. This preview uses initials.</p>}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {["Front", "Back"].map((side, index) => (
          <figure key={side} className="space-y-2">
            <img src={result.urls[index]} alt={`${side} of ${card.full_name}'s print card`} className="aspect-[1011/638] w-full rounded-xl border border-slate-200 object-contain" />
            <a href={result.urls[index]} download={`${filename}-${side.toLowerCase()}.jpg`}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">
              <Download size={16} /> Download {side} JPEG
            </a>
          </figure>
        ))}
      </div>
    </section>
  );
}

function OneCardPrintCenter() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ text: "", page: 1 });
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    searchOneCardPrints(query.text, query.page, pageSize, controller.signal)
      .then((cards) => {
        if (!controller.signal.aborted) setResult({ query, cards });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ query, error: error.message || "Unable to find print cards." });
      });
    return () => controller.abort();
  }, [query]);

  const loading = result?.query !== query;
  const cards = loading ? [] : result.cards || [];

  function changeQuery(text, page) {
    setSelected(null);
    setQuery({ text, page });
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">Print One Cards</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          changeQuery(search.trim(), 1);
        }}>
          <label className="grid min-w-0 flex-1 basis-60 gap-1 text-sm font-bold text-slate-800">
            Member name or card number
            <input type="search" maxLength={150} placeholder="Search by name or No. 0042" value={search}
              onChange={(event) => setSearch(event.target.value)} className="rounded-xl border px-3 py-2 font-normal" />
          </label>
          <button className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">
            <Search size={16} /> Search
          </button>
        </form>
        {loading && <LoadingState label="Finding cards..." />}
        {!loading && result.error && <ErrorState message={result.error} />}
        {!loading && !result.error && cards.length === 0 && <EmptyState label="No matching One Cards." />}
        <ul className="divide-y divide-slate-100">
          {cards.slice(0, pageSize).map((card) => (
            <li key={card.card_id}>
              <button type="button" aria-pressed={selected?.card_id === card.card_id} onClick={() => setSelected(card)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left hover:bg-slate-50 aria-pressed:bg-blue-50">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-bold text-slate-900">{card.full_name}</span>
                  {card.local_church_name && <span className="block text-xs text-slate-600">{card.local_church_name}</span>}
                </span>
                <span className="shrink-0 text-sm font-bold text-blue-800">{formatOneCardSerial(card.print_serial)}</span>
              </button>
            </li>
          ))}
        </ul>
        {(query.page > 1 || cards.length > pageSize) && (
          <div className="flex items-center gap-3 text-sm">
            <button type="button" disabled={loading || query.page === 1} onClick={() => changeQuery(query.text, query.page - 1)}
              className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button>
            <span>Page {query.page}</span>
            <button type="button" disabled={loading || cards.length <= pageSize} onClick={() => changeQuery(query.text, query.page + 1)}
              className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button>
          </div>
        )}
      </section>
      {selected && <PrintPreview key={selected.card_id} card={selected} />}
    </div>
  );
}

export { OneCardPrintCenter };
