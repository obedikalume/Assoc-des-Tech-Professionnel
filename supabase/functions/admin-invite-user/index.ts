import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const allowedRoles = new Set(["manager", "secretary"]);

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

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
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

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data: callerProfile, error: profileError } = await adminClient
    .from("app_records")
    .select("data")
    .eq("collection_name", "userProfiles")
    .eq("record_id", caller.id)
    .maybeSingle();
  if (profileError) {
    console.error("Échec de vérification du profil appelant.", profileError);
    return respond({ error: "Impossible de vérifier les droits administrateur." }, 500);
  }
  if (
    !callerProfile?.data ||
    callerProfile.data.active !== true ||
    callerProfile.data.role !== "admin" ||
    callerProfile.data.email !== caller.email ||
    caller.app_metadata?.mustChangePassword === true
  ) {
    return respond({ error: "Cette action est réservée à un administrateur actif." }, 403);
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
  const body = input as Record<string, unknown>;

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = typeof body.role === "string" ? body.role : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2 || name.length > 100) {
    return respond({ error: "Le nom complet doit contenir entre 2 et 100 caractères." }, 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond({ error: "Saisissez une adresse e-mail valide." }, 400);
  }
  if (!allowedRoles.has(role)) return respond({ error: "Le rôle sélectionné est invalide." }, 400);
  if (password.length < 12 || password.length > 128) {
    return respond({ error: "Le mot de passe provisoire doit contenir entre 12 et 128 caractères." }, 400);
  }

  const { data: createResult, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
    app_metadata: { mustChangePassword: true }
  });
  const createdUser = createResult?.user;
  if (createError || !createdUser) {
    const reason = createError?.message || "";
    const message = /already|exists|registered/i.test(reason)
      ? "Un compte existe déjà pour cette adresse e-mail."
      : reason || "Supabase n’a pas créé le compte collaborateur.";
    return respond({ error: message }, 400);
  }

  const profileData = {
    name,
    email,
    role,
    active: true,
    createdBy: caller.id,
    createdAt: new Date().toISOString()
  };
  const { error: insertError } = await adminClient
    .from("app_records")
    .insert({
      collection_name: "userProfiles",
      record_id: createdUser.id,
      data: profileData
    });
  if (insertError) {
    const { error: rollbackError } = await adminClient.auth.admin.deleteUser(createdUser.id);
    if (rollbackError) console.error("Échec du nettoyage après création de profil incomplète.", rollbackError);
    console.error("Échec de création du profil invité.", insertError);
    return respond({ error: "Le profil n’a pas pu être enregistré. La création du compte a été annulée si possible." }, 500);
  }

  return respond({ email, userId: createdUser.id });
});
