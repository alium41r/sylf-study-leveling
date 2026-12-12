# A Level resources (local library)

The Resources library as it sits on this computer, before it is uploaded. **Nothing here but this README enters git**
(`.gitignore`), and none of it is served by the app: students only ever get files from the private R2 bucket.

```
a-level-resources/
  past-papers/<code>-<subject>/<year>/9231_s21_qp_12.pdf   Cambridge file names, exactly
  topicals/<code or subject>/<any name>.pdf                 e.g. topicals/9231/Complex numbers.pdf
  notes/<code or subject>/<any name>.pdf
```

1. **Fetch** (optional): `node scripts/resources/fetch-papers.mjs` downloads Further Mathematics 9231 (the default) or,
   with `--subject 9618`, Computer Science papers, mark schemes and inserts, 2020 to 2026, into `past-papers/`. `--dry-run` only lists what is available; `--with-reports` adds examiner
   reports and grade thresholds. Running it again skips what is already here.
2. **Import:** `node scripts/resources/library.mjs import` uploads every PDF to the bucket and
   records it as a draft. `--dry-run` shows what it would do. Files it cannot place are listed in `import-report.json`.
3. **Publish:** `node scripts/resources/library.mjs publish --subject 9231` makes that
   subject's drafts visible to approved students. `unpublish` takes them back; `status` counts what is in the library.

The full contract is in [documentation/resources/README.md](../documentation/resources/README.md).
