# Decision records and discussions

A decision later work on this code must keep can be proposed for the person to keep in the repository. Most changes need none; a record every few PRs at most is normal.

```json
"decisions": [
  {
    "id": "k1",
    "choice": "정확히 5만 원인 주문도 무료 배송이다",
    "question": "무료 배송 기준에 5만 원을 포함하는가",
    "scope": ["src/shipping.mjs"],
    "anchors": [
      { "file": "src/shipping.mjs", "symbol": "isFreeShipping" },
      { "file": "test/shipping.test.mjs", "test": "50000 ships free", "plain": "5만 원 주문은 배송비가 0원이다" }
    ],
    "replaces": "d-…"
  }
]
```

- `choice`: the decision in one line; `question`: the choice that was open.
- `anchors` say where the code holds the choice now: a `symbol` in a file, and at least one `test` that locks it, named as the probe run's test results name it and passing on head. So a proposal needs a probe run with `tests`. If no test locks the choice yet, write that test first.
- Every `test` anchor carries `plain`: what the test asserts, in plain words. The screen shows only how many tests lock the decision, never their paths.
- `scope`: code globs whose changes must respect the decision. Never Markdown.
- `replaces`: an existing decision record (`d-…`, schema 2) this choice replaces; it is removed in the same PR.
- `sources`?: where the choice was stated, as for steps.
- To propose removing a `possibly-stale` record (see `recall-context`), add `"retires": [{ "id": "d-…", "reason": "<why it no longer holds>" }]`.
- Records written before 0.4 (schema 1 decisions, axioms) cannot be replaced or retired this way.

The person keeps or drops each proposal, and only when every step is understood.

A decision settled in a PR review or issue discussion, with no trace in code, tests or commits, can be offered as a top-level `discussions` entry:

```json
"discussions": [
  {
    "id": "x1",
    "url": "https://github.com/<owner>/<repo>/pull/42#discussion_r123",
    "quote": "<exact sentence from that comment>",
    "choice": "<the decision in one line>",
    "scope": ["src/cart/**"],
    "anchors": [{ "file": "test/cart.test.mjs", "test": "small orders pay full price", "plain": "5개 구매는 정가로 결제된다" }]
  }
]
```

- Only a decision the discussion actually settled, quoted from a human comment. Never your own inference, and never a bare agreement to a proposal.
- `url`: a comment (`#issuecomment-…`, `#discussion_r…`, `#pullrequestreview-…`, GitLab `#note_…`) or the PR, MR or issue description, in this repository. Submit fetches it with `gh` or `glab` and refuses a quote it does not contain, so those CLIs must be logged in.
- `anchors`, `scope`, `replaces` follow the same rules as a decision proposal. The person confirms each entry; an unconfirmed one is dropped.
