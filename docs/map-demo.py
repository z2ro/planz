"""Creates a sample project that shows every card of the map. Standard library only.
Usage: PLANZ_API_URL=http://localhost:3000 python3 docs/map-demo.py
The personal API key of your user has to be in the environment as PLANZ_API_KEY."""
import json, os, urllib.request
from datetime import datetime, timedelta, timezone

URL, KEY = os.environ["PLANZ_API_URL"].rstrip("/") + "/mcp", os.environ["PLANZ_API_KEY"]

def tool(_tool, _key=KEY, **args):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": _tool, "arguments": args}}
    req = urllib.request.Request(URL, json.dumps(body).encode(), {
        "content-type": "application/json", "accept": "application/json, text/event-stream",
        "authorization": f"Bearer {_key}"})
    text = urllib.request.urlopen(req, timeout=60).read().decode()
    if not text.startswith("{"):
        text = [line[5:] for line in text.splitlines() if line.startswith("data:")][-1]
    reply = json.loads(text)
    result = reply.get("result")
    if not result or result.get("isError"):
        raise SystemExit(f"{_tool} failed: {json.dumps(reply)[:600]}")
    return result["structuredContent"]["data"]

me = tool("get_current_user")["user"]
tool("create_project", key="MAP", name="Map demo", preset="software")
project = tool("get_project", projectKey="MAP")
columns = {c["name"]: c["id"] for c in project["columns"]}
print("columns:", columns)
todo, doing = columns["Todo"], columns["In Progress"]

field = {}
for name, kind in [("Waiting on", "text"), ("Question", "text"), ("Sessions", "text"),
                   ("Paused", "boolean"), ("MRs", "text")]:
    field[name] = tool("create_custom_field", projectKey="MAP", name=name, fieldType=kind)["id"]

def issue(title, column, description, parent=None):
    extra = {"parentId": parent} if parent else {}
    return tool("create_issue", projectKey="MAP", title=title, columnId=column, description=description, **extra)["id"]

def put(issue_id, name, value):
    tool("set_issue_field_value", issueId=issue_id, fieldId=field[name], value=value)

front = issue("New checkout", doing,
              "Status (2026-01-05): 40%. Payment form under review.\n\nObjetivo: customers pay in one page.")
form = issue("Payment form", doing, "Status (2026-01-05): 50%. Card works, invoice is missing.", front)
email = issue("Receipt by email", todo, "Status (2026-01-05): 0%. Not started.", front)

proof = tool("create_checklist", issueId=form, title="Proof")["id"]
items = tool("create_checklist_items", checklistId=proof,
             items=[{"content": "Card payment passes the tests"}, {"content": "Invoice payment passes the tests"}])
tool("update_checklist_item", itemId=items[0]["id"], done=True)
tool("link_issues", issueId=form, targetIssueId=email, kind="blocks")

def utc(hours=0):
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")

put(front, "Sessions", f"main | idle | {utc()} | my-laptop | | | ")
put(email, "Sessions", f"later | {utc(2)} | read the test mailbox again")
put(form, "Sessions", f"implement | running | {utc()} | my-laptop | shop | feat/payment-form | ")
put(front, "Paused", False)

agent = tool("create_ai_agent", name="Demo agent", username="demo-agent", kind="external",
             projectIds=[project["project"]["id"]])
# The question goes in a comment of the agent. The two fields make the card on the map.
tool("add_comment", _key=agent["apiKey"], issueId=form,
     body=f"@{me['username']} Should an invoice be payable in 30 days?\n\nApproved = I use 30 days")
put(form, "Question", "Should an invoice be payable in 30 days?")
put(form, "Waiting on", me["username"])
print("Done. Open the project MAP and press 5.")
