# FinBot AI — Design System

## Design direction
Operate-mode finance workspace. The user arrives to inspect data or finish a financial task; clarity, scanability, density, and consistency take priority over decorative novelty. This direction follows the supplied FinBot HTML reference and the Impeccable principles for design restraint, component consistency, accessibility, responsive behavior, and clear task states.

## Visual tokens
- Navy: `#06102B`
- Deep navy: `#1C2541`
- Canvas: `#F8F9FF`
- Surface: `#FFFFFF`
- Soft surface: `#EFF4FF`
- Blue surface: `#E5EEFF`
- Emerald: `#006C49`
- Error: `#BA1A1A`
- Font: Plus Jakarta Sans
- Standard card radius: 14px
- Control radius: 8–9px
- Layout spacing: 8 / 12 / 16 / 24 / 34px

## Component rules
- Sidebar is white, stable, and visually subordinate to the work area.
- Active navigation uses solid navy with white text.
- Primary actions use navy; successful financial inflows use emerald; destructive states use red.
- KPI cards have consistent label, value, and helper-text hierarchy.
- Tables prioritize description, timestamp, source, category/wallet, and amount.
- WhatsApp chat uses familiar message alignment, but must not imply a real connected session in demo state.
- Form labels remain visible; keyboard focus is explicit.
- Motion is limited to short state feedback and respects `prefers-reduced-motion`.

## Do
- Use semantic headings and labelled controls.
- Show empty, loading, success, and error states.
- Keep the same transaction language in web and WhatsApp.
- Format amounts as Rupiah with no decimal places.

## Avoid
- Decorative gradient overload.
- Nested card stacks.
- Fake accuracy, compliance, uptime, or latency metrics.
- Secret values in HTML or frontend JavaScript.