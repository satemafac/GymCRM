-- The renewal radar's notification type.
--
-- `notifications.type` is an enum, so a nudge written as 'credits_low' is rejected outright.
-- The notification helpers swallow their errors by design (a failed bell must never break the
-- flow that triggered it), which means without this the Remind button would have looked like
-- it worked and written nothing at all.
--
-- Same shape as the check-in types added in 20260719000005.
alter type public.notification_type add value if not exists 'credits_low';
