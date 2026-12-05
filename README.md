# AMO labošana

A small site for tracking how many AMO 2026 papers have been corrected, per grade, per kaudze (pile) and per problem.

- **Kopā** page: overall progress, a grade × problem grid and a card for each grade.
- **Grade pages** (5., 6., 8. klase; grade 4 works are counted in 5. klase): tap problem numbers 1–5 on a kaudze to mark them corrected. Percentages are weighted by the number of works in each kaudze, and all five problems weigh the same.
- **Rediģēt kaudzes / klases**: add, rename, change the work count of, or delete kaudzes and grades.

Changes sync live between all open devices through Cloud Firestore (Firebase project `amo-labosana-2026`).

## Privacy

Only kaudze names and work counts are stored. No pupil names or schools are in this repo or in the database.
There is no login: anyone with the link can view and edit, so share it only with graders.

## Files

| File | What it is |
|---|---|
| `index.html`, `app.js`, `style.css` | The site (plain static files, served by GitHub Pages) |
| `config.js` | Firebase web config (not secret; it only names the project) |
| `firestore.rules` | Database rules: only allow the expected fields and sane counts |

To change the rules: `firebase deploy --only firestore`.
