import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return respond({ error: "Méthode non autorisée." }, 405);

  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond({ error: "Connexion requise." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Configuration Supabase Edge Function incomplète.");
    return respond({ error: "Le service sécurisé n’est pas correctement configuré." }, 500);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: callerResult, error: callerError } = await callerClient.auth.getUser(token);
  const caller = callerResult?.user;
  if (callerError || !caller?.email) return respond({ error: "Session Supabase invalide." }, 401);
  if (caller.app_metadata?.mustChangePassword !== true) {
    return respond({ error: "Aucun changement initial de mot de passe n’est requis." }, 403);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data: profileRow, error: profileError } = await adminClient
    .from("app_records")
    .select("data")
    .eq("collection_name", "userProfiles")
    .eq("record_id", caller.id)
    .maybeSingle();
  const profile = profileRow?.data;
  if (profileError) {
    console.error("Échec de vérification du profil collaborateur.", profileError);
    return respond({ error: "Impossible de vérifier le profil collaborateur." }, 500);
  }
  if (
    !profile ||
    profile.active !== true ||
    profile.email !== caller.email ||
    !["manager", "secretary"].includes(profile.role)
  ) {
    return respond({ error: "Ce compte collaborateur n’est pas actif." }, 403);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return respond({ error: "Corps de requête JSON invalide." }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return respond({ error: "Corps de requête invalide." }, 400);
  }
  const password = (input as Record<string, unknown>).password;
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    return respond({ error: "Le nouveau mot de passe doit contenir entre 12 et 128 caractères." }, 400);
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(caller.id, {
    password,
    app_metadata: { ...caller.app_metadata, mustChangePassword: false }
  });
  if (updateError) {
    console.error("Échec de mise à jour du mot de passe collaborateur.", updateError);
    return respond({ error: "Le mot de passe n’a pas pu être modifié." }, 500);
  }
  return respond({ success: true });
});
