<div align="center">

# planz

**See all your work, and the work of your AI agents, on one map.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/map-dark.png" />
  <img src="assets/screenshots/map-light.png" alt="The map: a front, its items, the proof of each item, a question that waits on you, and an item that blocks another" width="100%" />
</picture>

</div>

planz is a modified version of [It's a Plan](https://github.com/croffasia/itsaplan), an open source
issue tracker you run on your own server. It adds a **map** that answers four questions without
opening an issue:

- What is each line of work for, and how far is it?
- What is proven, and what is missing?
- What blocks what?
- What waits on me?

The rest of the tracker works as in the original: boards, timelines, docs, AI agents, the API and
the MCP server. This is not an official release of It's a Plan. See
[what this version adds](#what-this-version-adds).

## Contents

- [Run it](#run-it)
- [How the flow works](#how-the-flow-works)
- [Set up a project](#set-up-a-project)
- [Create your first front](#create-your-first-front)
- [Read the map](#read-the-map)
- [Answer from the map](#answer-from-the-map)
- [Let an agent ask you](#let-an-agent-ask-you)
- [Optional: sessions and agenda](#optional-sessions-and-agenda)
- [Reference](#reference)

## Run it

You need [Docker](https://docs.docker.com/get-docker/) and [Bun](https://bun.sh) 1.3 or newer.

```bash
git clone https://github.com/z2ro/planz.git
cd planz
bun install
bun run setup                  # choose "Generate env" and accept the defaults
docker compose up -d --build   # builds planz from this checkout
```

Open <http://localhost:3001> in Chrome or Firefox. Safari does not keep the sign-in on
`http://localhost`. The first account you register is the admin.

Ports 3000 and 3001 have to be free. For other ports, change `API_PORT` together with `API_URL`, and
`WEB_PORT` together with `APP_URL`, in `.env`.

> [!IMPORTANT]
> Keep `--build`, and do not choose "Try it" in the setup. Otherwise Docker downloads the images of
> the original project, which do not have the map.
>
> planz has the same Docker Compose name and image names as the original. On a machine that already
> runs It's a Plan it takes over that instance and its data. To keep the two apart, do all three
> before the first start: set `VERSION=planz` in `.env`, use other ports, and add `-p planz` after
> each `docker compose`.

To update, run `git pull` and then `docker compose up -d --build`. The update notice inside the app is
about the original project, not about planz.

For a server with a domain, read [Self-hosting](docs/self-hosting.md), but clone this repository and
start it with `docker compose up -d --build`. The commands on that page clone and run the original
project. To change the code, read [Local development](docs/development.md).

An instance sends one anonymous report a day to the original project. [TELEMETRY.md](TELEMETRY.md)
lists what is in it and how to turn it off.

## How the flow works

| Word | What it is | How you make it |
| --- | --- | --- |
| **Front** | One line of work with a result, such as "Card payments" | An issue without a parent |
| **Item** | A step of a front | A subtask |
| **Proof** | What has to be true for an item to be done | A checklist on the item |
| **Waiting** | Who the item needs, and for what | Two custom fields |
| **Blocks** | An item that has to come first | A "blocks" link between two issues |

The work goes in a loop:

1. **Plan.** Create the front, its items, and the proof of each item before the work starts.
2. **Work.** A person or an agent takes an item that nothing blocks.
3. **Prove.** Tick a proof entry only when it was seen to be true, and say where in a comment.
4. **Ask.** When a decision is needed, set the two waiting fields. The card lights up on the map of
   that person.
5. **Answer.** The person answers from the map, and the work goes on.
6. **Close.** Move the item to done. Closed items fold away.

## Set up a project

Create these custom fields in the settings of the project. The map finds them by name, in upper or
lower case.

| Field | Type | What it holds |
| --- | --- | --- |
| `Waiting on` | Text or select | The name or username of the person the issue waits on |
| `Question` | Text | The question, in one short sentence |

The Portuguese names `Esperando` and `Pergunta` work too. Use one language per project.

Then open the project board and press `5`, or choose **Map** in the display settings.

## Create your first front

**1. Create the front.** Create an issue without a parent, with this description:

```text
Status (30 Dec): 45%. The form works, the receipt is next.

Objetivo: a customer can pay by card and gets a receipt.
```

- The first line starts with `Status (<any date>):`. The map shows its first percentage.
- The line that starts with `Objetivo:` is the goal. The map reads this word in Portuguese only, and
  shows it as "Goal" in your language.

**2. Add the items.** Create a subtask for each step, with the same two lines. One item should be
one result that you can check.

**3. Add the proof.** Put a checklist on each item. Write each entry as a fact somebody can see:

| Write | Not |
| --- | --- |
| A refused card shows why | Handle errors |
| The email arrives with the amount and the date | Email done |

**4. Draw the order.** When an item has to wait for another, link the two with **blocks**.

## Read the map

| On the map | What it means |
| --- | --- |
| Percentage on a card | The one of the `Status` line. Without that line, the part of the proof that is ticked |
| `n% declared · m% proven` | The `Status` line and the checklist disagree. One of them is out of date |
| **Proof** card | Up to three entries that are done and three that are missing |
| **Waiting on you** card | The issue needs you. It has a strong border |
| **Waiting on …** card | The issue needs somebody else |
| **Blocks** arrow | The first issue has to be done before the second |

- The **Front** menu hides the fronts you do not follow. The choice is kept in your browser.
- Closed items and closed fronts are hidden. Each has a button that shows them.
- The map works on a board of one project and on a board of several projects.
- Nobody places the cards. The map computes their places from the issues.

## Answer from the map

<img src="assets/screenshots/map-answer.png" alt="The answer dialog, with the question of the agent, a text box, what approving means, and the buttons Reply and Approve" width="560" />

A **Waiting on you** card has up to two buttons:

- **Reply** sends your text as a comment.
- **Approve** opens the whole question and says what you approve. It works only when the question
  is a comment that ends with an `Approved = …` line and was not edited.

If the question changed while you were reading, nothing is sent and the dialog shows the new one.
After you answer, the card says **Answered, waiting on the agent** until the agent goes on.

## Let an agent ask you

Any [AI agent of the project](docs/runner.md) can use this flow. Give it this text as part of its
instructions, with your username in place of `ada`:

```text
When you need a decision, do these three things on the issue:

1. Write a comment that mentions @ada, asks one question, and ends with one of these lines:
   Approved = <what you will do after a yes>
   Answer on this card
2. Set the field "Waiting on" to ada.
3. Set the field "Question" to the same question, in one short sentence.

Do not edit the comment after you post it. Ask one question per issue. When the answer
arrives, clear both fields and go on.
Never read silence as a yes.
```

What the last line of the comment does:

| Last line | In the dialog |
| --- | --- |
| `Approved = <meaning>` | **Approve** and **Reply** |
| `Answer on this card` | **Reply** only |
| `Answer in the conversation` | No answer here. It says to answer in the conversation with the agent |

The Portuguese lines are `Aprovado = …`, `Responda neste card` and `Responda na conversa`. The
approval is sent as the comment `Approved` or `Aprovado`, the word the agent used.

Your answer starts the agent while its "React to mentions" setting is on, which is the default.

## Optional: sessions and agenda

The map can also show coding sessions and planned times. planz only displays them: a script of yours
writes the lines. Create the fields you want and leave out the others.

| Field | Type | What you see |
| --- | --- | --- |
| `Sessions` | Text | Session cards, agenda entries, and the **Sessions** page |
| `MRs` | Text | The merge requests of a front, in its issue |
| `Paused` | Checkbox | A **Pause** button on a front. Your script obeys the value |
| `Open session` | Checkbox | A **Create main session** button on a front. Your script opens it and clears the value |

When a project has both `Paused` and `Open session`, the **Pause** button is hidden until a main
session is open. A paused front always shows **Resume**.

Write one entry per line, through the API or the MCP server: the text field in the interface has one
line only. Times are in UTC. A line in another format is ignored.

```text
Sessions:
main | running | 2026-01-05T09:00:00Z | laptop | shop | feat/form | https://claude.ai/code/example
later | 2026-01-05T17:00:00Z | read the test mailbox again

MRs:
shop!12 | approved | 2026-01-05T09:30:00Z | https://git.example.com/shop/12
```

- **Session:** kind, state, since, machine, repository, branch, link. The kind is `main`, `implement`
  or `review`. The state is `running`, `queued` or `idle`. The kind, the state, the time and
  the machine are required. The repository, the branch and the link may be empty, but keep their `|`. Only links to `https://claude.ai/` are opened.
- **Agenda:** the word `later`, the time and the reason. The entry leaves the map when its time
  passes. A schedule of the project shows there too when its name has the key of the issue.

planz can also show the conversation of a session. This needs a key as an eighth cell of the session
line, files that your script writes, and `SESSION_TALK_DIR` set on the `web` service with that folder
mounted. `docker-compose.yml` does neither. See [`apps/web/.env.example`](apps/web/.env.example),
and [`sessionTalk.ts`](apps/web/src/utils/sessionTalk.ts) for the form of the files.

> [!WARNING]
> Whoever may read an issue may read these fields and conversations. Keep secrets out of them. A
> public link with full details also sends the raw fields.

## Reference

### What this version adds

- The map layout, with goals, percentages, proofs, waits, blocks and a filter of fronts
- Answers to the questions of agents from the map
- The sessions, the agenda and the merge requests of a front, and a page for all sessions
- Telegram messages that say whether an agent asks something, and the main sentence of a daily
  summary

The [commits](https://github.com/z2ro/planz/commits/main) have the full list of changes and their
dates.

### Documentation of the tracker

These pages come from the original project. Commands that download ready images give you the original
version, without the map.

- [Self-hosting](docs/self-hosting.md)
- [Local development](docs/development.md)
- [Coding agents with the runner](docs/runner.md)
- [Agent endpoint](docs/agent-endpoint.md)
- Import from [Linear](docs/importing-from-linear.md), [Trello](docs/importing-from-trello.md) and
  [Plane](docs/importing-from-plane.md)

### Credits and license

It's a Plan is made by Andrii Poluosmak and
[its contributors](https://github.com/croffasia/itsaplan/graphs/contributors). If you like the
tracker, [give the original project a star](https://github.com/croffasia/itsaplan). It also has a
hosted version and paid plans at [itsaplan.dev](https://itsaplan.dev). Please do not report problems
with the map to them: it is not part of their project.

Copyright © 2026 Andrii Poluosmak. Changes in this version © 2026 z2ro.

[AGPL-3.0](LICENSE), except `packages/runner`, which is [Apache-2.0](packages/runner/LICENSE). If you
run a changed version for others over a network, section 13 of the AGPL requires you to offer them
its source code.
