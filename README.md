# SprintDesk

A multi-tenant issue tracker: workspaces with roles, a drag-and-drop board, full-text search, comments and a history of every change.

**Stack:** Python, Django, Django REST Framework, PostgreSQL, TypeScript, React, TanStack Query, Docker, GitHub Actions

![Creating an issue, dragging it across the board, commenting and searching](docs/demo.gif)

*Creating an issue, dragging it across the board, commenting and searching. [Download the video in higher quality](docs/demo.mp4?raw=true).*

## Features

- Workspaces with four roles: owner, admin, member and read-only viewer
- Drag-and-drop board with assignees, priorities, due dates and filters
- Full-text search over titles and descriptions
- Comments and a history of every change
- A warning instead of a lost edit when two people save the same issue

## Screenshots

| | |
| --- | --- |
| **Board**<br>![Board](docs/board.jpg) | **Issue details**<br>![Issue details](docs/issue.jpg) |
| **Members and roles**<br>![Members and roles](docs/members.jpg) |  |

## Run it

```sh
docker compose up --build
```

Open <http://localhost:8180> and sign in with a demo account. API docs are at `/api/docs/`.

| Email | Role | Password |
| --- | --- | --- |
| `owner@demo.test` | Owner | `demo-pass-2026` |
| `dev@demo.test` | Member | `demo-pass-2026` |
| `viewer@demo.test` | Viewer (read only) | `demo-pass-2026` |

To see conflict handling, sign in as the owner and as the member in two browsers, open the same issue in both, and save one after the other.

## Design decisions

**Tenant isolation.** Every lookup starts from the signed-in user's membership ([`WorkspaceScopedView`](backend/tracker/views.py)), never from an unscoped query. Outsiders get 404 instead of 403, so they cannot find out which workspaces exist.

**Lost updates.** Each issue carries a version number. A save must name the version it was based on, and the API answers 409 if someone saved first. The form keeps what the user typed and lets them decide when to load the newer copy.

**Ordering cards.** Positions are integers with wide gaps, so moving a card normally updates one row. When a gap is used up, only that column is renumbered. Numbering and ordering take one lock per project, which keeps `SHOP-1, SHOP-2, ...` unique under concurrent writes.

**Search.** The search vector is a PostgreSQL generated column with a GIN index. The database keeps it current, so no signal or background job can forget to. Titles rank above descriptions.

**Sessions.** The access token lives ten minutes and only in memory. The refresh token is in an HttpOnly, SameSite=Strict cookie and works once. Because parallel refreshes would invalidate each other, the client shares one refresh per tab and uses a Web Lock across tabs.

**Optimistic UI.** A dropped card moves at once and returns to its old place if the server refuses.

## Tests

The backend suite runs against real PostgreSQL and includes threaded tests: eight simultaneous creates get eight distinct numbers, and of six simultaneous edits exactly one wins. It also covers tenant isolation, each role, token rotation and query counts.

## Known limits

- Boards refresh every 15 seconds; there are no WebSockets.
- Members must register before they can be added, because no email is sent.
- Sign-in throttling counts per API process. Several processes would need a shared cache.

## Working on the code

You need [uv](https://docs.astral.sh/uv/), Node 24 and a PostgreSQL server. The API reads `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`; the last three default to `sprintdesk`. The database user must be allowed to create databases for the tests.

```sh
cd backend
export DEBUG=1                      # PowerShell: $env:DEBUG = "1"
uv sync
uv run python manage.py migrate
uv run python manage.py seed_demo
uv run python manage.py runserver 8010
uv run pytest
```

```sh
cd frontend
npm ci
npm run dev                         # http://localhost:5181, proxies /api to port 8010
npm test
```

After changing a serializer or view, regenerate the contract: `uv run python manage.py spectacular --file schema.yml` in `backend`, then `npm run types` in `frontend`. CI fails if either file is stale, so the TypeScript client cannot drift from the API.
