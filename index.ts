import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "https://deno.land/x/jose@v4.15.5/index.ts";

const FIREBASE_PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID")!;
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Missing Firebase ID token" }, 401);
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = String(payload.sub || "");
    if (!uid) return reply({ error: "Invalid Firebase user" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
    const body = req.method === "POST" ? await req.json() : {};
    const action = body.action;

    if (action === "registration-list") {
      const { data, error } = await supabase.from("registrations").select("id,event_id,event_title,student_name,student_email,status,created_at").eq("firebase_uid", uid).order("created_at", { ascending: false });
      if (error) throw error;
      return reply({ data });
    }
    if (action === "profile-get") {
      const { data, error } = await supabase.from("profiles").select("firebase_uid,full_name,username,role,campus,phone,interests,bio,photo_path,updated_at").eq("firebase_uid", uid).maybeSingle();
      if (error) throw error;
      return reply({ data });
    }
    if (action === "profile-save") {
      const allowed = ["full_name", "username", "role", "campus", "phone", "interests", "bio", "photo_path"];
      const profile: Record<string, unknown> = { firebase_uid: uid, updated_at: new Date().toISOString() };
      for (const key of allowed) if (body.profile?.[key] !== undefined) profile[key] = body.profile[key];
      const { data, error } = await supabase.from("profiles").upsert(profile, { onConflict: "firebase_uid" }).select().single();
      if (error) throw error;
      return reply({ data });
    }
    return reply({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error);
    return reply({ error: error instanceof Error ? error.message : "Request failed" }, 400);
  }
});

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
