const SUPABASE_URL = "https://divpthyanvcrqkxhrkyg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_jT6e7d2sK-mbAFKA3D-SsA_nBBjxIkg";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

window.festoraSupabase = supabaseClient;

console.log("FESTORA Supabase connected.");