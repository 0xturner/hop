# hop

Bring your GitHub contribution graph to life with an animated SVG for your profile README. Choose from two styles.

## Styles

### `ball`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/ball-dark.svg">
  <img alt="A ball hopping across a year of GitHub contributions" src="assets/ball-light.svg">
</picture>

A ball hops across your year and colors it in.

- The ball lands once in every active week.
- Busier weeks hit harder and launch the ball higher.
- Time off becomes one long leap.

### `disco`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/disco-dark.svg">
  <img alt="A disco dancer moonwalking across a year of GitHub contributions" src="assets/disco-light.svg">
</picture>

A dancer moonwalks across your year. At up to five of your busiest weeks, he stops to point, and your contributions light up like a dance floor.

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
           with:
             style: ball # or disco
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
     <img alt="My GitHub contributions, animated" src="https://raw.githubusercontent.com/USERNAME/USERNAME/output/hop-light.svg">
   </picture>
   ```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `username` | The repository owner | GitHub user whose graph to draw. |
| `token` | `github.token` | Token used to read the contribution graph. |
| `style` | `ball` | `ball` or `disco`. |
| `output` | `dist` | Folder for `hop-light.svg` and `hop-dark.svg`. |

For people who have reduced motion turned on, the SVG shows the finished graph without the animation.

## Development

You need Node.js 24 or later.

```sh
npm ci
npm run build      # Bundle the action into dist/
npm test           # Test the source and the built action
npm run typecheck
npm run sample     # Redraw the examples in assets/
```

GitHub runs `dist/index.js` directly, so commit it with your source changes. To see your changes on your own graph, run the **Preview** workflow and download its artifact.
