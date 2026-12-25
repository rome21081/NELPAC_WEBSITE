import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { promisify } from "node:util";

// Use a disposable PostgreSQL or local Supabase database with the migrations applied.
// The connection must allow creating test auth users and setting the authenticated role.
const database = process.env.NELPAC_ONE_CARD_TEST_DB;
const psql = process.env.NELPAC_TEST_PSQL || "psql";
const exec = promisify(execFile);

async function sql(statement, userId) {
  const session = userId
    ? `set role authenticated; set request.jwt.claim.sub = '${userId}'; `
    : "";
  const { stdout } = await exec(psql, [
    "-XqAt", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", session + statement,
  ]);
  return stdout.trim();
}

async function createProfile(name, admin = false) {
  const id = randomUUID();
  await sql(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${id}', '${id}@onecard.example.test', '{"full_name":"${name}"}');`);
  if (admin) await sql(`update public.profiles set role = 'admin' where id = '${id}';`);
  return id;
}

async function createReward(stock, cost, type = "Others") {
  const id = randomUUID();
  await sql(`insert into public.rewards (id, name, required_points, stock_quantity, reward_type)
    values ('${id}', 'One Card test reward', ${cost}, ${stock}, '${type}');`);
  return id;
}

function claim(user, reward, request, holdTransaction = false) {
  const hold = holdTransaction ? " select pg_sleep(0.3);" : "";
  return sql(`select (public.submit_reward_claim('${reward}', null, '${request}')).id;` + hold, user);
}

function review(admin, claimId, status) {
  return sql(`select (public.admin_review_reward_claim('${claimId}', '${status}')).claim_status;`, admin);
}

function balance(user) {
  return sql(`select points_balance from public.one_card_point_balances where user_id = '${user}';`);
}

function stock(reward) {
  return sql(`select stock_quantity from public.rewards where id = '${reward}';`);
}

test("One Card roles, idempotent awards and atomic reward reservations", { skip: !database }, async () => {
  const admin = await createProfile("Test Administrator", true);
  const alex = await createProfile("Test Alex");
  const jamie = await createProfile("Test Jamie");
  const church = await sql("select name from public.local_churches order by id limit 1;");
  await sql(`update public.profiles set local_church_id = (select id from public.local_churches order by id limit 1)
    where id = '${alex}';`);
  const alexCard = await sql("select card_id from public.one_card_cards;", alex);
  const jamieCard = await sql("select card_id from public.one_card_cards;", jamie);
  assert.match(alexCard, /^[a-f0-9-]{36}$/);
  assert.match(jamieCard, /^[a-f0-9-]{36}$/);
  assert.notEqual(alexCard, jamieCard);
  const alexPrintNumber = await sql("select print_serial from public.one_card_cards;", alex);
  const jamiePrintNumber = await sql("select print_serial from public.one_card_cards;", jamie);
  assert.match(alexPrintNumber, /^\d+$/);
  assert.notEqual(alexPrintNumber, jamiePrintNumber);
  assert.equal(await sql(`select card_id from public.admin_search_one_card_prints('No. ${alexPrintNumber.padStart(4, "0")}');`, admin), alexCard);
  assert.equal(await sql(`select card_id from public.admin_search_one_card_prints('${jamieCard}');`, admin), jamieCard);
  assert.equal(await sql(`select count(*) from public.admin_search_one_card_prints('test alex') where card_id = '${alexCard}';`, admin), "1");
  await assert.rejects(sql("select * from public.admin_search_one_card_prints();", alex), /Only admins can search print cards/);
  assert.equal(await sql(`select card_id from public.one_card_cards where user_id = '${jamie}';`, alex), "");

  const duplicateCardUser = await createProfile("Test Duplicate");
  await assert.rejects(sql(`update public.one_card_cards set card_id = '${alexCard}'
    where user_id = '${duplicateCardUser}';`), /duplicate key/);
  const lookup = `select full_name || ':' || points_balance from public.admin_lookup_one_card('${alexCard}');`;
  assert.equal(await sql(lookup, admin), "Test Alex:0");
  await assert.rejects(sql(lookup, alex), /Only admins can scan One Cards/);

  const awardRequest = randomUUID();
  const award = (card, points, request, author) => sql(
    `select (public.admin_award_one_card_points('${card}', ${points}, '${request}')).id;`,
    author,
  );
  await assert.rejects(award(alexCard, 100, awardRequest, alex), /Only admins can award/);
  await assert.rejects(award(alexCard, -1, awardRequest, admin), /positive whole number/);
  assert.deepEqual(await Promise.all([
    award(alexCard, 100, awardRequest, admin),
    award(alexCard, 100, awardRequest, admin),
  ]), [awardRequest, awardRequest]);
  await assert.rejects(award(jamieCard, 100, awardRequest, admin), /already been used/);
  await award(jamieCard, 100, randomUUID(), admin);
  assert.equal(await sql(lookup, admin), "Test Alex:100");
  assert.equal(await sql(`select member_name, local_church_name, actor_name, entry_date = (created_at at time zone 'Asia/Manila')::date
    from public.one_card_admin_points_history where id = '${awardRequest}';`, admin), `Test Alex|${church}|Test Administrator|t`);
  assert.equal(await sql("select count(*) from public.one_card_admin_points_history;", alex), "0");
  assert.equal(await sql(`select user_id || ':' || created_by || ':' || awarded_by_name
    from public.one_card_points where id = '${awardRequest}' and created_at is not null;`),
  `${alex}:${admin}:Test Administrator`);
  await assert.rejects(sql(`insert into public.one_card_points (user_id, entry_type, points, description)
    values ('${alex}', 'earned', 99, 'Direct write');`, admin), /row-level security|permission denied/);

  const lastItem = await createReward(1, 80);
  const alexRequest = randomUUID();
  const jamieRequest = randomUUID();
  const lastItemResults = await Promise.allSettled([
    claim(alex, lastItem, alexRequest, true),
    claim(jamie, lastItem, jamieRequest, true),
  ]);
  assert.equal(lastItemResults.filter((result) => result.status === "fulfilled").length, 1);
  const [winner, loser, winningRequest, claimId, failure] = lastItemResults[0].status === "fulfilled"
    ? [alex, jamie, alexRequest, lastItemResults[0].value, lastItemResults[1].reason]
    : [jamie, alex, jamieRequest, lastItemResults[1].value, lastItemResults[0].reason];
  assert.match(failure.message, /out of stock/);
  assert.equal(await stock(lastItem), "0");
  assert.equal(await sql(`select stock_quantity, reserved_quantity from public.one_card_admin_reward_inventory where id = '${lastItem}';`, admin), "0|1");
  assert.equal(await sql("select count(*) from public.one_card_admin_reward_inventory;", winner), "0");
  assert.equal(await sql(`select points_used from public.reward_claims where id = '${claimId}' and stock_reserved;`, winner), "80");
  assert.equal(await sql(`select points_used from public.reward_claims where id = '${claimId}' and stock_reserved;`, loser), "");
  assert.equal(await balance(winner), "100");
  assert.equal(await balance(loser), "100");
  assert.equal(await sql("select * from public.get_my_reward_points();", winner), "100|80");
  assert.equal(await sql("select * from public.get_my_reward_points();", loser), "100|0");
  assert.equal(await claim(winner, lastItem, winningRequest), claimId);
  await assert.rejects(claim(winner, lastItem, randomUUID()), /already have a pending claim/);

  const anotherItem = await createReward(1, 30);
  await assert.rejects(claim(winner, anotherItem, randomUUID()), /Insufficient points/);
  await assert.rejects(sql(`select public.admin_create_points_entry('${winner}', -21, 'Test adjustment');`, admin),
    /reserved for pending reward claims/);
  assert.equal(await stock(anotherItem), "1");
  assert.equal(await review(admin, claimId, "Approved"), "Approved");
  assert.equal(await review(admin, claimId, "Approved"), "Approved");
  assert.equal(await claim(winner, lastItem, winningRequest), claimId);
  assert.equal(await balance(winner), "20");
  assert.equal(await sql("select * from public.get_my_reward_points();", winner), "20|0");
  assert.equal(await stock(lastItem), "0");
  assert.equal(await sql(`select stock_quantity, reserved_quantity from public.one_card_admin_reward_inventory where id = '${lastItem}';`, admin), "0|0");
  assert.equal(await sql(`select count(*) from public.redeem_codes where claim_id = '${claimId}';`), "1");

  const firstReward = await createReward(1, 80);
  const secondReward = await createReward(1, 80);
  const competing = await Promise.allSettled([
    claim(loser, firstReward, randomUUID()),
    claim(loser, secondReward, randomUUID()),
  ]);
  assert.equal(competing.filter((result) => result.status === "fulfilled").length, 1);
  assert.match(competing.find((result) => result.status === "rejected").reason.message, /Insufficient points/);
  const reservedReward = competing[0].status === "fulfilled" ? firstReward : secondReward;
  const reservedClaim = competing.find((result) => result.status === "fulfilled").value;
  assert.equal(await review(admin, reservedClaim, "Rejected"), "Rejected");
  assert.equal(await review(admin, reservedClaim, "Rejected"), "Rejected");
  assert.equal(await stock(reservedReward), "1");
  assert.equal(await sql(`select stock_quantity, reserved_quantity from public.one_card_admin_reward_inventory where id = '${reservedReward}';`, admin), "1|0");
  assert.equal(await balance(loser), "100");

  const misconfiguredDiscount = await createReward(1, 50, "Discount");
  const failedClaim = await claim(loser, misconfiguredDiscount, randomUUID());
  await assert.rejects(review(admin, failedClaim, "Approved"), /null value/);
  assert.equal(await balance(loser), "100");
  assert.equal(await sql(`select claim_status from public.reward_claims where id = '${failedClaim}';`), "Pending");
  assert.equal(await stock(misconfiguredDiscount), "0");
  await review(admin, failedClaim, "Rejected");
  assert.equal(await stock(misconfiguredDiscount), "1");

  const legacyReward = await createReward(1, 10);
  const legacyClaim = await sql(`insert into public.reward_claims (user_id, reward_id, points_used)
    values ('${loser}', '${legacyReward}', 10) returning id;`);
  assert.equal(await review(admin, legacyClaim, "Approved"), "Approved");
  assert.equal(await stock(legacyReward), "0");
  assert.equal(await balance(loser), "90");

  await sql(`update public.rewards set is_active = false where id = '${legacyReward}';`);
  assert.equal(await sql(`select claim_status from public.reward_claims_with_rewards where id = '${legacyClaim}';`, loser), "Approved");

  const discount = await createReward(1, 50, "Discount");
  const event = randomUUID();
  await sql(`insert into public.events (id, title, event_date) values ('${event}', 'Reward Voucher Test', current_date);
    update public.rewards set discount_event_id = '${event}', discount_percentage = 20,
      discount_registration_types = array['Pre-Registration'] where id = '${discount}';`);
  const discountClaim = await claim(loser, discount, randomUUID());
  assert.equal(await review(admin, discountClaim, "Approved"), "Approved");
  assert.equal(await balance(loser), "40");
  assert.equal(await sql(`select discount_percentage from public.registration_discount_vouchers where claim_id = '${discountClaim}';`, loser), "20");
});

test("One Card print serials follow registration chronology instead of alphabetical names", { skip: !database }, async () => {
  const registeredFirst = await createProfile("Zebra Registered First");
  await sql("select pg_sleep(0.01);");
  const registeredSecond = await createProfile("Aaron Registered Second");
  const serialOrder = await sql(`select (
    first_auth.created_at < second_auth.created_at
    and first_card.print_serial < second_card.print_serial
  )::text
  from auth.users first_auth
  join public.one_card_cards first_card on first_card.user_id = first_auth.id
  cross join auth.users second_auth
  join public.one_card_cards second_card on second_card.user_id = second_auth.id
  where first_auth.id = '${registeredFirst}'
    and second_auth.id = '${registeredSecond}';`);

  assert.equal(serialOrder, "true");
});
