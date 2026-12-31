# Ivoire Shop

Ivoire Shop permet de trouver un commerce ivoirien et de lui écrire. Un propriétaire crée sa vitrine, la soumet à un opérateur et reçoit les messages des clients après publication. L’annuaire est vide au premier démarrage. Les photos illustrent les catégories.

[Voir l’accueil sur ordinateur](docs/apercus/ordinateur.png) · [Voir la version mobile](docs/apercus/mobile.png) · [Comprendre l’architecture et la reprise de la V41](docs/architecture.md)

## Démarrage sur un poste de développement

Le parcours Docker utilise Docker Compose 2.23.1 ou plus récent, un terminal compatible avec `sh` et OpenSSL. Depuis la racine, créer les trois secrets de développement une seule fois. La commande refuse de remplacer un fichier existant.

```sh
(
  set -euC
  umask 077
  for name in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD
  do
    value=$(openssl rand -hex 32)
    printf '%s=%s\n' "$name" "$value"
  done > .env
)
docker compose up --build --wait
```

Ouvrir [Ivoire Shop sur localhost](http://localhost:3000). Conserver exactement ce nom d’hôte, car l’API vérifie l’origine des écritures. Seul le serveur web est exposé sur la boucle locale. Le service `migrate` applique les révisions Alembic avant le démarrage de l’API.

- `docker compose ps` affiche l’état des services.
- `curl -fsS http://localhost:3000/api/v1/health/ready` vérifie les migrations PostgreSQL et Redis.
- `docker compose logs --tail 100 api web` aide à diagnostiquer un démarrage incomplet.
- `docker compose down` arrête les conteneurs en conservant les volumes.

Conserver le fichier `.env` local. Les identifiants PostgreSQL sont créés à la première initialisation du volume. Modifier le fichier seul ne change pas les mots de passe déjà enregistrés.

Pour travailler sans conteneurs, suivre le [guide de développement et de test](docs/developpement.md).

## Administrer le site

Une fois connecté, un administrateur accède à `/admin` par **Administration** dans l’en-tête ou dans **Mon espace**. Il peut consulter les compteurs, examiner les demandes et retrouver les vitrines publiées. Un visiteur est invité à se connecter. Un compte ordinaire revient à son espace.

L’inscription crée toujours un compte sans privilèges. Pour attribuer les droits, vérifier l’identité du titulaire et récupérer son identifiant UUID dans la table `users`. Définir `USER_ID` avec cet identifiant, puis lancer depuis le serveur la commande correspondant à l’action voulue. Chaque changement invalide les sessions du titulaire.

```sh
# Accorder le rôle
docker compose exec api python -m app.manage_admin grant "$USER_ID"

# Retirer le rôle
docker compose exec api python -m app.manage_admin revoke "$USER_ID"
```

Hors Docker, lancer la partie commençant par `python` depuis `backend`, dans l’environnement de l’API. La liste `IVOIRE_OPERATOR_EMAILS` concerne uniquement la commande de validation en console. Elle ne donne aucun accès à l’interface.

## Publier une première vitrine

1. Choisir **Ouvrir une vitrine** et créer un compte avec un mot de passe de 12 à 128 caractères.
2. Dans **Mon espace**, enregistrer le brouillon puis sélectionner **Envoyer pour validation**. Le propriétaire peut le consulter. L’annuaire public ne le montre pas encore.
3. Un administrateur extérieur à l’organisation ouvre **Administration**, puis **En attente** et **Examiner la demande**. Il vérifie les justificatifs externes de cette version, coche les contrôles effectués et saisit la référence unique du dossier avant de choisir **Valider et publier**. Ne pas inclure de données personnelles dans la référence.

### Demander des corrections

Depuis **Administration → En attente**, choisir **Examiner la demande**, puis **Demander des corrections**. Décrire les modifications nécessaires et cliquer sur **Envoyer la demande**. Le dossier passe dans **À corriger**. Le motif est communiqué dans le site, sans courriel ni SMS.

Le propriétaire retrouve le motif dans **Mon espace**. Il choisit **Corriger la vitrine**, modifie sa fiche, puis clique sur **Enregistrer les corrections**. La fiche revient au brouillon et quitte la liste **À corriger**. Le propriétaire peut alors choisir **Envoyer pour validation**. Une nouvelle demande est créée.

### Suspendre et rétablir une publication

Un administrateur extérieur au commerce choisit **Administration → Publiées → Suspendre la vitrine**. Il renseigne le motif qui sera visible par le propriétaire dans **Mon espace**, puis confirme. La fiche disparaît de l’annuaire. Son contenu reste intact et verrouillé. Les conversations iConnect restent lisibles par leurs participants.

Pour rétablir la même version validée, ouvrir **Suspendues → Remettre en ligne**, indiquer le motif interne et confirmer. La fiche redevient visible et les participants peuvent reprendre les échanges. **Historique des suspensions** affiche les motifs, les noms des administrateurs et les dates de la version concernée, à l’heure d’Abidjan. Les aperçus locaux sont exclus de ces actions.

### Validation depuis la console serveur

Un opérateur disposant d’un accès au serveur peut aussi consulter les demandes avec la commande suivante.

```sh
docker compose exec api python -m app.review pending
```

La validation est manuelle. L’opérateur doit disposer des preuves externes pour le SMS, l’identité du responsable, l’activité, l’adresse et le titulaire du moyen de règlement. L’application n’envoie aucun SMS. Chaque option atteste un contrôle effectué. Ne pas valider en l’absence d’une preuve.

L’administrateur définit la liste autorisée `IVOIRE_OPERATOR_EMAILS` dans son environnement de confiance, avec des adresses séparées par des virgules. Définir également `SUBMISSION_ID` avec la référence de soumission affichée, `OPERATOR_EMAIL` avec le compte de l’opérateur et `REVIEW_REFERENCE` avec la référence unique du dossier externe. Utiliser une référence sans données personnelles.

```sh
docker compose exec -e IVOIRE_OPERATOR_EMAILS="$IVOIRE_OPERATOR_EMAILS" api \
  python -m app.review approve "$SUBMISSION_ID" \
  --operator "$OPERATOR_EMAIL" --reference "$REVIEW_REFERENCE" \
  --verify-sms --verify-identity --verify-business --verify-location --verify-payout
```

Après validation, un autre compte peut rechercher la vitrine et sélectionner **Écrire sur iConnect**. Le nom du client est communiqué au commerce. Les conversations s’actualisent manuellement. Une modification de la vitrine la retire de l’annuaire et replace son dossier en brouillon. Les échanges précédents restent consultables en lecture seule jusqu’à la prochaine publication.

## État de la livraison

Le projet est conçu pour le développement et les essais contrôlés. La configuration Compose fournie utilise HTTP en local. Les tâches GitHub Actions vérifient le code, les migrations, les parcours sur navigateur et le démarrage des conteneurs. Elles ne publient rien sur un serveur externe.

Le [plan de préparation à la production](docs/architecture.md#avant-une-ouverture-publique) précise les travaux restants. Aucune commande ni collecte de paiement n’est intégrée.
