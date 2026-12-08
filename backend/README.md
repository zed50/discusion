# Backend setup

The API requires Node.js 18 or newer and the existing MySQL `discussion_platform` database.

## Permanent user blocking

Run `permanent-block-migration.sql` once against the database. The backend also creates the permanent restriction table on startup. Set `BLOCK_IDENTITY_SECRET` to a private, stable value; it is used to store blocked email identifiers as keyed hashes so the restriction can be checked without retaining the email address. Keep this value stable across deployments and backups.

JWT sign-out revocation uses the `users.token_version` column. Existing databases receive this column during backend startup; new database installs include it in the initial schema.

## Private messaging

Run `chat-migration.sql` once against the database to create the private-message table. It references the existing `users` table.

## Category-level questions

Run `category-topics-migration.sql` once to ensure every category has a parent topic. Category-level question links use these parent topics, so questions are not assigned to a person or subtopic by default.

## 20-group tenancy

For an existing installation, stop the API and take a verified database backup before applying `group-tenancy-migration.sql`. Run it against `discussion_platform` after the base schema has created `users`, `question`, and `answer`. The migration supports MySQL 8 and MariaDB 10.4+, creates/seeds the 20 available groups, adds group and profile columns, and creates the comment and notification tables. It is safe to rerun for its own columns, indexes, and group seeds.

The migration deliberately leaves historical users and questions unassigned (`group_id = NULL`); it does not guess which community owns legacy content. After migration, a Super Admin must review and assign each legacy user in Group Management. Assigning a legacy user also assigns that user's currently unassigned questions. Do not enable regular-user access to unassigned records.

New registrations require a selected group and remain pending until approval. Group membership is read from the database on every authenticated request; changing a client-supplied group ID cannot change a user's scope. Group Admin accounts must be assigned to one of the 20 available groups. The Super Admin may filter across groups.

New installations should use `database/init/discussion_platform.sql` instead of running this migration. The existing permanent-block and chat setup requirements above still apply as relevant. The migration is not run automatically during application startup; verify a database backup and migration result in each deployment environment before releasing the updated API.

Questions, answers, and comments create group-scoped notifications visible at `/notifications`. User-generated discussion text is not translated.

## AI question improvement

Set `OPENAI_API_KEY` in the backend process environment to enable the authenticated `POST /api/ai/improve-question` endpoint. The service uses an OpenAI-compatible Chat Completions API:

- `OPENAI_MODEL` (optional, defaults to `gpt-4o-mini`)
- `OPENAI_BASE_URL` (optional, defaults to `https://api.openai.com/v1`)

The user's draft is sent to that configured provider only when they explicitly request an improvement. Without a key, the endpoint returns a configuration error and the original draft remains available to edit and post.

Set `JWT_SECRET` to a private, stable value before deploying. The same secret signs login tokens and authenticates AI and chat requests.
