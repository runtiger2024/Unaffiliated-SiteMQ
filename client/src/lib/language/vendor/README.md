# Vendored OpenCC-JS

`opencc-t2cn.js` is the unmodified `dist/esm/t2cn.js` from the npm tarball `opencc-js@1.0.5` (MIT). It includes Traditional-to-Simplified dictionaries, including Taiwan variants, sourced from OpenCC (Apache-2.0). The complete applicable licenses accompany this file. No runtime CDN, network translation, native library, or shared node_modules mutation is required.

Source: https://github.com/nk2028/opencc-js/tree/v1.0.5

Upstream dictionary source: https://github.com/BYVoid/OpenCC

Tarball SHA-256 and vendored file SHA-256 are recorded in the run's `tests/language-vendor.sha256`. For upgrades, choose a fixed release, download the npm tarball with scripts disabled, compare applicable license notices and converter output, replace this artifact without local edits, and run all focused language/React integration tests. Do not use the upstream HTMLConverter: our presentation controller preserves React Text node identity and React-authored originals, and implements explicit data/form exclusions and lifecycle cleanup.
