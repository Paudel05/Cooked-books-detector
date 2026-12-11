# How to put this project on GitHub (10 minutes)

## 1. Create the repository
1. Go to https://github.com/new
2. Repository name: `cooked-books-detector`
3. Choose **Public**. Do NOT tick "Add a README" (we already have one).
4. Click **Create repository**.

## 2. Upload the files

**Option A — with Git (you already have Git installed):**
Open a terminal inside the unzipped `cooked-books-detector` folder and run
(replace YOUR-USERNAME with your GitHub username):

```bash
git init
git add .
git commit -m "Cooked Books Detector v1.0"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/cooked-books-detector.git
git push -u origin main
```

**Option B — in the browser:** on the new empty repo page click
"uploading an existing file", then drag ALL files and folders from inside the
`cooked-books-detector` folder (including the `.github` folder) and click
**Commit changes**.

## 3. Turn on the free live website
1. In your repo: **Settings → Pages**
2. Under "Build and deployment", set **Source** to **GitHub Actions**.
3. Go to the **Actions** tab and wait for "Deploy to GitHub Pages" to turn green (about 1 minute).
   If it ran before you changed the setting, click it and press **Re-run all jobs**.
4. Your site is live at: `https://YOUR-USERNAME.github.io/cooked-books-detector/`

## 4. Replace YOUR-USERNAME in README.md
Edit `README.md` on GitHub (pencil icon) and replace every `YOUR-USERNAME`
with your real GitHub username. That makes the badges and demo link work.

## 5. Make the repo look professional
- On the repo home page click the ⚙️ next to **About**: paste the live demo URL as the website, and add topics:
  `forensic-accounting fraud-detection beneish-m-score altman-z-score benfords-law finance fintech audit`
- **Settings → General → Social preview**: upload `docs/screenshot.png`

## 6. Get people to see it
Post the live demo link (not just the repo) with a short story, for example
*"I built a free tool that checks if a company is cooking its books. It uses the
same model that flagged Enron's warning signs."*
- Reddit: r/SideProject, r/accounting, r/SecurityAnalysis, r/financialindependence, r/webdev (Showoff Saturday)
- Hacker News: "Show HN: Cooked Books Detector – forensic accounting in your browser"
- LinkedIn post (tag finance/audit people), Product Hunt, X/Twitter fintech community
- Add it to "awesome" lists on GitHub (awesome-quant, awesome-fintech) via pull request
