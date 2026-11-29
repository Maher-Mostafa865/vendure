---
type: minor
areas:
  - account
  - authentication
  - cart
  - checkout
  - orders
  - products
  - search
  - site
  - tooling
---

## Intent

Give the storefront one semantic color palette that a channel can override from the dashboard, without a second theme provider.

## Invariants

- With no saved palette, the storefront keeps the existing light and dark CSS variables.
- Saved colors are CSS custom properties for the active channel only.
- Invalid color payloads are ignored and cannot inject CSS.
- Success, warning, error, and neutral status colors follow the semantic tokens.
- The light and dark mode switch still uses the existing theme provider.

## Integration guidance

Keep custom components on the semantic utilities (`bg-primary`, `text-foreground`, `bg-success`, and the rest). Do not introduce a second color provider. A channel palette arrives as a `<style>` block from the Shop API; if that request fails, render the stylesheet defaults.

## Verification

- Open the storefront with no saved palette and confirm the previous light and dark appearance.
- Save a channel palette and refresh the storefront. Confirm primary actions, cards, and status text follow it, and that another channel is unchanged.
- Open `/en/theme-preview` and confirm buttons, the card, and the input use the same tokens.
