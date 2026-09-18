BEGIN;
-- The existing admin form edits the standard price. A deliberate price change
-- cancels the older campaign, rather than leaving a stale or invalid discount.
CREATE FUNCTION public.clear_offer_on_standard_price_change()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.price_minor IS DISTINCT FROM OLD.price_minor
   AND NEW.offer_price_minor IS NOT DISTINCT FROM OLD.offer_price_minor
   AND NEW.offer_starts_at IS NOT DISTINCT FROM OLD.offer_starts_at
   AND NEW.offer_ends_at IS NOT DISTINCT FROM OLD.offer_ends_at THEN
   NEW.offer_price_minor := NULL;
   NEW.offer_starts_at := NULL;
   NEW.offer_ends_at := NULL;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_offer_on_standard_price_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER clear_offer_on_standard_price_change
BEFORE UPDATE OF price_minor ON public.payment_plans
FOR EACH ROW EXECUTE FUNCTION public.clear_offer_on_standard_price_change();
COMMIT;
