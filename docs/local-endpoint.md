# The local endpoint: a program on this computer asks Ivaldi

For our own programs, on the computer Ivaldi runs on (step 2.12). Hosting it is step 8.4.

Start it with a key of your own: `IVALDI_BEDS_KEY=... node packages/server/src/beds.ts`. It listens on `127.0.0.1:5179` (`IVALDI_BEDS_PORT` changes the port). With no key set, everything on this page is off.

Every question is a `POST` with `content-type: application/json` (a charset may follow) and `authorization: Bearer <the key>`. Sizes are in inches.

| Address | Send | Get, with `"ok": true` |
| --- | --- | --- |
| `/api/design` | `{ "design": { ... } }`, a whole design as its file holds it | `check` and `cutlist`: what `ivaldi check --json` and `ivaldi cutlist --json` say (checks, weight, lines). `model`: the GLB of its shop files, in base64 |
| `/api/commands` | `{ "commands": [["set", "foot_h=26", "--by", "Name", "--why", "the reason"], ...] }`, with `"design"` unless the first is `new` | `design`: the design after the last one. `answers`: what each command said. And `check`, `cutlist` and `model` of it |
| `/api/shop-files` | `{ "design": { ... }, "drawn": "Name" }`, and if wanted `name`, `subtitle`, `date`, `saw`, as `ivaldi shop` takes them | `files`: each `{ "name", "base64" }`, the folder `ivaldi shop` writes. `notes`: what it says of them |

```sh
curl -s http://127.0.0.1:5179/api/commands -H "authorization: Bearer $IVALDI_BEDS_KEY" -H "content-type: application/json" \
  -d '{"commands":[["new","bed.picket@1","size=king","--customer","Client A","--job","Bed","--item","Bed King","--by","Name","--why","First"]]}'
```

- **It is the commands' own code.** The answers, rules and refusals are the commands' word for word, but in one place: where a command names the folder of the kept files on this computer, the answer says "the files folder of the library". No answer names a folder of this computer. The words of one instruction are those after `ivaldi`, without the file. [The guide](phase6/agent-guide.md) has them all.
- **Nothing is kept.** You keep the design you get back. Nothing is written to the library, the job record or anywhere else that stays on this computer.
- **All or nothing.** When one instruction is refused, none of them is given back, and `command` says which one it was.
- **A design that is not finished** still gets its checks and cut list, with `"model": null` and the reason in `no_model`.
- **Taken:** `new`, `set`, `override`, `plate`, `member`, `flange`, `step`, `size`, `sketch`, `extrude`, `revolve`, `hole`, `fillet`, `chamfer`, `shell`, `combine`, `bought`. **Not taken:** `open` and `record`, which write to the library and the job record, and those that read them, show money, or start a program.

## When it says no

`{ "ok": false, "refusal": "the reason, in words" }` and one of these:

| Status | Why |
| --- | --- |
| 400 | It cannot be read, or something in it is past a limit below |
| 401 | No key, or not ours |
| 403 | Not a program on this computer: another host name, two of them, or any web page, this computer's own too (an `origin`, `sec-fetch-site` or `sec-fetch-dest` header; Node's own `fetch` sends none of these) |
| 404, 405, 415 | No such address, not a `POST`, not JSON |
| 408 | It took over 5 s to arrive |
| 413 | Over 2 MB, as sent or as its length says, or it needs over 1 GB of memory to work out |
| 422 | The command refuses it, in its own words |
| 429 | Shop files are being made already, or 20 questions are waiting: try again |
| 500 | A fault of ours; the program's window says what |
| 503 | It took over 120 s, or Ivaldi is closing |

## Limits

A number is 10,000 at most, a list 5,000 entries, a text 2,000 letters, one question 100 commands.

Three questions are worked on at once, each on a thread of its own, away from the one that answers a customer, so a long one holds up nobody. Only one of the three may be shop files. A question whose asker leaves is stopped.

Every template in the list answers in under 0.25 s the first time it is asked, on the machine that limit was set on; on our shared server at its busiest a bed takes 0.05 to 0.1 s, the vanity wall and the 10 ft conference table 0.3 to 0.5 s. The first question after a start takes about 1 s more. Shop files take 15 to 30 s.
