# Architecture et reprise de la V41

## Diagnostic de départ

L’export V41 provenait de Sites, avec Vinext, Cloudflare Workers, D1 et Drizzle. Le commit indiqué dans le guide d’export était `25421a8c5289910953540d7b6d688d109fdbc54a`. Il contenait du code source, sans copie des comptes, des clés ni des données de production.

| Observation dans la V41 | Conséquence pour la reconstruction |
| --- | --- |
| `app/page.tsx` initialisait `seed()` avant la réponse réseau. `app/model.ts` créait neuf boutiques et douze offres. | Le catalogue interroge l’API et distingue chargement, absence de résultats et panne. Les jeux d’essai sont confinés aux tests. |
| `app/chatgpt-auth.ts` utilisait l’identité de Sites. `app/customers.ts` permettait de simuler plusieurs profils pour un même propriétaire. | Les personnes se connectent avec des comptes distincts. Le serveur déduit l’organisation et les droits depuis la session. |
| `db/schema.ts` et `app/security-server.ts` géraient un document de marché chiffré par utilisateur, plafonné à 750 000 octets et 30 révisions. | Les données métier sont réparties dans dix tables PostgreSQL. Les sauvegardes et le chiffrement de la nouvelle base doivent être organisés séparément. |
| `app/contact.ts` refusait les nouvelles commandes internes. Réserver un brunch et écrire à l’organisateur étaient deux actions distinctes. | Priorité à la mise en relation gratuite. Aucun encaissement intégré. Un échange iConnect ne constitue jamais une réservation ou un justificatif bancaire. |
| `app/identity-server.ts` et `app/identity.ts` exigeaient une vérification téléphonique et des contrôles pour ouvrir un commerce. | Publication uniquement après examen indépendant. Dans ce premier périmètre, le contrôle SMS est attesté manuellement à partir d’une preuve externe. |
| `app/api/producer-notices/route.ts` réservait la lecture des annonces privées aux opérateurs. | Ce registre reste hors du catalogue et hors de cette première version. |

L’archive locale `archives/ivoire-shop-v41.zip` contient la V41 nettoyée et ses tests. Elle est exclue du dépôt et du paquet de livraison. L’export d’origine reste séparé. Les cinq fichiers retirés de l’export de travail étaient un PNG non référencé, deux exemples D1 et deux scripts pnpm. La métadonnée macOS a aussi été retirée. Les tests historiques passent sur la copie nettoyée. Aucune migration de données réelles n’a été exécutée.

## Organisation du code

Le backend est un monolithe modulaire. FastAPI valide les requêtes avec Pydantic puis injecte une session SQLAlchemy et l’identité dans les services. Les opérations de chaque domaine sont regroupées dans des classes qui portent leurs règles d’accès. Les migrations Alembic sont séparées du démarrage HTTP.

| Responsabilité | Implémentation |
| --- | --- |
| Inscription, connexion, révocation, expiration | `AuthService`, `Passwords`, `AuthLimits` dans `backend/app/auth.py` |
| Gestion des vitrines et filtrage public | `ShopService` et la route publique dans `backend/app/shops.py` |
| Contrôle de la soumission et journal de décision | `Reviews` dans `backend/app/review.py`, utilisé par la console et l’interface d’administration |
| Droits de plateforme et file des demandes | `backend/app/manage_admin.py` pour les rôles et `backend/app/admin.py` pour l’API |
| Conversations privées et pagination | `Messaging` dans `backend/app/messages.py` |
| Interface et communication HTTP | Next.js App Router, composants React, Tailwind CSS et shadcn/ui. Les clients TypeScript `IvoireApi` et `MessagesApi` centralisent les échanges. |

```mermaid
erDiagram
    USERS ||--o{ LOGIN_SESSIONS : possede
    USERS ||--o{ MEMBERSHIPS : rejoint
    ORGANIZATIONS ||--o{ MEMBERSHIPS : comprend
    ORGANIZATIONS ||--o{ SHOPS : gere
    SHOPS ||--o{ CORRECTION_REQUESTS : concerne
    USERS ||--o{ CORRECTION_REQUESTS : demande
    SHOPS ||--o{ APPROVALS : historique
    USERS ||--o{ APPROVALS : valide
    APPROVALS ||--o{ SUSPENSIONS : concerne
    USERS ||--o{ SUSPENSIONS : suspend
    USERS o|--o{ SUSPENSIONS : retablit
    SHOPS ||--o{ CONVERSATIONS : recoit
    USERS ||--o{ CONVERSATIONS : contacte
    CONVERSATIONS ||--o{ MESSAGES : contient
    USERS ||--o{ MESSAGES : redige
```

