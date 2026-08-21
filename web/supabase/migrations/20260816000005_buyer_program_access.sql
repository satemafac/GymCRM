-- Let a buyer actually see the programme they paid for.
--
-- The gap this closes was a design error in 20260816000002, which said "a buyer's proof of
-- purchase is the email they receive, not a row they can query" and gave program_purchases a
-- staff-only SELECT policy. That reasoning holds for a receipt. It does not hold for a product
-- the buyer is supposed to OPEN IN THE APP — and the roadmap's promise is an auto-provisioned
-- account *and program*. Someone paid, got an account, and found nothing in it.

-- Buyers see their own purchases. `manages_client` extends this to a guardian who bought on
-- behalf of a dependent, matching how every other client-facing policy here treats family.
create policy program_purchases_own_select on public.program_purchases
  for select to authenticated
  using (
    client_id = public.current_profile_id()
    or public.manages_client(client_id)
  );

-- And the programme itself, PUBLISHED OR NOT.
--
-- `programs_public_select` is gated on is_published, which is right for a shop window and
-- wrong for a library: the day the trainer retires a product, everyone who bought it would
-- lose access to the thing they paid for. Buying it is a permanent claim on reading it.
create policy programs_purchased_select on public.programs
  for select to authenticated
  using (
    exists (
      select 1
      from public.program_purchases pp
      where pp.program_id = programs.id
        and (
          pp.client_id = public.current_profile_id()
          or public.manages_client(pp.client_id)
        )
    )
  );
