# Project Guide

## Architecture

This is a build-free static website. `index.html` contains the semantic page structure and modal shells, `style.css` contains the complete visual and responsive system, `products.js` is the editable menu database, and `script.js` renders dynamic content and controls interactions.

## Key Directories

- `assets/logo.png`: official supplied Sweet Cream logo; do not redesign or replace without explicit direction.
- `assets/source/`: original supplied Sweet Cream menu references.
- `assets/menu/`: local product crops grouped by menu category.
- `assets/gallery/`: larger visual crops used in hero and gallery layouts.
- `.netlify/results.md`: task delivery summary generated for the Netlify workflow.

## Conventions

- Keep all product records in `products.js`; do not hard-code menu cards in HTML.
- Use Pakistani rupee prices as numeric values and format them through `formatPrice()`.
- Do not invent product prices, branch claims, active promotions, company history, or operational statistics.
- Prefer supplied menu photography. If a clean product crop is unavailable, use the relevant supplied menu-derived fallback rather than an external or generated image.
- Preserve semantic elements, visible focus states, keyboard interactions, alt text, and reduced-motion behavior.
- Keep the project dependency-free and Netlify-static compatible unless requirements explicitly change.

## Non-Obvious Decisions

The supplied branch information did not include verified addresses, so the branch finder uses clearly labeled editable demo records rather than making real-world claims. Offers are presented as configurable categories and do not claim that a discount is active. Checkout stores cart state locally and creates a demo order confirmation only; no payment or live order processing occurs.
