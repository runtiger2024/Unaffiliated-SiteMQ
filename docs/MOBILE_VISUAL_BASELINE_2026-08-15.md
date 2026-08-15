# Mobile Visual Baseline — 2026-08-15

## Website Reference

The production customer website at https://run-piggy.com uses a restrained light interface with a white navigation surface, a pale cool-gray page background, saturated royal-blue primary actions, and small warm color accents only where they convey business categories or warnings.

| Design area | Production website baseline | Mobile implementation direction |
| --- | --- | --- |
| Brand | Original pig mascot plus two-line small logotype | Preserve original logo proportions in a compact safe-area header |
| Primary action | Royal blue filled button with white semibold label | Use the same blue for primary navigation and key actions; retain orange only for staging-test context where necessary |
| Page surface | Cool-gray background, white cards, low-contrast blue-gray borders | Use full-screen `#F4F7FB` canvas and white rounded cards |
| Information hierarchy | Label first, bold value second; icons and capsule badges add scanning cues | Rebuild summary cards with small muted labels and larger dark values |
| Category states | Blue, amber, purple, red, and green pastel panels | Use limited semantic accent strips/badges without replacing core blue brand hierarchy |
| Warnings | Soft amber inset panel with concise text | Use the same amber inset style for staging or operational notices |
| Navigation | Compact white header, logo at left, text navigation centered, solid blue login button at right | Use native safe-area header with logo and contextual title; use card-based navigation rather than copying desktop links literally |

## Safe-Area Requirement

All native screens must place visible text and controls inside `SafeAreaView` top and horizontal edges. Scrollable content must begin inside the safe area and apply a bottom inset so it remains reachable above gesture/navigation areas.

## Expo Web Render Check

The rebuilt login route was rendered through Expo Web on 2026-08-15. It confirms that the staging preview retains its prefilled test account and primary test-login action while using the new pale cool-gray canvas, white rounded login card, original logo, blue primary button, and compact brand header. The unauthenticated root route also renders the same safe-area page shell and blue retry action.
