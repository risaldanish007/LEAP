# CONTENT.md

How game content (quiz questions and coding problems) is stored, validated, and added. Content lives as files in the repo, not in an admin panel. Game rules are in `GAME_RULES.md`.

## General rules

- Content is loaded into server memory at startup. Restart the server to pick up changes.
- Content is **reviewed by a human** before it goes live. AI may draft, but must never be the final check.
- Never send answers, alias lists, or hidden tests to clients.
- IDs are permanent. Never reuse or renumber an ID. To retire an item, set `active: false`.
- Run `npm run validate:content` before every commit that touches content. It must pass.

## 1. CS Quiz questions

**File:** `server/content/quiz/questions.json` (an array of questions)

```json
{
  "id": "q-0042",
  "text": "What does RAM stand for?",
  "difficulty": "easy",
  "answers": ["random access memory", "ram"],
  "active": true
}
```

| Field | Rules |
|---|---|
| `id` | Unique, format `q-0001` and up |
| `text` | A clear question, ends with `?`, no answer hints inside it |
| `difficulty` | `easy`, `medium`, or `hard` (worth 1, 2, 3 points) |
| `answers` | At least one entry. All lowercase. Include common aliases, abbreviations, and spelled-out forms |
| `active` | `true` to use in matches |

### What makes a good question

- Common IT knowledge with one short, clear answer
- Answer is stable over time (avoid "latest version of X" or "current CEO of Y")
- No question with several equally valid answers unless all are in `answers`
- No trick wording, no trivia only experts would know in the easy tier
- Difficulty ramps by tier: easy = basics (RAM, CPU, HTML), medium = concepts (what does DNS do, what is an API), hard = deeper but still common (what is a race condition, what does ACID stand for)

### Answer matching

The server normalizes both the player's input and each alias before comparing: lowercase, trim, collapse repeated spaces, strip punctuation. So `answers` entries should already be written in that normalized form. Do not rely on fuzzy matching or typo tolerance unless the owner adds it later.

### Phase 1 target

About 40 reviewed questions: roughly 15 easy, 15 medium, 10 hard. The full bank of 100 to 150 comes later. A match can run up to 25 questions and never repeats one, so keep at least 10 active questions per tier.

## 2. Coding problems (Phase 4)

**Folder per problem:** `server/content/problems/<problem-id>/`

| File | Contents |
|---|---|
| `problem.json` | Metadata (see below) |
| `statement.md` | The problem text and visible examples. Written in our own words. |
| `starter.py`, `starter.js` | Starter code per supported language |
| `tests.json` | Test cases |
| `solution.py` | Reference solution, used only for verification. Never sent to clients. |

**`problem.json`**

```json
{
  "id": "two-sum",
  "title": "Two Sum",
  "difficulty": "easy",
  "timeLimitMs": 2000,
  "memoryLimitMb": 128,
  "languages": ["python", "javascript"],
  "active": false
}
```

**`tests.json`**

```json
[
  { "input": "4\n2 7 11 15\n9\n", "expected": "0 1", "visible": true },
  { "input": "3\n3 2 4\n6\n", "expected": "1 2", "visible": false }
]
```

### Rules

- **stdin/stdout problems only.** The program reads input and prints the answer. Do not use function-signature problems, because each language would need its own wrapper.
- Start with Python and JavaScript only.
- Write our own problems based on classic ideas (two sum, palindrome, valid parentheses, FizzBuzz-style). Do not copy text from LeetCode or any other site.
- Each problem has 5 to 10 tests, including edge cases (empty input, single element, large values within limits). Mark 1 or 2 as `visible` examples. The rest are hidden.
- Expected output must be exact. Define how whitespace and ordering are compared in `statement.md`, and prefer problems with a single unambiguous answer.
- `active` stays `false` until verification passes.

### Verification (required before `active: true`)

`npm run verify:problems` must, for each problem:

1. Run `solution.py` against every test through Judge0 and confirm it passes **all** of them.
2. Run a deliberately wrong solution and confirm it **fails** at least one test.
3. Confirm the visible examples in `statement.md` match the `visible` tests.

A problem with a failing check must never be set to `active: true`. A wrong test case ruins a match.

## 3. Commands

```
npm run validate:content    # checks quiz questions (and problem files once they exist)
npm run verify:problems     # runs reference solutions through Judge0 (Phase 4)
```

`validate:content` must fail on:

- Duplicate IDs or duplicate question text
- Empty `answers`, non-lowercase answers, or duplicate answers within one question
- Invalid `difficulty`
- Fewer than 10 active questions in any tier
- Missing files or invalid JSON in a problem folder

## 4. Adding content (workflow)

1. Ask Codex to draft items in the exact format above.
2. **Review each one yourself**: is the answer correct, common, and covered by its aliases?
3. Run `npm run validate:content` (and `npm run verify:problems` for coding problems).
4. Commit with a message like `content: add 20 medium quiz questions`.
5. Deploy.

## 5. Later (not now)

- Move quiz questions into a Supabase table so they can be edited without redeploying. The server would still load them into memory at startup.
- An admin page for managing questions, only after Phase 1 is deployed and stable.
