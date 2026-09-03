-- Include shirt items from supplemental merch submissions in admin analytics.

create or replace view public.merch_shirt_variant_analytics
with (security_invoker = true)
as
select
  variant.form_id,
  variant.color,
  variant.size,
  sum(variant.quantity)::bigint as total_quantity
from (
  select
    preorder.form_id,
    item.color,
    item.size,
    item.quantity::numeric as quantity
  from public.merch_shirt_order_items item
  join public.merch_preorders preorder on preorder.id = item.preorder_id
  where preorder.submission_status = 'Submitted'
  union all
  select
    preorder.form_id,
    supplement_item.color,
    supplement_item.size::public.shirt_size,
    supplement_item.quantity
  from public.merch_preorder_supplements supplement
  join public.merch_preorders preorder on preorder.id = supplement.preorder_id
  cross join lateral jsonb_to_recordset(supplement.order_items) as supplement_item(
    color text,
    size text,
    quantity numeric
  )
  where preorder.submission_status = 'Submitted'
    and supplement_item.color is not null
    and supplement_item.size is not null
    and supplement_item.quantity > 0
) variant
group by variant.form_id, variant.color, variant.size;

comment on view public.merch_shirt_variant_analytics is 'Submitted shirt quantities grouped by form, color, and size, including supplemental submissions.';