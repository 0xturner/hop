# hop

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hop-dark.svg">
  <img alt="A ball hopping across a year of GitHub contributions" src="assets/hop-light.svg">
</picture>

A ball hops across your GitHub contributions. Busier weeks bounce it higher.

## Setup

1. Add `.github/workflows/hop.yml` to your profile repo. It overwrites the `output` branch, so rename that if you already have one.

   ```yaml
   name: Hop
   on:
     schedule:
       - cron: "17 4 * * *"
     workflow_dispatch:
   permissions:
     contents: write
   jobs:
     hop:
       runs-on: ubuntu-latest
       steps:
         - uses: 0xturner/hop@v1
         - working-directory: dist
           run: |
             git init -b output
             git config user.name "github-actions[bot]"
             git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
             git add .
             git commit -m "Update hop"
             git push -f https://x-access-token:${{ github.token }}@github.com/${{ github.repository }} output
   ```

2. Run it once from the Actions tab. After that it runs daily.

3. Add this to your README and replace `USERNAME`.

   ```html
   <picture>
     <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/USERNAME/USERNAME/output/hop-dark.svg">
     <img alt="My GitHub contributions" src="https://raw.githubusercontent.com/USERNAME/USERNAME/output/hop-light.svg">
   </picture>
   ```
