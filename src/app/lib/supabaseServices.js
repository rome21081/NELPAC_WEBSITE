import { supabase } from "./supabaseClient";

function requireSupabase() {
  if (!supabase)
    throw new Error(
      "Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.",
    );
  return supabase;
}

async function runQuery(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function compressImageFile(
  file,
  { maxWidth = 1600, maxHeight = 1600, quality = 0.82 } = {},
) {
  if (!file?.type?.startsWith("image/") || file.type === "image/gif")
    return file;

  const imageUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = imageUrl;
    });

    const ratio = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
    const width = Math.round(image.width * ratio);
    const height = Math.round(image.height * ratio);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {
      type: "image/jpeg",
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function listProfiles() {
  return runQuery(
    requireSupabase()
      .from("profiles")
      .select("id, full_name, name, email")
      .order("created_at", { ascending: false }),
  );
}

async function getMyProfile(userId) {
  if (!userId) return null;
  const client = requireSupabase();
  const selectProfile = () =>
    client
      .from("profiles")
      .select("id, role, full_name, name, name_completed, email, avatar_url, contact_number, local_church_id")
      .eq("id", userId)
      .maybeSingle();

  const { data, error } = await selectProfile();
  if (error) throw error;
  if (data) return data;

  const { data: ensuredProfile, error: ensureError } =
    await client.rpc("ensure_my_profile");
  if (ensureError) {
    console.warn("Unable to ensure missing profile", ensureError);
    return null;
  }

  if (ensuredProfile) return ensuredProfile;

  const { data: reloadedProfile, error: reloadError } = await selectProfile();
  if (reloadError) throw reloadError;
  return reloadedProfile;
}

async function listLocalChurches(filters = {}) {
  let query = requireSupabase()
    .from("local_churches")
    .select("*")
    .order("name");
  if (filters.district) query = query.eq("district", filters.district);
  if (filters.activeOnly) query = query.eq("is_active", true);
  return runQuery(query);
}

async function listMembers() {
  return runQuery(
    requireSupabase()
      .from("local_church_members_with_church")
      .select("*")
      .order("created_at", { ascending: false }),
  );
}

async function getMyMembers(userId) {
  return runQuery(
    requireSupabase()
      .from("local_church_members_with_church")
      .select("*")
      .eq("submitted_by", userId)
      .order("created_at", { ascending: false }),
  );
}

async function getMyLocalChurchDirectory() {
  const { data, error } = await requireSupabase().rpc(
    "list_my_local_church_directory",
  );
  if (error) throw error;
  return data || [];
}

async function createMember(payload) {
  const { data, error } = await requireSupabase()
    .from("local_church_members")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function updateMyMemberApplication(memberId, payload) {
  const { data, error } = await requireSupabase().rpc(
    "update_my_member_application",
    {
      p_member_id: memberId,
      p_local_church_id: payload.local_church_id,
      p_name: payload.name,
      p_birthday: payload.birthday,
      p_contact_number: payload.contact_number || null,
      p_gender: payload.gender || null,
      p_address: payload.address || null,
      p_parent_guardian_name: payload.parent_guardian_name || null,
      p_emergency_contact: payload.emergency_contact || null,
      p_professing_member: payload.professing_member || "No",
      p_confirmation_class_year: payload.confirmation_class_year || null,
      p_confirmation_class_status:
        payload.confirmation_class_status || "Not Started",
      p_activity_status: payload.activity_status || "Active",
    },
  );
  if (error) throw error;
  return data;
}

async function reviewMember(memberId, status, notes = null) {
  const { data, error } = await requireSupabase().rpc(
    "admin_review_member_application",
    {
      p_member_id: memberId,
      p_new_status: status,
      p_admin_notes: notes,
    },
  );
  if (error) throw error;
  return data;
}

async function listEvents() {
  return runQuery(
    requireSupabase()
      .from("events")
      .select("*, local_churches(name)")
      .order("event_date", { ascending: false }),
  );
}

async function saveEvent(event) {
  const client = requireSupabase();
  if (event.id) {
    const { data, error } = await client
      .from("events")
      .update(event)
      .eq("id", event.id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await client
    .from("events")
    .insert(event)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function updateEventPreRegistration(eventId, settings) {
  const { data, error } = await requireSupabase()
    .from("events")
    .update(settings)
    .eq("id", eventId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function getEvent(eventId) {
  const { data, error } = await requireSupabase()
    .from("events")
    .select("*, local_churches(name)")
    .eq("id", eventId)
    .single();
  if (error) throw error;
  return data;
}

async function listMyChurchMembers() {
  return runQuery(requireSupabase().rpc("list_my_church_members"));
}

async function getMyEventRegistration(
  eventId,
  registrationType = "Pre-Registration",
  submittedBy = null,
) {
  let query = requireSupabase()
    .from("event_registrations")
    .select("*, event_registration_delegates(*), event_registration_supplements(*)")
    .eq("event_id", eventId)
    .eq("registration_type", registrationType);
  if (submittedBy) query = query.eq("submitted_by", submittedBy);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function appendEventRegistrationSupplement(payload) {
  const { data, error } = await requireSupabase()
    .from("event_registration_supplements")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function submitEventRegistration({ registration, delegates }) {
  const client = requireSupabase();
  let saved;
  const draftPayload = { ...registration, submission_status: "Draft" };

  if (registration.id) {
    const {
      id,
      event_registration_delegates: _delegates,
      ...payload
    } = draftPayload;
    const { data, error } = await client
      .from("event_registrations")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
    const { error: deleteError } = await client
      .from("event_registration_delegates")
      .delete()
      .eq("registration_id", id);
    if (deleteError) throw deleteError;
  } else {
    const {
      id: _id,
      event_registration_delegates: _delegates,
      ...payload
    } = draftPayload;
    const { data, error } = await client
      .from("event_registrations")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
  }

  const delegatePayload = delegates.map((delegate, index) => ({
    registration_id: saved.id,
    selected_member_id: delegate.selected_member_id || null,
    row_number: index + 1,
    name: delegate.name.trim(),
    age: Number(delegate.age),
    gender: delegate.gender,
    health_condition: delegate.health_condition?.trim() || null,
  }));
  const { error: delegateError } = await client
    .from("event_registration_delegates")
    .insert(delegatePayload);
  if (delegateError) throw delegateError;

  const { data, error } = await client
    .from("event_registrations")
    .update({ submission_status: "Submitted" })
    .eq("id", saved.id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function listEventRegistrations() {
  return runQuery(
    requireSupabase()
      .from("event_registrations")
      .select(
        "*, events(title, description, event_date, venue, image_url, registration_form_config, onsite_registration_form_config), local_churches(name, district), profiles!event_registrations_submitted_by_fkey(full_name, name, email), event_registration_delegates(*), event_registration_supplements(*)",
      )
      .order("created_at", { ascending: false }),
  );
}

async function listEventRegistrationAnalytics() {
  return runQuery(
    requireSupabase()
      .from("event_registration_analytics")
      .select("*")
      .order("event_title"),
  );
}

async function listOnsiteEventParticipants() {
  return runQuery(
    requireSupabase()
      .from("onsite_event_participants")
      .select("*, local_churches(name, district)")
      .order("created_at", { ascending: false }),
  );
}

async function saveOnsiteEventParticipant(participant) {
  const client = requireSupabase();
  if (participant.id) {
    const { id, local_churches: _church, ...payload } = participant;
    const { data, error } = await client
      .from("onsite_event_participants")
      .update(payload)
      .eq("id", id)
      .select("*, local_churches(name, district)")
      .single();
    if (error) throw error;
    return data;
  }
  const { local_churches: _church, ...payload } = participant;
  const { data, error } = await client
    .from("onsite_event_participants")
    .insert(payload)
    .select("*, local_churches(name, district)")
    .single();
  if (error) throw error;
  return data;
}

async function deleteOnsiteEventParticipant(id) {
  const { error } = await requireSupabase()
    .from("onsite_event_participants")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

async function updateEventRegistrationPayment(
  id,
  paymentStatus,
  paymentShortfall = 0,
  adminNotes = null,
) {
  const { data, error } = await requireSupabase()
    .from("event_registrations")
    .update({
      payment_status: paymentStatus,
      payment_shortfall:
        paymentStatus === "Partial" ? Number(paymentShortfall) : 0,
      admin_notes: adminNotes,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function listMerchForms({ publishedOnly = false } = {}) {
  let query = requireSupabase()
    .from("merch_preorder_forms")
    .select("*")
    .order("preorder_date", { ascending: false });
  if (publishedOnly) query = query.eq("status", "Published");
  return runQuery(query);
}

async function getMerchForm(formId) {
  const { data, error } = await requireSupabase()
    .from("merch_preorder_forms")
    .select("*")
    .eq("id", formId)
    .single();
  if (error) throw error;
  return data;
}

async function saveMerchForm(form) {
  const client = requireSupabase();
  if (form.id) {
    const { id, ...payload } = form;
    const { data, error } = await client
      .from("merch_preorder_forms")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await client
    .from("merch_preorder_forms")
    .insert(form)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function getMyMerchPreorder(formId, submittedBy = null) {
  let query = requireSupabase()
    .from("merch_preorders")
    .select("*, merch_shirt_order_items(*), merch_preorder_supplements(*)")
    .eq("form_id", formId);
  if (submittedBy) query = query.eq("submitted_by", submittedBy);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function appendMerchPreorderSupplement(payload) {
  const { data, error } = await requireSupabase()
    .from("merch_preorder_supplements")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function submitMerchPreorder({ preorder, shirtItems = [] }) {
  const client = requireSupabase();
  let saved;
  const draftPayload = { ...preorder, submission_status: "Draft" };
  if (preorder.id) {
    const { id, merch_shirt_order_items: _items, ...payload } = draftPayload;
    const { data, error } = await client
      .from("merch_preorders")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
    const { error: deleteError } = await client
      .from("merch_shirt_order_items")
      .delete()
      .eq("preorder_id", id);
    if (deleteError) throw deleteError;
  } else {
    const {
      id: _id,
      merch_shirt_order_items: _items,
      ...payload
    } = draftPayload;
    const { data, error } = await client
      .from("merch_preorders")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
  }

  if (shirtItems.length) {
    const rows = shirtItems
      .filter((item) => Number(item.quantity) > 0)
      .map((item) => ({
        preorder_id: saved.id,
        color: item.color.trim(),
        size: item.size,
        quantity: Number(item.quantity),
      }));
    if (rows.length) {
      const { error } = await client
        .from("merch_shirt_order_items")
        .insert(rows);
      if (error) throw error;
    }
  }

  const { data, error } = await client
    .from("merch_preorders")
    .update({ submission_status: "Submitted" })
    .eq("id", saved.id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function listMerchPreorders() {
  return runQuery(
    requireSupabase()
      .from("merch_preorders")
      .select(
        "*, merch_preorder_forms(title, description, preorder_date, image_url, merch_type, custom_merch_name, form_config), local_churches(name, district), profiles!merch_preorders_submitted_by_fkey(full_name, name, email), merch_shirt_order_items(*), merch_preorder_supplements(*)",
      )
      .order("created_at", { ascending: false }),
  );
}

async function listMerchPreorderAnalytics() {
  return runQuery(
    requireSupabase()
      .from("merch_preorder_analytics")
      .select("*")
      .order("title"),
  );
}

async function listShirtVariantAnalytics() {
  return runQuery(
    requireSupabase()
      .from("merch_shirt_variant_analytics")
      .select("*")
      .order("color"),
  );
}

async function updateMerchPreorderPayment(
  id,
  paymentStatus,
  paymentShortfall = 0,
  adminNotes = null,
) {
  const { data, error } = await requireSupabase()
    .from("merch_preorders")
    .update({
      payment_status: paymentStatus,
      payment_shortfall:
        paymentStatus === "Partial" ? Number(paymentShortfall) : 0,
      admin_notes: adminNotes,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function updateSupplementPayment(
  table,
  id,
  paymentStatus,
  paymentShortfall = 0,
  adminNotes = null,
) {
  const allowedTables = [
    "event_registration_supplements",
    "merch_preorder_supplements",
  ];
  if (!allowedTables.includes(table)) throw new Error("Invalid supplement type.");
  const { data, error } = await requireSupabase()
    .from(table)
    .update({
      payment_status: paymentStatus,
      payment_shortfall:
        paymentStatus === "Partial" ? Number(paymentShortfall) : 0,
      admin_notes: adminNotes,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function uploadPrivatePaymentProof(
  bucket,
  file,
  userId,
  folder = "payments",
) {
  const client = requireSupabase();
  const uploadFile = await compressImageFile(file, {
    maxWidth: 1400,
    maxHeight: 1400,
    quality: 0.84,
  });
  const extension = uploadFile.name.split(".").pop();
  const path = `${userId}/${folder}/${Date.now()}.${extension}`;
  const { error } = await client.storage
    .from(bucket)
    .upload(path, uploadFile, { contentType: uploadFile.type });
  if (error) throw error;
  return path;
}

async function createPaymentProofSignedUrl(bucket, path) {
  if (!path) return "";
  const { data, error } = await requireSupabase()
    .storage.from(bucket)
    .createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
}

async function createPaymentTransaction(payload) {
  const { data, error } = await requireSupabase()
    .rpc("submit_payment_transaction", {
      p_module: payload.module,
      p_source_table: payload.source_table,
      p_source_id: payload.source_id,
      p_expected_amount: Number(payload.amount || 0),
      p_payer_name: payload.payer_name || null,
      p_transaction_reference: payload.transaction_reference || null,
      p_payment_date: payload.payment_date || null,
      p_proof_bucket: payload.proof_bucket || null,
      p_proof_path: payload.proof_path || null,
    });
  if (error) {
    const message = error.message || "";
    if (message.includes("DUPLICATE_PAYMENT_REFERENCE")) {
      throw new Error(
        "This payment reference number has already been submitted. Please check the reference number or contact an administrator.",
      );
    }
    if (message.includes("PAYMENT_AMOUNT_MISMATCH")) {
      throw new Error(
        "The payment amount no longer matches the saved form. Please reload and try again.",
      );
    }
    if (
      message.includes("PAYMENT_SOURCE_NOT_FOUND_OR_NOT_OWNED") ||
      message.includes("INVALID_PROOF")
    ) {
      throw new Error(
        "Unable to attach this payment to your saved submission. Please reload and try again.",
      );
    }
    throw error;
  }
  return data;
}

async function listEvaluationDetails() {
  return runQuery(
    requireSupabase()
      .from("event_evaluation_details")
      .select("*")
      .order("submitted_at", { ascending: false }),
  );
}

async function listEvaluationAnalytics() {
  return runQuery(
    requireSupabase()
      .from("event_evaluation_analytics")
      .select("*")
      .order("event_date", { ascending: false }),
  );
}

async function listEvaluationRewardHistory(userId = null) {
  let query = requireSupabase()
    .from("evaluation_reward_history")
    .select("*, events(title), profiles(full_name, name, email)")
    .order("created_at", { ascending: false });
  if (userId) query = query.eq("user_id", userId);
  return runQuery(query);
}

async function submitEvaluation(payload) {
  const { data, error } = await requireSupabase().rpc(
    "submit_event_evaluation",
    {
      p_event_id: payload.event_id,
      p_accommodation: payload.accommodation,
      p_time_management: payload.time_management,
      p_objectives_of_the_event: payload.objectives_of_the_event,
      p_organization_of_the_program: payload.organization_of_the_program,
      p_effectiveness_of_resource_speakers:
        payload.effectiveness_of_resource_speakers,
      p_committee_heads_and_staffs: payload.committee_heads_and_staffs,
      p_comment: payload.comment || null,
    },
  );
  if (error) throw error;
  return data;
}

async function listImageSubmissions() {
  return runQuery(
    requireSupabase()
      .from("image_submissions")
      .select(
        "*, events(title), local_churches(name), profiles!image_submissions_submitted_by_fkey(id, full_name, name)",
      )
      .order("created_at", { ascending: false }),
  );
}

async function uploadImageSubmission({
  file,
  caption,
  event_id,
  local_church_id,
  userId,
}) {
  const client = requireSupabase();
  const uploadFile = await compressImageFile(file);
  const extension = uploadFile.name.split(".").pop();
  const path = `image-submissions/${userId}/${Date.now()}.${extension}`;
  const { error: uploadError } = await client.storage
    .from("nelpac-images")
    .upload(path, uploadFile, { upsert: false, contentType: uploadFile.type });
  if (uploadError) {
    if (uploadError.message?.toLowerCase().includes("bucket not found")) {
      throw new Error(
        "Storage bucket not found. Create a public Supabase Storage bucket named nelpac-images, then try again.",
      );
    }
    throw uploadError;
  }
  const { data: publicUrl } = client.storage
    .from("nelpac-images")
    .getPublicUrl(path);
  const { data, error } = await client
    .from("image_submissions")
    .insert({
      submitted_by: userId,
      event_id: event_id || null,
      local_church_id: local_church_id || null,
      image_url: publicUrl.publicUrl,
      caption,
      status: "Pending",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function uploadStorageImage(bucket, file, folder, userId) {
  const client = requireSupabase();
  const uploadFile = await compressImageFile(file);
  const extension = uploadFile.name.split(".").pop();
  const safeFolder = folder || "uploads";
  const path = `${safeFolder}/${userId}/${Date.now()}.${extension}`;
  const { error } = await client.storage
    .from(bucket)
    .upload(path, uploadFile, { upsert: false, contentType: uploadFile.type });
  if (error) {
    if (error.message?.toLowerCase().includes("bucket not found")) {
      throw new Error(
        `Storage bucket not found. Create a Supabase Storage bucket named ${bucket}, then try again.`,
      );
    }
    throw error;
  }
  const { data } = client.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

async function reviewImageSubmission(submissionId, status, notes = null) {
  const { data, error } = await requireSupabase().rpc(
    "admin_review_image_submission",
    {
      p_submission_id: submissionId,
      p_new_status: status,
      p_admin_notes: notes,
    },
  );
  if (error) throw error;
  return data;
}

async function listPointBalances() {
  return runQuery(
    requireSupabase()
      .from("one_card_point_balances")
      .select("*")
      .order("full_name"),
  );
}

async function getMyOneCard() {
  return runQuery(requireSupabase().from("one_card_cards").select("card_id, print_serial").single());
}

async function searchOneCardPrints(search, page, pageSize, signal) {
  const first = (page - 1) * pageSize;
  return runQuery(requireSupabase()
    .rpc("admin_search_one_card_prints", { p_search: search })
    .order("print_serial")
    .range(first, first + pageSize)
    .abortSignal(signal));
}

async function lookupOneCard(cardId) {
  return runQuery(requireSupabase().rpc("admin_lookup_one_card", { p_card_id: cardId }).single());
}

async function awardOneCardPoints(cardId, points, requestId) {
  return runQuery(requireSupabase().rpc("admin_award_one_card_points", {
    p_card_id: cardId,
    p_points: points,
    p_request_id: requestId,
  }));
}

async function listPointLedger(userId = null) {
  const columns = userId
    ? "*, events(title)"
    : "*, events(title), awarded_by:profiles!one_card_points_created_by_fkey(full_name, name)";
  let query = requireSupabase()
    .from("one_card_points")
    .select(columns)
    .order("created_at", { ascending: false });
  if (userId) query = query.eq("user_id", userId);
  return runQuery(query);
}

async function createPointsEntry(payload) {
  const { data, error } = await requireSupabase().rpc(
    "admin_create_points_entry",
    {
      p_user_id: payload.user_id,
      p_points: Number(payload.points),
      p_description: payload.description,
      p_entry_type: payload.entry_type || "earned",
      p_event_id: payload.event_id || null,
      p_request_id: payload.request_id || null,
    },
  );
  if (error) throw error;
  return data;
}

async function listAdminPointsHistory(filters, page, pageSize, signal) {
  const first = (page - 1) * pageSize;
  let query = requireSupabase()
    .from("one_card_admin_points_history")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(first, first + pageSize - 1)
    .abortSignal(signal);

  for (const field of ["member_name", "local_church_name", "actor_name"]) {
    const value = filters[field].trim();
    if (value) query = query.ilike(field, `%${value.replace(/[\\%_]/g, "\\$&")}%`);
  }
  if (filters.from) query = query.gte("entry_date", filters.from);
  if (filters.to) query = query.lte("entry_date", filters.to);

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: data, count };
}

async function countPointLedgerEntries() {
  const { count, error } = await requireSupabase()
    .from("one_card_points")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count;
}

async function listPosts({ publishedOnly = false } = {}) {
  let query = requireSupabase()
    .from("posts_or_announcements")
    .select("*")
    .order("published_at", { ascending: false, nullsFirst: false });
  if (publishedOnly) query = query.eq("status", "Published");
  return runQuery(query);
}

async function savePost(post) {
  const client = requireSupabase();
  const payload =
    post.status === "Published" && !post.published_at
      ? { ...post, published_at: new Date().toISOString() }
      : post;
  if (payload.id) {
    const { data, error } = await client
      .from("posts_or_announcements")
      .update(payload)
      .eq("id", payload.id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await client
    .from("posts_or_announcements")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function listRewards({ activeOnly = false } = {}) {
  let query = requireSupabase()
    .from("rewards")
    .select("*")
    .order("required_points");
  if (activeOnly) query = query.eq("is_active", true);
  return runQuery(query);
}

async function saveReward(reward, previousStock) {
  const client = requireSupabase();
  if (reward.id) {
    const { id, ...changes } = reward;
    let update = client
      .from("rewards")
      .update(changes)
      .eq("id", id);
    if (previousStock !== undefined) update = update.eq("stock_quantity", previousStock);
    const { data, error } = await update.select("*").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Unable to save: stock changed while you were editing. Reopen the reward to see current stock.");
    return data;
  }
  const { data, error } = await client
    .from("rewards")
    .insert(reward)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function listAdminRewardInventory() {
  return runQuery(requireSupabase().from("one_card_admin_reward_inventory").select("*").order("required_points"));
}

async function submitRewardClaim(rewardId, selectedSize, requestId) {
  const { data, error } = await requireSupabase().rpc("submit_reward_claim", {
    p_reward_id: rewardId,
    p_selected_size: selectedSize,
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

async function validateRegistrationDiscountVoucher(code, eventId, registrationType) {
  const { data, error } = await requireSupabase().rpc(
    "validate_registration_discount_voucher",
    {
      p_code: code,
      p_event_id: eventId,
      p_registration_type: registrationType,
    },
  );
  if (error) throw error;
  return data?.[0] || null;
}

async function listRewardMerchAllocations() {
  return runQuery(
    requireSupabase()
      .from("reward_merch_allocations")
      .select("*, local_churches(name, district), merch_preorder_forms(title)")
      .order("created_at", { ascending: false }),
  );
}

async function listRewardClaims() {
  return runQuery(
    requireSupabase()
      .from("reward_claims_with_rewards")
      .select("*")
      .order("created_at", { ascending: false }),
  );
}

async function getMyRewardPoints() {
  return runQuery(requireSupabase().rpc("get_my_reward_points").single());
}

async function listMyRewardClaimHolds(userId) {
  return runQuery(requireSupabase()
    .from("reward_claims")
    .select("id, points_used")
    .eq("user_id", userId)
    .eq("claim_status", "Pending")
    .eq("stock_reserved", true)
    .order("created_at", { ascending: false }));
}

async function reviewRewardClaim(claimId, status, notes = null) {
  const { data, error } = await requireSupabase().rpc(
    "admin_review_reward_claim",
    {
      p_claim_id: claimId,
      p_new_status: status,
      p_admin_notes: notes,
    },
  );
  if (error) throw error;
  return data;
}

async function markRewardClaimClaimed(claimId) {
  const { data, error } = await requireSupabase().rpc(
    "admin_mark_reward_claim_claimed",
    { p_claim_id: claimId },
  );
  if (error) throw error;
  return data;
}

async function listRedeemCodes(userId = null) {
  let query = requireSupabase()
    .from("redeem_codes")
    .select("*")
    .order("created_at", { ascending: false });
  if (userId) query = query.eq("user_id", userId);
  return runQuery(query);
}

async function listOneCardRedeemCodes() {
  return runQuery(
    requireSupabase()
      .from("one_card_redeem_codes_with_usage")
      .select("*")
      .order("created_at", { ascending: false }),
  );
}

async function saveOneCardRedeemCode(payload) {
  const client = requireSupabase();
  const args = {
    p_code: payload.code,
    p_points: Number(payload.points),
    p_claim_limit: Number(payload.claim_limit),
    p_expires_at: payload.expires_at,
    p_is_active: payload.is_active,
    p_event_id: payload.event_id || null,
  };
  const { data, error } = payload.id
    ? await client.rpc("admin_update_one_card_redeem_code", {
        p_code_id: payload.id,
        ...args,
      })
    : await client.rpc("admin_create_one_card_redeem_code", args);
  if (error) throw error;
  return data;
}

async function redeemOneCardCode(code) {
  const { data, error } = await requireSupabase().rpc("redeem_one_card_code", {
    p_code: code,
  });
  if (error) throw error;
  return data;
}

async function listNotifications(userId = null) {
  let query = requireSupabase()
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false });
  if (userId) query = query.eq("user_id", userId);
  return runQuery(query);
}

async function markNotificationRead(notificationId) {
  const { data, error } = await requireSupabase().rpc(
    "mark_notification_read",
    { p_notification_id: notificationId },
  );
  if (error) throw error;
  return data;
}

async function logPasswordResetActivity({
  email = null,
  activityType,
  success = true,
  detail = null,
}) {
  const { data, error } = await requireSupabase().rpc(
    "log_password_reset_activity",
    {
      p_email: email,
      p_activity_type: activityType,
      p_success: success,
      p_detail: detail,
    },
  );
  if (error) throw error;
  return data;
}

async function listAuditLogs() {
  return runQuery(
    requireSupabase()
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  );
}

async function updateMyProfile(payload) {
  const { data, error } = await requireSupabase().rpc("update_my_profile", {
    p_full_name: payload.full_name || null,
    p_avatar_url: payload.avatar_url || null,
    p_contact_number: payload.contact_number || null,
    p_local_church_id: payload.local_church_id || null,
  });
  if (error) throw error;
  if (!data) throw new Error("Unable to save profile. No profile record was returned.");
  return data;
}

async function checkRegistrationIdentity(email, contactNumber) {
  const { data, error } = await requireSupabase().rpc(
    "check_registration_identity",
    {
      p_email: email,
      p_contact_number: contactNumber,
    },
  );
  if (error) throw error;
  return data;
}

async function uploadProfileAvatar(file, userId) {
  const client = requireSupabase();
  const uploadFile = await compressImageFile(file, {
    maxWidth: 900,
    maxHeight: 900,
    quality: 0.85,
  });
  const extension = uploadFile.name.split(".").pop();
  const path = `avatars/${userId}/${Date.now()}.${extension}`;
  const { error } = await client.storage
    .from("nelpac-images")
    .upload(path, uploadFile, { upsert: true, contentType: uploadFile.type });
  if (error) {
    if (error.message?.toLowerCase().includes("bucket not found")) {
      throw new Error(
        "Storage bucket not found. Create a public Supabase Storage bucket named nelpac-images, then try again.",
      );
    }
    throw error;
  }
  const { data } = client.storage.from("nelpac-images").getPublicUrl(path);
  return data.publicUrl;
}

async function setUserRole(userId, role) {
  const { data, error } = await requireSupabase().rpc("admin_set_user_role", {
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw error;
  return data;
}

export {
  awardOneCardPoints,
  countPointLedgerEntries,
  getMyOneCard,
  searchOneCardPrints,
  getMyRewardPoints,
  listAdminPointsHistory,
  listAdminRewardInventory,
  listMyRewardClaimHolds,
  lookupOneCard,
  appendEventRegistrationSupplement,
  appendMerchPreorderSupplement,
  checkRegistrationIdentity,
  createMember,
  createPointsEntry,
  compressImageFile,
  getMyMembers,
  getMyLocalChurchDirectory,
  getEvent,
  getMerchForm,
  getMyEventRegistration,
  getMyMerchPreorder,
  getMyProfile,
  listAuditLogs,
  listEvents,
  listEventRegistrations,
  listEventRegistrationAnalytics,
  listEvaluationAnalytics,
  listEvaluationDetails,
  listEvaluationRewardHistory,
  listImageSubmissions,
  listLocalChurches,
  listMyChurchMembers,
  listMerchForms,
  listMerchPreorders,
  listMerchPreorderAnalytics,
  listShirtVariantAnalytics,
  listMembers,
  listNotifications,
  listOnsiteEventParticipants,
  listPointBalances,
  listPointLedger,
  listPosts,
  listProfiles,
  listOneCardRedeemCodes,
  listRedeemCodes,
  listRewardClaims,
  listRewardMerchAllocations,
  listRewards,
  logPasswordResetActivity,
  markNotificationRead,
  markRewardClaimClaimed,
  requireSupabase,
  reviewImageSubmission,
  reviewMember,
  reviewRewardClaim,
  runQuery,
  saveEvent,
  saveOnsiteEventParticipant,
  saveMerchForm,
  saveOneCardRedeemCode,
  savePost,
  saveReward,
  setUserRole,
  deleteOnsiteEventParticipant,
  submitEvaluation,
  submitEventRegistration,
  submitMerchPreorder,
  redeemOneCardCode,
  submitRewardClaim,
  updateMyMemberApplication,
  updateMyProfile,
  uploadProfileAvatar,
  uploadImageSubmission,
  uploadStorageImage,
  uploadPrivatePaymentProof,
  createPaymentProofSignedUrl,
  createPaymentTransaction,
  updateEventRegistrationPayment,
  updateEventPreRegistration,
  updateMerchPreorderPayment,
  updateSupplementPayment,
  validateRegistrationDiscountVoucher,
};
