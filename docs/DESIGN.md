# Design tokens: type, spacing and color

All styling reads from `src/client/shared/tokens.css`. In dark mode, `src/client/shared/dark.css` (loaded only when the device asks for dark) re-declares the color tokens only. Do not put hex colors or pixel font sizes in new CSS; use the tokens.

- **Feel:** quiet, dense and readable, like LinkedIn's pages, with NextHour's own teal (actions) and coral (small accent).
- **Font:** the device's UI font (`--font`), 400 / 600 / 700 only. No web font download.
- **Scale:** `--fs-xs` 12px (the floor), `--fs-sm` 13, `--fs-base` 14 (body), `--fs-md` 16, `--fs-lg` 18, `--fs-xl` 24, `--fs-2xl` 30, `--fs-3xl` 36. Line height 1.5 body, 1.2 to 1.3 headings.
- **Spacing:** 4px grid, `--sp-1` to `--sp-7`. Radius: `--radius-sm`, `--radius`, `--radius-lg`.
- **Color roles:** `--text`, `--text-2`, `--text-muted`, `--surface`, `--surface-2`, `--tint`, `--border`, `--border-input`, `--primary`, `--link`, `--accent` (fills only), `--accent-text`, and status colors `--success`, `--danger`, `--warning`, `--info` with `-soft` backgrounds.
- **Accessibility (WCAG 2.1 AA):** text and muted text are at least 4.5:1 on every surface in both themes, primary and accent buttons are at least 4.5:1, and input borders are at least 3:1. Coral (`--accent`) is never used for small text; use `--accent-text`. When you change a token, recheck these pairs.
