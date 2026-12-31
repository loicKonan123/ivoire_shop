# Développement et contrôles

## Préparer les outils

La reconstruction utilise Node.js 24, Python 3.13, PostgreSQL 17 et Redis 7.4. Les fichiers de verrouillage fixent les versions npm et les versions Python avec leurs empreintes. Les commandes ci-dessous se lancent depuis la racine du projet sur macOS ou Linux.

```sh
python3.13 -m venv .venv
. .venv/bin/activate
python -m pip install --require-hashes -r backend/requirements-dev.txt
npm --prefix frontend ci
```

Sans Docker, choisir un rôle PostgreSQL dédié qui possède ses bases applicatives et un serveur Redis avec authentification. Fournir les URL depuis l’environnement du terminal ou un gestionnaire de secrets. Les variables de Compose dans `.env` servent à Docker. Elles ne sont pas chargées par FastAPI.

| Variable | Valeur attendue |
| --- | --- |
| `APP_ENV` | `local` en développement. Par défaut, `production` exige une origine HTTPS. |
| `APP_ORIGIN` | `http://127.0.0.1:3000` sans barre finale hors Docker |
| `DATABASE_URL` | `postgresql+psycopg://<rôle>:<mot_de_passe>@<hôte>:<port>/<base>` |
| `REDIS_URL` | `redis://:<mot_de_passe>@<hôte>:<port>/0` |
| `API_INTERNAL_URL` | Origine interne de confiance de l’API. Utiliser la même valeur à la compilation et à l’exécution pour le proxy et le contrôle de session de `/admin`. Par défaut `http://127.0.0.1:8000`. |
| `IVOIRE_OPERATOR_EMAILS` | Liste d’adresses autorisées à approuver depuis la console serveur. Vide par défaut. |

Encoder les caractères réservés des identifiants dans les URL. Garder les secrets hors du frontend. Le navigateur utilise uniquement des chemins relatifs sous `/api/v1`.

## Lancer les deux processus en local

Dans le premier terminal, avec l’environnement virtuel actif et les URL de développement renseignées, lancer les migrations puis l’API.

```sh
export APP_ENV=local APP_ORIGIN=http://127.0.0.1:3000
cd backend
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

Dans le deuxième terminal, lancer `npm --prefix frontend run dev` puis ouvrir [le site local](http://127.0.0.1:3000). L’API reste accessible via le même hôte web.

| Chemin sous `/api/v1` | Usage |
| --- | --- |
| `GET /health/live`, `GET /health/ready` | Vie du processus et disponibilité des dépendances |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | Compte et session |
| `GET /admin/shops` | Administrateur uniquement. Compteurs et liste par `status` (`pending`, `correction`, `published` ou `suspended`), `offset` et `limit` |
| `POST /admin/shops/{submission_id}/request-changes` | Administrateur extérieur au commerce. Le champ `reason` est obligatoire et limité à 1 000 caractères. Réponse 204 ou 409 si la version a déjà été traitée. |
| `POST /admin/shops/{submission_id}/approve` | Administrateur extérieur au commerce. Reçoit une référence externe et la liste des cinq contrôles. Renvoie 204 après publication. |
| `POST /admin/shops/{submission_id}/suspend` | Retire de l’annuaire une version validée. Renseigner `reason` (1 à 1 000 caractères) et `last_suspension_id` fourni par la liste, y compris sa valeur initiale `null`. |
| `POST /admin/shops/{submission_id}/restore` | Rétablit la version suspendue. Fournir le motif interne `reason` et l’identifiant actif `last_suspension_id`. Une décision obsolète renvoie 409. |
| `GET /admin/shops/{submission_id}/suspensions` | Historique de la publication courante, réservé aux administrateurs extérieurs au commerce. Dix entrées par page, de la plus récente à la plus ancienne. Pour continuer, passer le dernier identifiant dans `before`. |
| `GET /shops` | Recherche publique par `q`, `city`, `category`, `offset` et `limit` |
| `GET /me/shops`, `POST /me/shops` | Consultation et création dans l’organisation du propriétaire |
| `PUT /me/shops/{id}`, `POST /me/shops/{id}/submit` | Modification et soumission |
| `POST /shops/{id}/messages` | Premier message ou poursuite du même échange |
| `GET /threads`, `GET /threads/{id}/messages`, `POST /threads/{id}/messages` | Boîte de réception, historique paginé par `before` et réponse |

## Reproduire la validation

Utiliser des bases séparées, exclusivement réservées aux tests. Les scénarios navigateur enregistrent des comptes et des dossiers de test. Arrêter le serveur web de développement avant Playwright.

**API.** Dans le premier terminal, définir `TEST_DATABASE_URL` pour une base telle que `ivoire_test` et `TEST_REDIS_URL` pour Redis `/1`. Lancer depuis la racine avec l’environnement virtuel actif.

```sh
(
  set -eu
  export APP_ENV=local APP_ORIGIN=http://127.0.0.1:3000
  export DATABASE_URL="$TEST_DATABASE_URL" REDIS_URL="$TEST_REDIS_URL"
  cd backend
  ruff check .
  ruff format --check .
  alembic upgrade head
  alembic check
  pytest -q
)
```

**Navigateur.** Définir `E2E_DATABASE_URL` pour une base vide au nom terminé par `_e2e_test` et `E2E_REDIS_URL` pour Redis `/2`. Le script suivant lance l’API en arrière-plan et l’arrête en fin de vérification. La commande de validation locale utilise le même environnement Python. Pour employer le navigateur Chrome déjà installé, définir `PLAYWRIGHT_CHANNEL=chrome` et omettre l’installation de Chromium.

```sh
(
  set -eu
  export APP_ENV=local APP_ORIGIN=http://127.0.0.1:3000
  export API_INTERNAL_URL=http://127.0.0.1:8000
  export DATABASE_URL="$E2E_DATABASE_URL" REDIS_URL="$E2E_REDIS_URL"
  cd frontend
  npm run check
  npm run build
  npx --no-install playwright install chromium
  cd ../backend
  alembic upgrade head
  uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers &
  api_pid=$!
  trap 'kill "$api_pid" 2>/dev/null || true' EXIT
  curl -fsS --retry 15 --retry-delay 1 --retry-connrefused "$API_INTERNAL_URL/api/v1/health/ready"
  npm --prefix ../frontend run test:e2e
)
```

Pendant les tests, Playwright pilote l’application compilée. Le scénario d’administration vérifie la redirection d’un compte ordinaire, la reconnexion après promotion, la demande de correction, le renvoi, la publication, la suspension et la remise en ligne depuis le site. Le scénario iConnect publie une vitrine temporaire via la commande opérateur après les essais sur annuaire vide. Il vérifie également deux premiers envois concurrents et le passage du fil en lecture seule.

Pour modifier les dépendances Python, mettre à jour les fichiers `.in` puis, dans `backend/`, exécuter `uv pip compile --universal --python-version 3.13 --generate-hashes --no-header requirements.in -o requirements.txt` et la commande équivalente pour `requirements-dev.in`. Pour modifier un modèle, créer une révision avec `alembic revision --autogenerate -m "description"`, relire le SQL puis vérifier sur une base de test. Le formatage utilise `ruff format .` dans le backend et `npm run format` dans le frontend.
