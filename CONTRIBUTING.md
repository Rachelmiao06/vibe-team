# Working on Tiny PM

How it works inside is in [docs/SPEC.md](docs/SPEC.md). Its first sections are early notes in Chinese; the current description, in English, starts at "Pages". What was decided, and why, is in [docs/DECISIONS.md](docs/DECISIONS.md).

## Tests

```bash
claude plugin test plugin
```

```bash
python3 -m unittest discover tests
```

Both use sample projects. The browser tests need Chrome.
