-- Migration 008: Create system_kv table for Cron Heartbeat

CREATE TABLE IF NOT EXISTS public.system_kv (
    key text PRIMARY KEY,
    value jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- RLS settings
ALTER TABLE public.system_kv ENABLE ROW LEVEL SECURITY;

-- Service Role can read/write
CREATE POLICY "Enable all actions for service role" ON public.system_kv
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- API cannot modify directly by ANON or AUTHENTICATED unless specified
CREATE POLICY "Enable read access for all users" ON public.system_kv
    FOR SELECT
    USING (true);
