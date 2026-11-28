CREATE TYPE public.app_role AS ENUM ('can_bo','quan_ly','cap_pho','dung_dau','tccb','tv_hop','cap_uy','tham_quyen','giam_sat','qt_don_vi','qt_he_thong');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id text NOT NULL UNIQUE,
  email text NOT NULL,
  locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
CREATE INDEX user_roles_user_id_idx ON public.user_roles (user_id);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE TABLE public.kpi_docs (
  collection text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (collection, id)
);
CREATE INDEX kpi_docs_collection_seq_idx ON public.kpi_docs (collection, seq);
GRANT ALL ON public.kpi_docs TO service_role;
ALTER TABLE public.kpi_docs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.kpi_dump(_collections text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_object_agg(c.collection, c.docs), '{}'::jsonb)
  FROM (
    SELECT collection, jsonb_agg(data ORDER BY seq) AS docs
    FROM public.kpi_docs
    WHERE _collections IS NULL OR collection = ANY(_collections)
    GROUP BY collection
  ) c
$$;
REVOKE ALL ON FUNCTION public.kpi_dump(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kpi_dump(text[]) TO service_role;