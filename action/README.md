# SkillScope GitHub Action

Lints SKILL.md files and runs `skill.test.yaml` tests on pull requests. Lint problems show as annotations on the PR; the job fails on lint errors or on a pass rate under the threshold.

```yaml
# .github/workflows/skills.yml
on: pull_request
jobs:
  skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Gnanasai98/SkillScope/action@main
        with:
          command: both          # lint, test or both
          max-warnings: 10
          min-pass-rate: 0.8
          junit-file: skillscope-junit.xml
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}   # only needed for test
```

Linting needs no API key. Testing calls the model in each test file with your key, so it costs money; the CLI prints the cost at the end.
