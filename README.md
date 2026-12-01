# Déployer les fonctions Edge ATP

Le code `Hello World` affiché par Supabase (`withSupabase`, `ReqPayload`, etc.)
est uniquement un exemple. Il faut remplacer tout le contenu de l’éditeur par
le fichier `index.ts` correspondant ci-dessous; ne mélangez pas les deux codes.

## Depuis le tableau de bord Supabase

1. Ouvrez votre projet Supabase, puis **Edge Functions**.
2. Cliquez **Deploy a new function** puis **Via Editor**.
3. Créez une fonction nommée exactement `admin-invite-user`.
4. Remplacez le code proposé par le contenu complet de
   [`supabase/functions/admin-invite-user/index.ts`](./supabase/functions/admin-invite-user/index.ts),
   puis cliquez **Deploy function**.
5. Recommencez avec une seconde fonction nommée
   `complete-collaborator-password`, en copiant le contenu de
   [`supabase/functions/complete-collaborator-password/index.ts`](./supabase/functions/complete-collaborator-password/index.ts).
6. Dans les paramètres de chaque fonction, laissez **Verify JWT** activé.
   Les fonctions refusent les appels sans session et vérifient le rôle du compte.
7. Dans **Edge Function Secrets**, vérifiez que les variables Supabase
   (`SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY`) sont
   disponibles. La clé `service_role` reste côté serveur : ne la collez jamais
   dans le site, dans `supabase-config.js` ou dans un message.
8. Si ce n’est pas déjà fait, exécutez `supabase-schema.sql` dans le SQL Editor
   du projet afin d’appliquer les droits requis.
9. Pour activer les paramètres de profil et les photos privées, exécutez aussi
   `supabase-profile-settings.sql` dans le SQL Editor. Ce script ajoute les
   droits limités nécessaires pour modifier son propre profil et sa photo.

Après le déploiement, connectez-vous comme administrateur, puis créez un compte
test depuis **Administration > Boutique > Collaborateurs**. Le mot de passe
provisoire doit avoir au moins 12 caractères; le collaborateur devra le changer
à sa première connexion.

## Depuis un terminal avec Supabase CLI

À la racine du dépôt :

```sh
supabase login
supabase link --project-ref llpvwykkwbjzfudcghne
supabase functions deploy admin-invite-user
supabase functions deploy complete-collaborator-password
```

Le fichier `supabase/config.toml` active déjà la vérification JWT pour les deux
fonctions. Consultez les journaux dans **Edge Functions > Logs** si le
déploiement ou la création d’un compte échoue.
