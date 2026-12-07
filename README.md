# spot-the-slop

## Deploy

```sh
pnpm alchemy deploy --stage prod   # deploy to Cloudflare
pnpm alchemy destroy --stage prod  # tear it down
```

Use `pnpm alchemy …`, not `pnpm deploy`: `pnpm deploy` is pnpm's own workspace command and never reaches Alchemy.
