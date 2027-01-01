# Changelog

## 0.7.0 (2027-01-01)

<!-- Release notes generated using configuration in .github/release.yml at develop -->

## What's Changed
### Features
* feat(library): sort layouts by any metric in the active rule set by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/550
### Bug Fixes
* fix(library): let clicks and taps open the More metrics picker by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/552


**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.6.1...v0.7.0

## 0.6.1 (2026-12-29)

<!-- Release notes generated using configuration in .github/release.yml at develop -->

## What's Changed
### Bug Fixes
* fix(web): show Hard words' numbers as effort, not as percentages by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/542


**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.6.0...v0.6.1

## 0.6.0 (2026-12-29)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Features
* feat(layouts): support the Sofle 4x6+5 format by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/383
* feat(editor): layout variants by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/427
* feat(web): swap which layout Compare shows first by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/440
* feat(editor): on a phone, put the key editor above the Summary and its metrics in a popup by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/438
* feat(web): every metric's card explains what it shows by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/439
* feat(rules): each rule set scores Effort its own way by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/446
* feat(web): number details in a popup, editor beside the board, Cancel always, one rating ruler by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/454
* feat(rules): count every key of a combo in the Layouts Doc Effort by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/459
* feat(web): combine link and image sharing in one dialog by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/475
* feat(editor): import selected layers from another layout in Analyze by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/476
* feat(web): rearrange Analyze panels when a key is selected by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/478
* feat(editor): put Key Numbers and the Summary under the board in Analyze by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/510
### Bug Fixes
* fix(web): show all board presets in Library filters by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/344
* fix(web): recover layouts from legacy share addresses by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/381
* fix(web): defer keymap import and check the production bundle in CI by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/384
* fix(rules): make the rule-set schema the one source of its types by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/387
* fix(worker): read sign-in request bodies through one bounded reader, and cap target ids by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/388
* fix(rules): refuse rule sets that would misreport, and open those with problems in Rules by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/390
* fix(worker): refuse new links at the daily limit until the next UTC day, and keep links resolving by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/391
* fix(web): show the numbers of the family Other in Analyze and Compare by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/399
* fix(layouts): read any glyph name the importer does not know as a picture by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/414
* fix(web): write a name's $ sequences as written in its public page by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/416
* fix(sync): a custom text sent to GitHub is no longer left marked as not sent by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/428
* fix(rules): open a saved set whose composed rules were numbered alike by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/430
* fix(web): one look for the bar's buttons, each at least a square by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/431
* fix(web): Compare opens a variant beside its base by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/435
* fix(web): swap Settings and New variant in the bar over Analyze by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/441
* fix(editor): on a phone, put Key metrics by the Summary heading, not in the key editor by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/442
* fix(editor): keep changes made while a new variant is being saved by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/447
* fix(editor): Undo and Redo leave the key editor as it is by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/445
* fix(web): rank the Library by the rule set chosen in Rules by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/448
* fix(web): rank the Library on the text chosen in Corpus by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/451
* fix(web): keep unsaved edits on the way back to Analyze, with Undo and the Summary beside the board by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/453
* fix(web): keep the light theme white in a browser that darkens sites by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/455
* fix(web): rate a layout by a to z alone, say why in its image, and centre the rating badges by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/457
* fix(analysis): leave a layer a toggle left on for a character it hides by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/462
* fix(analysis): let no key that is held down stand in for a one-shot tap by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/465
* fix(analysis): press a key only within reach of the layer keys held by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/469
* fix(rules): keep a removed built-in’s scoring method when restoring it by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/472
* fix(editor): align desktop Analyze with the mobile workspace by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/480
* fix: rename the mobile Key metrics button to Key Numbers by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/512


**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.5.0...v0.6.0

## 0.5.0 (2026-12-20)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Features
* feat(web): establish analytics privacy preference and activation contract by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/278
* feat(worker): add typed analytics client and ingestion boundary by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/279
* feat(web): instrument analytics at user action boundaries by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/280
* feat(worker): reconcile daily product analytics aggregates by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/281
* feat(web): introduce two-tier analytics preferences by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/285
* feat(web): add non-blocking analytics consent bar by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/286
* feat(web): add landing analytics preferences and consent bar by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/287
* feat(web): count bounded product actions and first-party page measurements by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/306
* feat(worker): bound daily analytics ingestion and recover missed UTC days by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/307
* feat(worker): report private daily analytics from the terminal by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/305
* feat(worker): rehearse analytics deployments and monitor shared quotas by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/308
* feat(worker): add a token-protected analytics dashboard Worker by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/323
* feat(web): add Cloudflare Web Analytics page views and countries by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/322
* feat(worker): show Cloudflare Web Analytics page views and countries in the private dashboards by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/324
* feat(web): make essential analytics mandatory by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/327
* feat(rules): rate Total Hand Balance including thumb presses by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/341
### Bug Fixes
* fix(web): stabilize Library proposal E2E with stateful GitHub fixtures by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/290
* fix(worker): let the analytics aggregation reach the SQL API by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/313
* fix(rules): credit a combo's same-finger pairs to the shared finger by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/312
* fix(web): give the privacy notice its own section and make its link land by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/316
* fix(analysis): prefer direct keys over redundant typing combos by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/318
* fix(rules): classify combo member repeats by physical key by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/320
* fix(worker): keep the daily analytics aggregation within the free CPU limit by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/321
* fix(web): clarify analytics privacy copy by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/328
* fix(web): refresh the default preview for custom layout shares by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/329
* fix(web): refresh layout and comparison share cards by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/331
* fix(layouts): classify layouts independently of physical key count by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/340


