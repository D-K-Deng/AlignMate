# AlignMate

AlignMate is a workspace for long-form human–AI collaboration. It combines a streaming chat interface with milestones, checkpoints, a branching MemoTree, and a Consultor for refining questions and intentions.

This repository contains the Next.js frontend, FastAPI backend, and a Docker Compose configuration that runs both applications with MongoDB. Bring your own API key and choose a model from an OpenAI-compatible Chat Completions provider.

## Quick start with Docker

Install Docker Desktop (Windows/macOS) or Docker Engine with the Compose plugin (Linux). Start Docker before running the commands below.

1. Clone this repository, or download and extract its ZIP:

   ```bash
   git clone https://github.com/D-K-Deng/AlignMate.git
   cd AlignMate
   ```

2. Copy `.env.example` to `.env`:

   ```bash
   # macOS / Linux
   cp .env.example .env
   ```

   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env
   ```

3. Open `.env` in a text editor and set these three values:

   ```dotenv
   API_URL=https://aihubmix.com/v1/chat/completions
   API_KEY=your-own-api-key
   MODEL_ID=deepseek-v3.2
   ```

   The endpoint and model above are an example for AIHubMix. To use another provider, replace **all three values** with its full Chat Completions URL, your key, and an available model ID. The endpoint must include `/chat/completions`; a base URL ending in `/v1` alone is not enough.

4. Build and start the project:

   ```bash
   docker compose up --build -d
   ```

5. Open **http://localhost:3000**. Choose a username and an optional PIN. A new username creates a local user profile on first login; use the same credentials to return to it. Create a conversation and start chatting.

The first build downloads dependencies and may take several minutes. Conversation data is stored in the `mongo-data` Docker volume and remains available after restarting the containers.

## API and model configuration

| Variable | Purpose |
| --- | --- |
| `API_URL` | Full OpenAI-compatible Chat Completions endpoint. |
| `API_KEY` | Your provider's API key. Used only by the backend. |
| `MODEL_ID` | Model used for the main conversation. |
| `AUX_MODEL_ID` | Optional model for milestones, checkpoint summaries, and Consultor. Leave blank to use `MODEL_ID`. It uses the same endpoint and key. |
| `MONGO_URI` | MongoDB connection string, including the database name. Compose sets this to its internal MongoDB service. |
| `API_PREFIX` | Backend route prefix; `/api` for the supplied setup. |
| `FRONTEND_API_BASE_URL` | Backend URL reachable by the browser. Defaults to `http://localhost:8000/api`. Embedded when the frontend is built. |

Select models by editing their IDs in `.env`; there is no fixed model list. The provider must support bearer-token authentication and the Chat Completions response format, including streamed text responses. Structural features also require a model that can follow instructions to return structured JSON. Provider-specific Responses, Anthropic Messages, and native Gemini endpoints are not interchangeable with Chat Completions endpoints.

After changing an API key, endpoint, or model:

```bash
docker compose up -d --force-recreate backend
```

After changing `FRONTEND_API_BASE_URL`, rebuild the frontend:

```bash
docker compose up -d --build frontend
```

## Using the workspace

- **Chat:** exchange messages with the selected model and receive streamed replies.
- **Milestones:** organize a conversation around goals and stages.
- **Checkpoints:** summarize progress and capture a point to revisit.
- **MemoTree:** navigate conversation branches and explore alternatives.
- **Consultor:** clarify an intention and turn it into a suggested expression.
- **Backup:** use the in-app backup controls to export or restore workspace data.

## Local development without Docker

Requirements: Python 3.11+, Node.js 22, pnpm, and a running MongoDB instance. Copy the root `.env.example` to `backend/.env`, enter your provider settings, and keep a database name in `MONGO_URI` (for example, `mongodb://localhost:27017/alignmate`).

Start the backend:

```bash
cd backend
python -m venv .venv
# macOS / Linux
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal, start the frontend:

```bash
cd frontend
# Copy .env.example to .env.local (PowerShell: Copy-Item .env.example .env.local)
cp .env.example .env.local
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. Interactive backend API documentation is available at http://localhost:8000/docs. Restart the backend after editing `backend/.env`; restart the frontend after editing `frontend/.env.local`.

## Project structure

```text
AlignMate/
├── frontend/          # Next.js, React, TypeScript, Tailwind, React Flow
├── backend/           # FastAPI, MongoDB, provider API calls
├── .env.example       # Provider, model, and connection settings
├── compose.yaml       # Frontend + backend + MongoDB
└── README.md
```

## Development checks

```bash
# From backend/, with its dependencies installed:
python -m unittest discover -s tests -v

# From frontend/:
pnpm typecheck
pnpm lint
pnpm build
```

Backend smoke tests use fake credentials and mocked external services; they do not make paid model requests.

## Useful commands

```bash
docker compose ps                       # View service status
docker compose logs -f backend          # Read backend logs
docker compose logs -f frontend         # Read frontend logs
docker compose down                     # Stop containers; retain conversation data
```

If the UI cannot reach the backend, check `docker compose ps`, confirm that `FRONTEND_API_BASE_URL` ends in `/api`, and rebuild the frontend after changing that URL. Provider authentication or model errors usually mean that the endpoint, API key, and model ID do not belong to the same provider account.

## Credentials and local use

Real `.env` files, dependencies, build output, and local data are excluded from Git. Example files contain no working credentials. Keep provider keys in the backend configuration; never put them in a `NEXT_PUBLIC_*` variable, frontend source, or a screenshot.

The supplied Compose setup binds the web app and backend to localhost and keeps MongoDB inside the Docker network. It is intended for local use. The existing username/PIN mechanism is a lightweight workspace login; internet-facing hosting needs an appropriate authentication and deployment setup.

## Repository layout

This repository already contains both the frontend and backend. The separate [AlignMate-Backend](https://github.com/D-K-Deng/AlignMate-Backend) repository is a backend deployment copy; it is not needed for the local setup described here.