## Règles vérifiées

- Un compte possède une organisation personnelle et peut créer plusieurs vitrines. Les propriétaires accèdent aux écritures de leur organisation. Le rôle `member` ne donne aucun droit d’administration. L’isolation repose sur les requêtes serveur et les contraintes relationnelles. Aucune politique PostgreSQL RLS n’est encore configurée.
- Le rôle de plateforme `users.is_admin` est indépendant des organisations. Next.js contrôle la session pour `/admin`. FastAPI exige ce droit sur toutes les routes `/api/v1/admin` et déduit l’identité de l’opérateur de sa session. Les changements de rôle en console ferment les sessions du compte. Les administrateurs ne peuvent pas lire les conversations des autres utilisateurs.
- Seule la transition `draft → pending → published` ouvre la visibilité publique. Toute édition repasse par `draft`. L’opérateur valide un identifiant de soumission unique sous verrou. Un dossier modifié, déjà traité ou appartenant à son organisation est refusé.
- Le parcours de correction suit `pending → correction → draft → pending`. Chaque demande consigne le motif, le commerce, l’opérateur, la date et l’identifiant de la version dans `correction_requests`. Le motif est accessible au propriétaire et aux administrateurs pendant la correction. Il est exclu de l’annuaire. Une modification est nécessaire pour revenir au brouillon. Le renvoi crée un identifiant distinct.
- Une publication commerciale conserve dans `approvals` l’opérateur, la référence externe, l’heure, les contrôles et la version examinée. En développement, un aperçu marqué `shops.local_preview` dans la base locale reste explicitement non vérifié. Aucun formulaire ni point d’accès HTTP ne peut activer ce marqueur. Une modification retire l’aperçu et remet la vitrine en brouillon. L’API refuse de démarrer en production tant que la base contient un aperçu.
- Le cycle `published → suspended → published` conserve la soumission validée. Le serveur verrouille la vitrine et vérifie l’identifiant de la dernière suspension annoncé par le client. Un index unique partiel limite la publication à une suspension active. Chaque cycle conserve les motifs, les opérateurs et les dates. Le propriétaire voit uniquement le motif de suspension en cours. Le retour à la migration 0004 échoue si une vitrine reste suspendue.
- Un seul fil est créé par couple client et vitrine, même en cas de premiers messages concurrents. La lecture exige que l’utilisateur soit le client concerné ou le propriétaire du commerce. Après dépublication, seul le nom précédemment public reste exposé dans le fil.
- L’API utilise des cookies de session HttpOnly, SameSite=Lax, avec une validité de sept jours. En HTTPS, le cookie est Secure et porte le préfixe `__Host-`. Seule l’empreinte du jeton est conservée. Les mots de passe sont hachés avec Argon2id. Une mutation exige l’origine déclarée. La taille du corps est limitée à 32 Kio.
- Redis limite les inscriptions et connexions à dix essais cumulés par adresse sur dix minutes et à 300 par pair réseau sur une minute. Le pair peut être le proxy Next.js partagé. Les envois iConnect sont limités à 30 par minute et par auteur. Redis ne stocke ni mot de passe ni message.

## Avant une ouverture publique

1. Organiser la validation des adresses électroniques, la récupération des comptes, le second facteur et la révocation centralisée. Remplacer l’attestation locale des opérateurs par une identité d’administration contrôlée et auditable. Raccorder un fournisseur SMS avec consentement et formaliser les procédures de recours.
2. Déployer sur une origine HTTPS dédiée avec `APP_ENV=production`. Protéger les secrets, les communications internes et le stockage des messages. Les textes iConnect sont actuellement conservés en clair dans PostgreSQL. Le contrôle d’accès applicatif ne chiffre pas les messages.
3. Définir la rétention, l’effacement, le signalement et le blocage. Prévoir une sauvegarde chiffrée de toute la base et tester une restauration. Vérifier séparément les droits d’accès à la base et aux journaux.
4. Mesurer les temps de réponse et les erreurs, raccorder des alertes aux sondes de santé, tester la charge, contrôler les limites au niveau du proxy et réaliser une revue de sécurité. Vérifier les images Docker en CI avant de définir une procédure de déploiement et de retour arrière.
5. Préparer la reprise métier par domaine. Les courtières et marchés, la livraison, les annonces producteurs, les brunchs, les groupes, les offres, les relevés de prix et les notifications nécessitent encore leur propre modèle et leurs tests de permissions. Si un import est envisagé, inventorier et rapprocher les identités réelles avec autorisation. Écarter les profils de démonstration.
