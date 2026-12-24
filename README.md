# hop

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hop-dark.svg">
  <img alt="A ball hopping across a year of GitHub contributions" src="assets/hop-light.svg">
</picture>

A ball hops across your GitHub contribution graph and colors it in. Your activity drives the bounce:

- The ball lands once in every active week.
- Busier weeks hit harder and launch the ball higher.
- Time off becomes one long leap.

The result is a plain animated SVG that you can put in your profile README.

## Add it to your profile

1. In your profile repository (the one named after your username), create `.github/workflows/hop.yml`:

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
         - uses: 0xturner/hop@main
         - name: Publish to the output branch
           working-directory: dist
           env:
             REMOTE: https://x-access-token:${{ github.token }}@github.com/${{ github.repository }}
           run: |
             git init -b output
             git config user.name "github-actions[bot]"
             git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
             git add .
             git commit -m "Update hop"
             git push --force "$REMOTE" output
   ```

   Each run replaces everything on the `output` branch. If you already use a branch with that name, choose another one here and in step 3.

2. Open the **Actions** tab, select **Hop**, and run the workflow once. After that, it runs daily.

3. Add this to your profile README, with your username in place of `USERNAME`:

   ```html
   <picture>
     <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/USERNAME/USERNAME/output/hop-dark.svg">
     <img alt="A ball hopping across my GitHub contributions" src="https://raw.githubusercontent.com/USERNAME/USERNAME/output/hop-light.svg">
   </picture>
   ```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `username` | The repository owner | GitHub user whose graph to draw. |
| `token` | `github.token` | Token used to read the contribution graph. |
| `output` | `dist` | Folder for `hop-light.svg` and `hop-dark.svg`. |

For people who have reduced motion turned on, the SVG shows the finished graph without the animation.

## Development

You need Node.js 24 or later.

```sh
npm ci
npm run build      # Bundle the action into dist/
npm test           # Test the source and the built action
npm run typecheck
npm run sample     # Redraw the example in assets/
```

GitHub runs `dist/index.js` directly, so commit it with your source changes. To see your changes on your own graph, run the **Preview** workflow and download its artifact.
