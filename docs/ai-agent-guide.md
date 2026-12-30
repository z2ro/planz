# Guide for AI agents: run planz and use the map

You are an AI agent. Your job is to start **planz** for your user and to set up a project whose work
shows on the **map**. Go through the steps in order, and check each one before the next.

Ask your user before you:

- expose the instance to the internet,
- replace or stop an instance that already runs,
- delete anything.

planz is a modified version of [It's a Plan](https://github.com/croffasia/itsaplan), a self-hosted
issue tracker (AGPL-3.0). It adds the map: the board drawn as a graph, with goals, progress, proof,
open questions and agent sessions. The [README](../README.md) explains the map to people.

## 1. Get the code

You need Docker with Compose, git, `openssl`, and Python 3 for the sample.

```bash
git clone https://github.com/z2ro/planz.git
cd planz
docker ps -a --format '{{.Names}} {{.Status}} {{.Ports}}'
docker volume ls --format '{{.Name}}'
```

**Look at the last two outputs before you go on.**

If a container or a volume starts with `planz`, stop and ask your user: planz is already on this
machine, and this setup could take over that instance.

planz has the same Compose name as the original
project, `itsaplan`. If a container or a volume starts with `itsaplan`, even a stopped one, or port
3000 or 3001 is in use, follow [Beside another instance](#beside-another-instance) in step 2.

## 2. Configure

If `.env` already exists, stop and ask your user: an instance cannot read its data without the secrets
in that file.

```bash
set_env() { sed -i.bak "s|^$1=.*|$1=$2|" .env && rm .env.bak; }
if [ -e .env ]; then
  echo 'STOP: .env already exists. Ask your user.'
else
  (umask 077; cp .env.example .env)
  set_env POSTGRES_PASSWORD "$(openssl rand -hex 32)"
  set_env BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
  set_env APP_ENCRYPTION_KEY "$(openssl rand -hex 32)"
  set_env S3_ACCESS_KEY_ID planzstore
  set_env S3_SECRET_ACCESS_KEY "$(openssl rand -hex 32)"
  set_env API_URL http://localhost:3000
  set_env APP_URL http://localhost:3001
  echo 'VERSION=planz' >> .env
fi
```

- Never print or commit `.env`. Tell your user to keep a copy of it: without `APP_ENCRYPTION_KEY`,
  stored credentials cannot be read again.
- `VERSION=planz` names the images you build, so they do not mix with the published ones.
- The instance sends one anonymous report a day to the original project, see
  [TELEMETRY.md](../TELEMETRY.md). Ask your user, and add `TELEMETRY_DISABLED=1` to `.env` to turn it
  off.

### Beside another instance

Choose two free ports. `COMPOSE_PROJECT_NAME` keeps the containers and the data apart in every
`docker compose` command that you run in this folder:

```bash
set_env() { sed -i.bak "s|^$1=.*|$1=$2|" .env && rm .env.bak; }
echo 'COMPOSE_PROJECT_NAME=planz' >> .env
echo 'WEB_PORT=3011' >> .env
set_env API_PORT 3010
set_env API_URL http://localhost:3010
set_env APP_URL http://localhost:3011
docker compose config | head -1   # has to print: name: planz
```

If the last line prints another name, stop: the next step would change the other instance.

## 3. Start

```bash
docker compose up -d --build
docker compose ps -a
```

**Always use `--build`.** Without it, Docker does not build your checkout and can start an older image.
Do not use "Try it" of `bun run setup`: it does not build either.

It is ready when `api` and `web` are `healthy`. `migrate` and `minio-init` exit with 0, which is right.

Your user opens the `APP_URL` in Chrome or Firefox and registers. **The first account becomes the
administrator**, so this comes before anybody else can reach the page.

**From other machines:** serve planz over HTTPS with a reverse proxy, see
[Self-hosting](self-hosting.md). Over plain HTTP on an address other than `localhost`, the browser does
not keep the sign-in.

## 4. See the map with sample data

Your user creates a personal API key under **Account › API keys** and puts it in the environment as
`PLANZ_API_KEY`. The key does not belong in the chat. Your user starts you from the shell that has the
variable. Then run this, with your `API_URL` in place of `http://localhost:3000`:

```bash
PLANZ_API_URL=http://localhost:3000 python3 docs/map-demo.py
```

Your user opens the project **Map demo** and presses `5`. The map shows one front, two items, a proof,
an agenda entry, two sessions, a red "Blocks" arrow, and a question with **Approve** and **Reply**.
After Approve, the card says "Answered, waiting on the agent".

If it stops at `create_project`, a project with the key `MAP` already exists: do not delete it, ask your
user. If it stops later, ask your user to delete the project **Map demo** and the agent `demo-agent`,
and run it again.

## 5. Connect yourself

The MCP server is at `<API_URL>/mcp`. For Claude Code, in `.mcp.json`:

```json
{
  "mcpServers": {
    "planz": {
      "type": "http",
      "url": "http://localhost:3000/mcp?tools=catalog",
      "headers": { "Authorization": "Bearer ${PLANZ_API_KEY}" }
    }
  }
}
```

- Use your `API_URL` in `url`, for example `http://localhost:3010/mcp?tools=catalog`. Never write a key
  into `.mcp.json`.
- `?tools=catalog` lists 13 tools instead of more than 200. Find the others with `discover`.
- If a project does not show, a team owner or manager turns it on in the team settings, under **MCP**.
- For daily work, use the key of an **agent**, not the personal key. Your user creates the agent in the
  team settings, under **AI agents**, with the kind **External** and this project, and puts its key in
  the environment as `PLANZ_API_KEY`. Do not create it with `create_ai_agent`: the key would appear in
  the chat.
- **Questions work only from an agent.** The map ignores a question in a comment that a person's
  account wrote.
- For an agent that starts by itself when it is mentioned, read [Coding agent setup](runner.md).

## 6. Feed the map

The map has no data of its own. It reads normal issues, and custom fields that it finds **by name**, in
upper or lower case.

| On the map | Where it comes from |
| --- | --- |
| Front | An issue without a parent |
| Item | A subtask (`parentId`) |
| Percentage | The first line of the description: `Status (2026-01-05): 40%. What happened.` Without it, the ticked part of the checklist |
| Goal | A line `Objetivo: …` near the start of the description. Only this Portuguese word works |
| Proof | The checklists of the issue |
| Blocks arrow | A `blocks` link between two issues (`link_issues`) |
| Waiting card | Field `Waiting on` (text or select) with a name or username, and field `Question` (text) |
| Session and agenda | Field `Sessions` (text), one entry per line |
| Pause button | Field `Paused` (boolean), on a front |
| Merge requests | Field `MRs` (text), on a front. They show inside the issue |

Your user creates the fields in the project settings, or you do it with `create_custom_field` and the
personal key. The default role of an agent cannot create them.

The Portuguese names `Esperando`, `Pergunta`, `Sessões` and `Pausado` work too. Use one language per
project.

Times are in UTC. A line in another format is ignored without a message.

```text
Sessions:
main | running | 2026-01-05T09:00:00Z | laptop | shop | feat/form |
later | 2026-01-05T17:00:00Z | read the test mailbox again

MRs:
shop!12 | approved | 2026-01-05T09:30:00Z | https://git.example.com/shop/12
```

- **Session:** kind, state, since, machine, repository, branch, link. The kind is `main`, `implement`
  or `review`, and the state is `running`, `queued` or `idle`. These two, the time and the machine are
  required. Keep the `|` of an empty cell. Only links to `https://claude.ai/` are opened.
- **Agenda:** `later`, the time and the reason. The entry leaves the map when its time passes.

**The map only displays these fields.** Nothing in this repository fills `Sessions` or `MRs`, or stops
an agent while `Paused` is on. You, or a script of yours, has to do it. Leave these fields out at first.

### Ask your user something

1. Write a new comment on the issue, not a reply, **as the agent**. Mention the user (`@username`),
   ask one question, and end with one of these lines:
   - `Approved = <what you will do>` when a yes is enough. The user gets **Approve** and **Reply**.
   - `Answer on this card` when you need a text. The user gets **Reply**.
2. Set `Question` to the question in one short sentence, and `Waiting on` to the username.
3. The user answers on the map. The answer is a comment: `Approved`, or their text.
4. Read it, set both fields to `null`, and then do the work.

Do not skip step 1, and do not edit the comment after you post it: an edited question cannot be
approved. Never read silence as a yes.

### Rules that keep the map true

- One front for each goal, and one item for each result that can be checked.
- Write the proof of an item before the work starts, as facts somebody can see.
- Rewrite the status line at each change. Do not add a second one.
- Tick a proof only with evidence: a command and its output, a merge, a page you opened. Say in a
  comment which one.
- Fill `Waiting on` only when the work stops without that person.
- Move an issue to done only when its proof is complete.
- Keep secrets out of issues, comments and fields.

## 7. Update and back up

Make a backup before each update. This block stops when the backup fails:

```bash
(umask 077; mkdir -p ~/planz-backups &&
  docker compose exec -T postgres pg_dump -U itsaplan itsaplan \
    > ~/planz-backups/"$(date +%Y%m%d-%H%M%S)".sql) &&
  git pull && docker compose up -d --build
```

The backup holds everything your user wrote: keep it private and outside this folder, because `--build`
copies this folder into the images. It does not include `.env`, or the attachments, which are in the
`minio-data` volume.

**Never run `docker compose down -v` on an instance in use.** `-v` deletes the database and the
attachments.
