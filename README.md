# Crane

Stone's personal site (`https://stonegate.me/`), powered by a bespoke zero-framework static site generator written in Node.js ESM.

## Architecture

- `src/build.js`: Custom static site build pipeline outputting to `_site/`.
- `src/dev.js`: Built-in local dev server with file watching and SSE live reload.
- `src/content/`: Content loader (`zod` validation), Markdown + Shiki dual-theme renderer, `sharp` image optimization pipeline, R2 gallery loader, and build-time link preview metadata extractor.
- `src/templates/`: Pure HTML template modules (Home, Write, Post, Harness, Tips, Tags, Feed, 404).
- `src/generators/`: Atom 1.0, RSS 2.0, JSON Feed 1.1, Sitemap (with `hreflang`), `robots.txt`, and Command Palette search index.
- `src/styles/`: Modular CSS tokens, base, layout, editorial prose, and interactive component styles.
- `src/client/`: Zero-bundler ES modules for circular View Transition theme toggle, hover/focus link previews, `⌘K` command palette, reading progress, TOC scroll-spy, image lightbox, `<image-compare>`, code copy, and lazy Giscus comments.

## Development

```sh
pnpm install
pnpm dev      # starts local dev server at http://127.0.0.1:8080 with live reload
pnpm build    # syncs gallery + harness data and builds _site/
pnpm test     # runs automated build & output assertions
```

## Blog Translations

Each article in `content/blog` has a language counterpart beside it (e.g. `my_2024_review.md` and `my_2024_review.en.md`), paired automatically by filename.

```yaml
lang: en
isTranslation: true
permalink: posts/my-post/en/index.html
```

## Scaffolding a New Post

Create a new bilingual post directory (`content/blog/<slug>/<slug>.md`, `<slug>.en.md`, and `images/`) with prefilled frontmatter:

```sh
node scripts/new-post.mjs my-new-post --title "我的新文章" --en-title "My New Post" --tags "notes,ui"
```

Supported flags: `--title`, `--en-title`, `--tags`, `--date YYYY-MM-DD`, `--draft`, `--dir`, and `--force`.

## Markdown Authoring Extras

- **GitHub-style Callouts**: start a blockquote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` (optionally followed by a custom title on the first line).
- **Standalone Bookmark Link Cards**: put `:::card https://example.com` (or an internal path like `:::card /posts/my-2024-review/`) on its own line to render a horizontal rich bookmark card hydrated with build-time link preview metadata.
- **Backlinks (双向引用)**: internal links between posts automatically populate a subtle "提及此文" / "Referenced by" section on the target post (matching the post's language or paired translation).

## Curl Card

```sh
curl -sL https://stonegate.me/sh
```

## Home Gallery

Configure Cloudflare R2 credentials in `.env.local` and run `pnpm run sync:gallery` to refresh `.cache/home-gallery.json`.
