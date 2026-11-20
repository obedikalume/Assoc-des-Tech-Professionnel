ATP BATIMENT - site et application de gestion avec Supabase

FONCTIONNALITES
- Site public : accueil, services, galerie, actualites, catalogue et WhatsApp.
- Carrousel d’accueil automatique ; l’admin peut remplacer chaque diapositive
  et modifier sa description depuis Supabase.
- L’admin peut publier des services avec un nom, une description et une image,
  puis modifier ces informations depuis l’espace d’administration.
- La galerie réunit les images de réalisations et permet de les réutiliser dans
  les actualités, qui sont archivées automatiquement après 24 heures par une
  tâche planifiée Supabase (vérification chaque minute).
- La boutique et la gestion interne disposent de vues de travail dédiées.
- Première visite : formulaire intégré (sans alerte JavaScript) pour le nom et
  le téléphone ; les contacts sont conservés dans Supabase et visibles dans
  l’onglet « Visiteurs » réservé à l’administrateur.
- Connexion du personnel avec Supabase Auth et profils de role dans app_records.
- Gestion des clients, services, personnel, fournisseurs, demandes et devis.
- Devis convertibles en chantiers ; suivi des taches, equipes et echeances.
- Catalogue, seuils d'alerte, achats et receptions de stock tracees.
- Ventes multi-articles, factures, paiements, depenses et rapports.

CONFIGURATION SUPABASE
1. Creez un projet Supabase.
2. Executez supabase-schema.sql dans le SQL Editor avec le role postgres.
   Le script cree la table app_records, les fonctions/RLS et le bucket
   public atp-public, ainsi que l’inscription des visiteurs avec lecture
   limitée aux administrateurs.
   Si app_records existe déjà, relancez ce script pour appliquer les droits du
   carrousel, retirer les anciens champs tarifaires des services et activer
   l’archivage planifié des actualités.
3. Renseignez l'URL du projet et la cle publishable dans supabase-config.js.
   La cle publishable peut etre utilisee dans le navigateur ; ne mettez jamais
   une cle service_role ou un mot de passe dans ce fichier.
4. Dans Supabase Dashboard > Authentication > Sign In / Providers, activez
   Email et mot de passe.
5. Dans Authentication > Users, cliquez sur Add user, saisissez l'adresse
   e-mail et un mot de passe initial, puis confirmez la creation de l'utilisateur.
   Copiez son UUID dans la liste des utilisateurs.
6. Dans SQL Editor, creez le profil avec l'adresse exacte du meme compte Auth.
   La requete retrouve son UUID automatiquement. Gardez 'userProfiles' tel quel :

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

   Ne partagez pas le mot de passe initial. Apres la premiere connexion, utilisez
   « Réinitialiser mon mot de passe » dans l'ecran de connexion pour le changer.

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
- L'application n'utilise pas de base locale pour remplacer Supabase.
- Les permissions sont appliquees par les politiques RLS du schema SQL.
- Le formulaire public peut uniquement transmettre un nom et un numéro ; la
  lecture des coordonnées des visiteurs requiert un compte admin actif.
- Les comptes du personnel sont crees depuis le module « Utilisateurs et rôles » :
  une invitation Supabase est envoyee et un profil actif avec son role est
  cree apres validation serveur du role admin.
- Les roles disponibles sont admin, manager, commercial, site_manager,
  storekeeper et accountant.
- Les valeurs d'exemple du catalogue ne constituent pas un stock reel.
- Les devises USD et CDF sont disponibles.

INVITATIONS DU PERSONNEL
- Les invitations passent par la fonction Supabase
  supabase/functions/admin-invite-user. Elle verifie la session et le profil
  admin avant d'utiliser la cle privilegiee côté serveur.
- Le secret SUPABASE_SERVICE_ROLE_KEY doit exister dans les secrets Edge
  Functions du projet. Supabase le fournit normalement aux Edge Functions ;
  s'il manque, ajoutez-le depuis le tableau de bord Supabase > Edge Function
  Secrets, en utilisant la cle service_role depuis les parametres API du projet.
  Ne le communiquez pas et ne l'inscrivez jamais dans le code du site.
  N'utilisez pas la cle publishable a sa place.
- Configurez APP_SITE_URL dans les secrets avec l'adresse réelle du site
  (par exemple https://votre-domaine.example). Pour le test local :
  http://127.0.0.1:5500
- Dans Authentication > URL Configuration, autorisez l'URL de retour du site
  (en local : http://127.0.0.1:5500/** ; en production, votre domaine HTTPS).
- Avec Supabase CLI installé, depuis ce dossier :

  supabase link --project-ref llpvwykkwbjzfudcghne
  supabase secrets set APP_SITE_URL=http://127.0.0.1:5500
  supabase functions deploy admin-invite-user

- En production, remplacez APP_SITE_URL par le domaine HTTPS deploye avant
  d'envoyer des invitations. Dans « Utilisateurs et rôles », saisissez le nom,
  l'e-mail, le rôle et, si nécessaire, la fiche employé. La personne reçoit
  un lien Supabase par e-mail pour definir son propre mot de passe.
- L'envoi ne fonctionnera que si l'envoi d'e-mails Supabase est opérationnel
  et si le domaine de redirection est autorise dans Authentication.

LANCEMENT
- Le navigateur charge index.html ; les modules JavaScript communiquent
  directement avec le projet Supabase configure.
- Pour tester le frontend, servez le dossier avec un serveur HTTP statique,
  par exemple : python -m http.server 5500
- Ce serveur sert uniquement les fichiers du site. Il ne stocke aucune donnee
  applicative ; les donnees et images restent dans Supabase.
- Pour la production, deployez le frontend sur un hebergeur de fichiers
  statiques et autorisez son domaine dans les parametres Auth de Supabase.

FICHIERS PRINCIPAUX
- index.html : interface publique et espace d'administration.
- app.js : site, authentification, boutique, carrousel et contenu public.
- management.js : gestion interne, transactions et rapports.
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
