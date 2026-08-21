-- Did provisioning CREATE this buyer's login, or attach the sale to one that already existed?
--
-- The distinction decides whether "revoke" is safe. A mistyped address at checkout produces a
-- brand-new account nobody wanted, and pulling it — deleting the auth user, which invalidates
-- any sign-in link already sitting in a stranger's inbox — is exactly right. Doing the same to
-- an EXISTING client who happened to buy a programme would delete a real person's account over
-- a typo in one purchase.
--
-- Without this column the two cases are indistinguishable after the fact, so revoke would
-- either be unsafe or unavailable. Defaults false: anything recorded before this migration is
-- treated as "not ours to delete", which is the conservative direction.
alter table public.program_purchases
  add column if not exists created_account boolean not null default false;

comment on column public.program_purchases.created_account is
  'True when provisioning created the auth user for this sale. Only these may be revoked.';
