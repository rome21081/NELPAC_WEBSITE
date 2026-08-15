import { useEffect, useState } from "react";
import { getThemePreference, syncThemePreference } from "../../lib/themePreference";
import { useAuth } from "../../lib/authContext";
import { useSupabaseData } from "../../lib/useSupabaseData";
import { ErrorState, LoadingState } from "../../components/DataState";
import {
  getProfileDisplayName,
  normalizeNamePart,
} from "../../lib/profileNames";
import {
  isValidPhilippineMobile,
  normalizePhilippineMobile,
  philippineMobileError,
  philippineMobileInputProps,
} from "../../lib/phoneNumbers";
import {
  listLocalChurches,
  updateMyProfile,
} from "../../lib/supabaseServices";

const STORAGE_KEY = "nelpac-admin-preferences";
const ADMIN_ANNUAL_VALUE = "ADMIN-ANNUAL";

const defaultSettings = {
  darkMode: false,
  largerText: false,
  emailNotifications: true,
  reviewNotifications: true,
  eventReminders: true,
  reduceMotion: false,
  highContrast: false,
};

function AdminSettings() {
  const { profile, refreshProfile } = useAuth();
  const [settings, setSettings] = useState(defaultSettings);
  const [message, setMessage] = useState("");
  const [profileMessage, setProfileMessage] = useState({ type: "", text: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    full_name: "",
    contact_number: "",
    local_church_id: "",
  });
  const { data: churches, loading: churchesLoading, error: churchesError } =
    useSupabaseData(() => listLocalChurches({ activeOnly: true }), []);
  const adminAnnualChurch = churches.find(
    (church) =>
      church.name === ADMIN_ANNUAL_VALUE &&
      church.district === ADMIN_ANNUAL_VALUE,
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const savedSettings = saved ? JSON.parse(saved) : {};
      const nextSettings = {
        ...defaultSettings,
        ...savedSettings,
        darkMode: getThemePreference(),
      };
      setSettings(nextSettings);
      syncThemePreference(nextSettings.darkMode);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSettings));
    } catch {
      syncThemePreference(defaultSettings.darkMode);
    }
  }, []);

  useEffect(() => {
    setProfileForm({
      full_name: getProfileDisplayName(profile, ""),
      contact_number: profile?.contact_number || "",
      local_church_id: adminAnnualChurch?.id || profile?.local_church_id || "",
    });
  }, [adminAnnualChurch?.id, profile]);

  const update = (field, value) => {
    const next = { ...settings, [field]: value };
    setSettings(next);
    if (field === "darkMode") {
      syncThemePreference(Boolean(value));
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setMessage("Settings saved on this device.");
  };

  const toggle = (field, label) => <label className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm" key={field}>
    <span>{label}</span>
    <input type="checkbox" checked={settings[field]} onChange={(event) => update(field, event.target.checked)} />
  </label>;

  const updateProfileField = (field, value) => {
    setProfileMessage({ type: "", text: "" });
    setProfileForm((current) => ({ ...current, [field]: value }));
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileMessage({ type: "", text: "" });
    const fullName = normalizeNamePart(profileForm.full_name);
    if (fullName.split(" ").filter(Boolean).length < 2) {
      setProfileMessage({
        type: "error",
        text: "Please enter your first name and last name.",
      });
      return;
    }
    if (!isValidPhilippineMobile(profileForm.contact_number)) {
      setProfileMessage({ type: "error", text: philippineMobileError });
      return;
    }
    if (!adminAnnualChurch?.id) {
      setProfileMessage({
        type: "error",
        text: "ADMIN-ANNUAL local church is missing. Please apply the ADMIN-ANNUAL Supabase migration.",
      });
      return;
    }
    setSavingProfile(true);
    try {
      await updateMyProfile({
        full_name: fullName,
        contact_number: normalizePhilippineMobile(profileForm.contact_number),
        local_church_id: adminAnnualChurch.id,
        avatar_url: profile?.avatar_url || null,
      });
      await refreshProfile();
      setProfileMessage({
        type: "success",
        text: "Admin profile updated.",
      });
    } catch (error) {
      setProfileMessage({
        type: "error",
        text: error.message || "Unable to update admin profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const missingProfileDetails = [
    profile?.full_name?.trim().split(/\s+/).filter(Boolean).length >= 2
      ? null
      : "First name and last name",
    profile?.contact_number?.trim() ? null : "Contact number",
    profile?.local_church_id ? null : ADMIN_ANNUAL_VALUE,
  ].filter(Boolean);

  return <div className="space-y-5">
    <div>
      <h1 className="text-slate-900" style={{ fontSize: "22px", fontWeight: 700 }}>Settings</h1>
      <p className="text-slate-500 text-sm">System preferences, notifications, accessibility, and app information</p>
    </div>
    {message && <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{message}</p>}
    <section className="bg-white rounded-2xl p-5 border border-slate-100 space-y-4">
      <div>
        <h2 style={{ fontWeight: 700 }}>Admin Profile</h2>
        <p className="text-sm text-slate-500">Manage the profile details used when this admin account submits registrations or orders.</p>
      </div>
      {missingProfileDetails.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong className="block">Blank or missing values</strong>
          <span>{missingProfileDetails.join(", ")}</span>
        </div>
      )}
      <ErrorState message={churchesError || (profileMessage.type === "error" ? profileMessage.text : "")} />
      {profileMessage.text && profileMessage.type !== "error" && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{profileMessage.text}</p>
      )}
      {churchesLoading ? (
        <LoadingState label="Loading profile options..." />
      ) : (
        <form onSubmit={saveProfile} className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">
            Full name
            <input
              required
              value={profileForm.full_name}
              onChange={(event) => updateProfileField("full_name", event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"
              placeholder="First name and last name"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Contact number
            <input
              {...philippineMobileInputProps}
              required
              value={profileForm.contact_number}
              onChange={(event) =>
                updateProfileField(
                  "contact_number",
                  normalizePhilippineMobile(event.target.value),
                )
              }
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Local church / district
            <input
              readOnly
              value={
                adminAnnualChurch
                  ? `${ADMIN_ANNUAL_VALUE} - ${ADMIN_ANNUAL_VALUE}`
                  : "ADMIN-ANNUAL record missing"
              }
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-normal text-slate-600"
            />
            <span className="mt-1 block text-xs font-normal text-slate-400">
              Admin accounts are automatically assigned to {ADMIN_ANNUAL_VALUE}.
            </span>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Email
            <input
              readOnly
              value={profile?.email || ""}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-normal text-slate-500"
            />
          </label>
          <button
            disabled={savingProfile}
            className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-black text-white disabled:opacity-60 md:col-span-2"
          >
            {savingProfile ? "Saving profile..." : "Save Admin Profile"}
          </button>
        </form>
      )}
    </section>
    <section className="bg-white rounded-2xl p-5 border border-slate-100 space-y-3">
      <h2 style={{ fontWeight: 700 }}>Appearance</h2>
      {toggle("darkMode", "Dark mode")}
      {toggle("largerText", "Larger text")}
      {toggle("highContrast", "High contrast")}
      {toggle("reduceMotion", "Reduce motion")}
    </section>
    <section className="bg-white rounded-2xl p-5 border border-slate-100 space-y-3">
      <h2 style={{ fontWeight: 700 }}>Notifications</h2>
      {toggle("emailNotifications", "Email notifications")}
      {toggle("reviewNotifications", "Review queue notifications")}
      {toggle("eventReminders", "Event reminders")}
    </section>
    <section className="bg-white rounded-2xl p-5 border border-slate-100 text-sm text-slate-600">
      <h2 className="text-slate-900 mb-2" style={{ fontWeight: 700 }}>App Information</h2>
      <p>NELPAC SYSTEM Admin Interface</p>
      <p>React + Vite + Supabase Auth, RLS, RPCs, Storage, and SQL views.</p>
      <p>No API keys are hardcoded. The app reads VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.</p>
    </section>
  </div>;
}

export { AdminSettings };
