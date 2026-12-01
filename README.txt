ATP BATIMENT - site et application de gestion avec Supabase

FONCTIONNALITES
- Site public : accueil, services, galerie, actualites, catalogue et WhatsApp.
- Carrousel d’accueil automatique ; l’admin peut gérer jusqu’à six diapositives,
  ajouter ou supprimer une image même intégrée par défaut, et modifier les
  descriptions.
- L’admin peut publier des services avec un nom, une description et une image,
  puis modifier ces informations depuis l’espace d’administration.
- La galerie réunit les images de réalisations et permet de les réutiliser dans
  les actualités, qui sont archivées automatiquement après 24 heures par une
  tâche planifiée Supabase (vérification chaque minute).
- L’administration permet de gérer les contenus publics du site et la boutique.
- Chaque article possède un prix de détail et un prix de gros, définis par
  l’administrateur. Les ventes appliquent le tarif choisi depuis le catalogue.
- Les opérations de la boutique comprennent l’inventaire, les achats, les
  ventes, les paiements fournisseurs et les dettes.
- Les modules de gestion d’entreprise (clients, personnel, fournisseurs,
  demandes/devis, chantiers, tâches et dépenses) ne sont plus accessibles dans
  l’application. Leurs anciennes données ne sont pas supprimées.
- Première visite : formulaire intégré (sans alerte JavaScript) pour le nom et
  le téléphone ; les contacts sont conservés dans Supabase. Leur consultation
  dans l’administration est suspendue pour le moment.
- Connexion du personnel avec Supabase Auth et profils de role dans app_records.

CONFIGURATION SUPABASE
1. Creez un projet Supabase.
2. Executez supabase-schema.sql dans le SQL Editor avec le role postgres.
   Le script cree la table app_records, les fonctions/RLS et le bucket
   public atp-public, ainsi que l’inscription des visiteurs avec lecture
   limitée aux administrateurs.
   Si app_records existe déjà, relancez ce script pour appliquer les droits du
   carrousel, protéger les prix et les ventes de la boutique, désactiver l’accès
   aux anciens modules d’entreprise et activer l’archivage des actualités.
3. Renseignez l'URL du projet et la cle publishable dans supabase-config.js.
   La cle publishable peut etre utilisee dans le navigateur ; ne mettez jamais
   une cle service_role ou un mot de passe dans ce fichier.
4. Dans Supabase Dashboard > Authentication > Sign In / Providers, activez
   Email et mot de passe.
5. Pour le premier administrateur uniquement, dans Authentication > Users,
   cliquez sur Add user et créez le compte Auth.
6. Dans SQL Editor, creez le profil administrateur avec l'adresse exacte du
   meme compte Auth. La requete retrouve son UUID automatiquement. Gardez
   'userProfiles' tel quel :

   insert into public.app_records (collection_name, record_id, data)
   select
     'userProfiles',
     auth_user.id::text,
     jsonb_build_object(
       'name', coalesce(nullif(auth_user.raw_user_meta_data->>'name', ''), 'Administrateur ATP'),
       'email', auth_user.email,
       'role', 'admin',
       'active', true,
       'createdAt', now()
     )
   from auth.users auth_user
   where lower(auth_user.email) = lower('EMAIL_DU_COMPTE_AUTH')
   on conflict (collection_name, record_id)
   do update set data = public.app_records.data || excluded.data;

   Ne partagez pas le mot de passe administrateur. Les comptes des gérants et
   secrétaires se créent ensuite dans l'onglet « Collaborateurs ».

CONNEXION ADMIN
- Ouvrez l'adresse du site avec le suffixe #admin, par exemple :
  http://127.0.0.1:5500/index.html#admin pour le serveur de test local.
- Saisissez l'adresse e-mail et le mot de passe crees dans Supabase Auth.
- Le menu public ne montre pas de lien d'administration. L'URL #admin ouvre
  uniquement l'ecran de connexion ; l'acces aux donnees exige le compte Auth
  et un profil actif de role admin dans Supabase.
- Les secrets Edge Function ne remplacent pas un compte Supabase Auth et ne
  doivent jamais etre inscrits dans le code du navigateur.

DEPANNAGE DES PERMISSIONS ADMIN
- Si la connexion affiche « Création non autorisée », relancez
  supabase-schema.sql dans le SQL Editor Supabase avec le role postgres.
  Le message indique maintenant la collection dont l’insertion est refusée.
- Après la mise à jour des permissions du carrousel ou de l’expiration des
  actualités, exécutez de nouveau supabase-schema.sql dans le SQL Editor.
- Vérifiez que le profil userProfiles utilise l’UUID du compte Authentication,
  la même adresse e-mail, le rôle admin et active = true (valeur booléenne).

DONNEES ET SECURITE
- Les connexions, donnees et images de l'application sont gerees par Supabase.
- L'application reste gratuite : aucun abonnement ni paiement d'accès n'est
  configuré dans le projet.
