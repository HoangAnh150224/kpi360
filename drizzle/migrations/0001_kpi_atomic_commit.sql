CREATE OR REPLACE FUNCTION public.kpi_commit(_changes jsonb, _user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item jsonb; current_data jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(3602026);
  FOR item IN SELECT value FROM jsonb_array_elements(_changes) LOOP
    SELECT data INTO current_data FROM public.kpi_docs WHERE collection = item->>'c' AND id = item->>'id';
    IF current_data IS DISTINCT FROM NULLIF(item->'expected', 'null'::jsonb) THEN RETURN false; END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(_changes) LOOP
    IF item->'data' = 'null'::jsonb THEN
      DELETE FROM public.kpi_docs WHERE collection = item->>'c' AND id = item->>'id';
    ELSE
      INSERT INTO public.kpi_docs(collection,id,data,updated_by) VALUES(item->>'c',item->>'id',item->'data',_user_id)
      ON CONFLICT(collection,id) DO UPDATE SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now();
    END IF;
  END LOOP;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.kpi_commit(jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kpi_commit(jsonb, uuid) TO service_role;