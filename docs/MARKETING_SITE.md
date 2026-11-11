# marketing-site/ — www.tenly.us

This folder IS the marketing site. It was downloaded from the live Netlify site on
2026-11-11 and brought under version control; the older `marketing/` folder was retired.

**No build step.** Upload this whole folder (index.html + the 7 PNGs) to Netlify by
drag-and-drop. Nothing pushed to GitHub updates the live site until Netlify is connected
to this folder (P1 — see LAUNCH_AUDIT / SESSION_MEMORY).

Rules this page must keep (locked 2026-11-11):
- Pricing: leader license $5.99/mo, first 90 days free, no card; extra team member $1.99;
  Company Dashboard $1.99 per member on linked teams; 3 company logins included, $2.99 each extra.
- "leader", never "manager". No zone labels (Drifting, Thriving, …). Never "anonymized".
- "Team member names are never shared with company leadership."
- Every CTA → the live app signup URL (currently https://tenly-five.vercel.app/register;
  change to https://app.tenly.us/register when that DNS is live).
- No testimonials unless the quotes are confirmed real.

Verify after upload:
```
curl -sL https://www.tenly.us/ | grep -ciE "manager|drifting|anonymi"    # expect 0
curl -sL https://www.tenly.us/ | grep -c "never shared with company leadership"   # expect ≥1
curl -sL https://www.tenly.us/ | grep -o "window.location='[^']*'" | sort -u      # only the signup URL
```