- Le mode hors ligne utilise IndexedDB pour conserver, par compte, les données
  déjà chargées et les écritures effectuées sans réseau. Il complète Supabase
  et ne le remplace pas.
- L'authentification initiale, la création des collaborateurs, le changement
  du mot de passe provisoire et l'envoi d'images exigent une connexion.
- Les données hors ligne ne sont pas chiffrées par l'application sur l'appareil.
  Utilisez un appareil de confiance et protégez son compte système.
- Au retour du réseau, les modifications en attente sont synchronisées dans
  l'ordre. Une divergence avec le serveur bloque la file au lieu d'écraser les
  données : examinez le détail, puis abandonnez cette modification pour
  recharger la version serveur et ressaisir l'opération si nécessaire.
- Le cache des ressources permet d'ouvrir l'application hors ligne, mais les
  images distantes ou non encore chargées peuvent rester indisponibles.
- Les données mises en cache peuvent être anciennes ou partielles ; l'accès
  hors ligne ne peut pas appliquer immédiatement une suspension effectuée sur
  le serveur. Les contrôles se réactualisent dès le retour du réseau.
- Les permissions sont appliquees par les politiques RLS du schema SQL.
- Le formulaire public peut uniquement transmettre un nom et un numéro ; la
  lecture des coordonnées des visiteurs requiert un compte admin actif.
- Depuis « Collaborateurs », l’administrateur peut créer le compte d’un gérant ou d’une
  secrétaire. Ces rôles peuvent effectuer les opérations de boutique, mais ne
  peuvent ni gérer le catalogue/prix ni inviter d’autres collaborateurs.
- Les rôles d’application disponibles sont administrateur, gérant et
  secrétaire. Les anciens rôles de gestion d’entreprise ne donnent plus accès
  à l’application.
- Les valeurs d'exemple du catalogue ne constituent pas un stock reel.
- Les devises USD et CDF sont disponibles.

COMPTES DES COLLABORATEURS
- La création de comptes passe par la fonction Supabase
  supabase/functions/admin-invite-user. Elle vérifie la session et le profil
  administrateur avant d'utiliser la clé privilégiée côté serveur. Seuls les
  rôles « manager » et « secretary » sont autorisés. L'administrateur choisit
  un mot de passe provisoire (12 caractères minimum) et le transmet au
  collaborateur par un canal privé.
- Le secret SUPABASE_SERVICE_ROLE_KEY doit exister dans les secrets Edge
  Functions du projet. Supabase le fournit normalement aux Edge Functions ;
  s'il manque, ajoutez-le depuis le tableau de bord Supabase > Edge Function
  Secrets, en utilisant la cle service_role depuis les parametres API du projet.
  Ne le communiquez pas et ne l'inscrivez jamais dans le code du site.
  N'utilisez pas la cle publishable a sa place.
- Pour déployer sans terminal, suivez le guide étape par étape dans README.md :
  Edge Functions > Deploy a new function > Via Editor, en copiant chaque fichier
  index.ts dans la fonction portant le même nom.
- Avec Supabase CLI installé, depuis ce dossier :

  supabase link --project-ref llpvwykkwbjzfudcghne
  supabase functions deploy admin-invite-user
  supabase functions deploy complete-collaborator-password

- Dans l'onglet « Collaborateurs », saisissez le nom, l'adresse e-mail, le
  rôle et le mot de passe provisoire. Au premier accès, le collaborateur doit
  le remplacer avant d'ouvrir son espace.

LANCEMENT
- Le navigateur charge index.html ; les modules JavaScript communiquent
  directement avec le projet Supabase configure.
- Pour tester le frontend, servez le dossier avec un serveur HTTP statique,
  par exemple : python -m http.server 5500
- Le service worker hors ligne fonctionne en HTTPS ou sur localhost.
- Ce serveur sert uniquement les fichiers du site. Les données en ligne
  restent dans Supabase ; le navigateur conserve un cache local et une file
  d'attente hors ligne pour les comptes déjà authentifiés.
- Pour la production, deployez le frontend sur un hebergeur de fichiers
  statiques et autorisez son domaine dans les parametres Auth de Supabase.

FICHIERS PRINCIPAUX
- index.html : interface publique et espace d'administration.
- app.js : site, authentification, boutique, carrousel et contenu public.
- management.js : opérations de boutique, comptes collaborateurs et actions
  d’historique auditées.
- supabase-client.js : client Supabase, requetes, authentification et stockage.
- supabase-config.js : URL du projet et cle publishable.
- supabase-schema.sql : schema, fonctions, politiques RLS et bucket d'images.
- images/ : images statiques du site.





echo "# Assoc-des-Tech-Professionnel" >> README.md
git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/obedikalume/Assoc-des-Tech-Professionnel.git
git push -u origin main


git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' | awk '/^blob/ {print $3/1048576 " Mo", $4}' | sort -nr | head -n 10






git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/obedikalume/ATP.git
git push -u origin main