import { UserRound } from "lucide-react";

function OneCardAvatar({ url }) {
  return url ? (
    <img
      src={url}
      alt="Cardholder profile"
      className="h-20 w-20 shrink-0 rounded-2xl border-2 border-white object-cover shadow-sm"
    />
  ) : (
    <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700" aria-label="No profile picture">
      <UserRound size={34} aria-hidden="true" />
    </span>
  );
}

export { OneCardAvatar };
