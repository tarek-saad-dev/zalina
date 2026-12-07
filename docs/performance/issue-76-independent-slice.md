# Issue 76: independent media slice

This is a static inventory, not a network or visual audit. The checkout has no npm lockfile or installed dependencies, so `npm ci` fails and browser/build measurements were not available. No before/after transfer, LCP, optimizer latency, CPU, memory, or cache-footprint claims can be made from repository bytes. Complete the issue's viewport/DPR, cold/warm, throttling, EN/AR and no-JS browser matrix on the integrated exact head before release.

## Findings and follow-up

- The about, zones, experiences, gallery and weddings page heroes use Next Image at quality 85, `sizes="100vw"` and priority. Their full-bleed sizing is consistent with the markup; object-fit crop and quality require visual and network evidence before changing the optimizer widths or quality. The existing remote host allowlist and cache settings are unchanged.
- The gallery grid has one, two or four columns depending on viewport and item count. Its single `sizes` expression does not describe the one- and two-item layouts precisely; measure actual rendered widths before changing it. The lightbox image uses priority despite only appearing after interaction and deserves separate verification.
- Navbar logo images use priority. Verify their actual network priority alongside the hero before removing preloads; the logo may be visible on routes without a photo hero.
- Event landing and gallery images use raw `img` elements and may use remote CMS sources; booking also has image consumers. Their runtime sources, dimensions and transfer costs require a safe fixture-backed browser audit. Do not exercise real bookings or payment mutations.
- Homepage sections, shared reveal gate, CSS and performance scripts overlap P0 or its launcher and were intentionally left for integration. Carousel scheduling and all-homepage network checks remain outstanding.
- CMS image upload already converts and bounds output, and media URLs are immutable. No original assets or published URLs were changed. Static files, metadata references and CMS fallbacks still need a full reference and visual audit before any replacement.

The `CmsImage` change removes initial zero opacity so a server-rendered lazy image does not depend on hydration or a load callback to become visible. Lazy loading, caller-provided sizes, priority and the one-shot fallback remain in place. The fade option now only supplies an opacity transition; it no longer hides the image pending a callback.

## Responsive sizes continuation

The gallery grid now derives sizes from the filtered count and aspect. The source layout is a 1320px border-box container with 16px padding per side through 480px, 20px through 768px and 32px above that. One item is capped at 560px; two items use an 896px grid with a 16px gap (440px per card). Three or more use one column, two at 640px, and four at 1024px, with 16px gaps. Wide cards span both tablet columns from 768px and two desktop columns: the maximum slots are 959px for the tablet span (just below 1024px) and 620px for the desktop span; other desktop cards top out at 302px. These are source-derived CSS slot estimates, not browser measurements. Borders make the actual image marginally narrower.

The lightbox is conditionally mounted after selection, has 16px viewport padding (32px from 768px), and a 1024px maximum width. It now requests eagerly on opening without a preload. The gallery CTA is capped at the container's 1256px content width. Wedding celebration cards use the same container and a 20px gap: two columns from 640px and four from 1280px, capped at 299px. Existing optimizer candidate widths remain unchanged: the available source evidence does not establish a safe mobile candidate or visual quality tradeoff. For example, at 1440px DPR 1 the estimated 302px gallery slot selects the 384px candidate; at DPR 2 it selects 640px, subject to browser selection and Next's generated srcset. No network bytes or speedup were measured.

The full cold/warm, DPR and throttled browser audit, EN/AR and no-JS screenshots, optimizer resource measurements, P0 integration and carousel work remain outstanding. This slice is not release-ready and PR #84 must remain draft.
