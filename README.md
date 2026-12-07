# Tower ATC

An original, browser-based tower/ground air traffic control simulator. Built to support
adding new real-world airports over time; the first airport modeled is **ENBR — Bergen
Flesland, Norway**.

See [`GLOSSARY.md`](./GLOSSARY.md) for domain vocabulary and [`docs/adr/`](./docs/adr/)
for architectural decisions.

## Development

```sh
npm install
npm run dev      # start the dev server
npm run build    # typecheck + production build
npm run test     # run unit tests
npm run lint     # lint
```

## Deployment

Static build, deployed to GitHub Pages via GitHub Actions on push to `main`.