**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.4.0...v0.5.0

## 0.4.0 (2026-12-13)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Breaking Changes
* refactor(web)!: replace analysis snapshots with a minimal layout-sharing contract by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/269
### Features
* feat(web): move the language chips into the Summary, above the metrics by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/201
* feat(library): add a Bundled layouts switch to Rank and filter by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/205
* feat(web): put Key and A word in the Board tab, Legend and Summary in the board's card by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/206
* feat(editor): keep the board in sight on a phone under the Board, Combos and Special Behaviors tabs by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/207
* feat(web): add Export image to Analyze and Compare by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/210
* feat(web): add the Summary, a rounded border and all layers to the exported image by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/211
* feat(web): draw the two layouts side by side when Compare exports all layers by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/212
* feat(web): show the Legend as a popup, shorten Export, and fit the export dialog to a phone by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/214
* feat(rules): rate HSB and Onehand, redraw the Layer taps ruler, and draw the usage cards' bars by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/225
* feat(rules): rate FSB on the Doc's scissors ruler carried to each rule set's count by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/226
* feat(web): make Analyze and Compare links portable by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/222
* feat(worker): store and expire D1 snapshot links by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/236
* feat(analysis): rate inward and outward rolls in the summary by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/241
* feat(web): create and open snapshot share links by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/238
* feat(web): open public layouts and comparisons from readable static URLs by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/244
* feat(web): choose public or stored links from one Share button by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/248
* feat(web): print matching share links on exported images by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/243
* feat(worker): email the owner when snapshot sharing is hard-blocked by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/252
* feat(web): generate and publish social previews for public layouts and comparisons by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/249
* feat(web): show readable public URLs in the address bar for eligible Analyze and Compare views by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/261
* feat(worker): signal snapshot hard blocks to Cloudflare Monitors by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/296
### Bug Fixes
* fix(editor): show the whole board when a pick is armed; Undo and Redo no longer scroll by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/200
* fix(rules): measure trigram categories and hand balance on finger presses alone by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/199
* fix(library): keep a card still when its language chip re-ranks the list by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/203
* fix(editor): give A word, typed English examples by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/208
* fix(deps): remove outdated claude skills by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/223
* fix(editor): Save saves over a custom layout that was not found when it opened by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/228
* fix(web): use a layout-neutral social preview by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/229
* fix(web): validate the new JPEG social preview by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/231
* fix(editor): move undo and redo beside summary languages by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/239
* fix(analysis): recognize shifted dead keys with case folded by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/247
* fix(analysis): separate case folding from modifier-dependent typing by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/254
* fix(editor): explain unreachable thumb bindings by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/258
* fix(ci): enable production short-link sharing by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/268
* fix(editor): keep oversized drafts available locally by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/289
* fix(worker): keep near-limit link creation within the Free CPU limit by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/297
* fix(worker): log why sharing answers unavailable by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/299
* fix(web): draw the exported PNG on the CPU so it is not blank by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/301
* fix(web): draw one border round the export preview by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/302

## New Contributors
* @dependabot[bot] made their first contribution in https://github.com/rafaelromao/layerbench/pull/262

**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.3.0...v0.4.0

## 0.3.0 (2026-11-17)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### Features
* feat(sync): list the documents the account lacks, each to send or delete by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/151
* feat(editor): a Duplicate button in Analyze copies the layout under a new name by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/176
* feat(community): cap open layout submissions by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/177
* feat(web): add social previews to the app and landing page by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/175
* feat(web): show screens for unknown and crashed routes by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/179
* feat(web): lead each metric card with its three-letter code by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/191
* feat(editor): Save saves over your custom layout; Save as copy beside it by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/192
* feat(web): colour Compare's boards by heat, on one scale for both by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/194
* feat: put the selection away after a move; language chips switch the page's text by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/195
* feat(rules): cite each preset's sources under the rules it changes, and document provenance by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/197
### Bug Fixes
* fix(library): proposed tag on Analyze, guards that pass a changed layout, Submit proposes again by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/147
* fix(library): change enthium by @layerbench[bot] in https://github.com/rafaelromao/layerbench/pull/153
* fix(library): keep a merged proposal's copy until the app has the change by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/154
* fix(analysis): type an accented letter whole before pressing its dead key by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/173
* fix(analysis): name a dead key's letter press by its key, not the accented letter by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/178
* fix(ci): retain legacy PRs in release notes by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/188
* fix(editor): copy and swap keys across layers by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/190
* fix(sync): follow deletes and renames made on another browser by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/193
* fix(editor): bring the landed key back into view after a move; run the e2e on release PRs by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/196
* fix(rules): cite each rule of a custom set by what it counts by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/198
### Performance Improvements
* perf(web): defer views and guide pages by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/187
### Other Changes
* Repeat key: two taps on two fingers beat one finger tapping a key twice by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/144
* Library: a card's category links to the guide's rules for categories by @rafaelromao in https://github.com/rafaelromao/layerbench/pull/148

## New Contributors
* @layerbench[bot] made their first contribution in https://github.com/rafaelromao/layerbench/pull/153

**Full Changelog**: https://github.com/rafaelromao/layerbench/compare/v0.2.0...v0.3.0
