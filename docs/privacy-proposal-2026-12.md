# Proposal: coarser numbers in the public feed

Status: proposed, not applied. The public feed showing every field (including
exact class rank) is an operator decision from 2026-10-17, and the change below
touches protected server code (`server:submission-and-tracking-routes` in
`tests/fixtures/protected-baseline.json`). It needs the operator's decision.

## What was measured

Synthetic class only (320 students, seed 2026, `datasets.js` in the review
scratchpad); no real records were used. "Unique" means no other student in the
class shares that combination, so anyone who knows those values about a
classmate can find their entry and read every college decision on it.

| Public values                              | Students unique |
|--------------------------------------------|-----------------|
| Unweighted + weighted GPA, exact (today)   | 90%             |
| Both GPAs rounded to 0.1                   | 3%              |
| Both GPAs to 0.1 + intended major          | 69%             |
| Both GPAs to 0.25 + intended major         | 27%             |
| Unweighted GPA to 0.1 + major (no weighted)| 22%             |
| Class rank, exact (real data: always 100%) | 19% synthetic   |
| Class rank in bands (top 10, 11–50, 51–100, 100+) | 0%       |
| Intended major alone                       | 0%              |

Two conclusions:

1. Exact GPAs and exact class rank work as a lookup key: someone who knows a
   classmate's GPA to two decimals can find them almost every time. Rounding
   removes that (90% to 3%).
2. Rounding does not make entries anonymous to classmates. Grades to a tenth
   plus a major still single out most students in a class this size. Only
   dropping fields (weighted GPA, major) brings that down, and those fields are
   much of the site's value.

## Proposed change

In `api/server.js`, `GET /api/submissions` only (the public feed). The owner's
own `GET /api/submissions/:session_id` keeps exact values so the edit form
still loads what was entered. Storage is unchanged.

```js
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
const rankBand = v => v == null ? null : v <= 10 ? 'Top 10' : v <= 50 ? '11–50' : v <= 100 ? '51–100' : 'Below 100';
// inside the map in app.get('/api/submissions', ...)
return { ...rest, gpa: r1(rest.gpa), gpa_weighted: r1(rest.gpa_weighted),
  class_rank: rankBand(rest.class_rank), session_id: groupId(r.session_id) };
```

Client follow-ups: GPA labels show one decimal (`gpa2` becomes one decimal
where it formats feed values), and the "Your GPA" band still works because the
±0.2/0.3/0.5 windows are wider than the rounding. Regenerate the protected
baseline with `node tests/helpers/protected-regions.js --write` and say why in
the commit.

## Independent of the decision above

The form's consent line ("shown publicly on this site without my name") is
accurate but does not say that classmates may recognise an entry from a major
and grades. Adding one sentence there would make consent informed either way;
it is protected markup (`#page-submit`), so it is also left for the operator.
