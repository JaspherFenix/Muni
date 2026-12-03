# Firebase setup

The repository is connected to the **Muni** Firebase project (project ID:
`muni-f679b`). The primary Hosting site is [muni-letter.web.app](https://muni-letter.web.app/).
The previous project (`ink-and-roses`) retains the original Firestore records as
a read-only archive. Its two Hosting addresses still serve the app for existing
links and connect to the new database, but are not updated by regular deployments.

Required Firebase console settings:

1. Create a Cloud Firestore database.
2. The Web app configuration is stored in `firebase-config.js`.

Deploy Hosting and Firestore rules with:

```bash
firebase deploy
```

Full letters are stored in the `confessions` collection. Search summaries are stored
separately in `confessionIndex` with only the recipient, normalized recipient, and
sealed date. Sketches use normalized stroke points, not image data.

The homepage does not read Firestore. Search fetches up to nine small index documents
per page, displays eight, and uses the extra document to detect another page. Recent
search pages are reused for one minute within the current page. Opened letters fetch
only the selected full confession. Firestore rules block collection queries against
full messages and sketches. The only field indexed for app queries is
`confessionIndex.recipientSearch` (ascending); deploy the index configuration along
with Hosting and rules to avoid indexing unused fields such as sketch data.

Public submissions are saved in both collections in one batch. The full letter is
written to `confessions/{id}` with `status: "approved"`, while the public search
card is written to `confessionIndex/{id}` with only `recipient`, `recipientSearch`,
and `sealedAt`. Firestore rules require the card to match the full confession, so a
public write cannot create a search card without its matching letter.

## Traffic and quotas

The app avoids duplicate in-flight reads and submissions in the same page. Slow reads
show a retry action without automatically starting another request; failed sends leave
the current draft intact. These browser safeguards are not a server-side rate limit
and do not prevent direct API traffic.

Monitor document usage in the Firebase console's Firestore Usage tab. On the Spark
plan, hitting the free quota can make reads or writes unavailable until the quota
resets; the site does not automatically switch to a paid plan. For abuse protection,
consider Firebase App Check in monitoring mode first, then enforce it once legitimate
clients have been verified. For strict rate limits, writes must go through a trusted
backend and direct public writes must be disabled.
